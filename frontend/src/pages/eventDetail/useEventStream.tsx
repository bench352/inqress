import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import LaunchIcon from "@mui/icons-material/Launch";
import type { QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useSnackbar, type SnackbarKey } from "notistack";
import { apiUrl } from "../../api";
import { useAuth } from "../../providers/useAuth";
import type { DataSourceSyncState } from "../../providers/useDataSourceSync";
import { summaryParts } from "../../domain/dataSources";
import { useSseStream } from "../../hooks/useSseStream";
import type { ParticipantItem } from "./useEventDetail";
import { useTicketZipDownload } from "./useTicketZipDownload";

export interface ProgressState {
  inProgress: boolean;
  numCompleted: number;
  numTotal: number;
  estRemainMin: number | null;
  numErrors: number;
}

interface SseProgressData {
  inProgress: boolean;
  numCompleted: number;
  numTotal: number;
  estRemainMin: number | null;
  numErrors: number;
}

interface SseSuccessData {
  type: string;
  expireOn?: string;
  resultId?: string;
  downloadId?: string;
  numErrors?: number;
}

interface SseErrorData {
  type: string;
  detail: string;
}

interface SseAttendanceData {
  participantId: string;
  sessionId: string;
  title: string | null;
  name: string;
  checkInMethod: string;
  checkInAt: string;
}

interface SseAttendanceClearedData {
  participantId: string;
  sessionId: string;
}

interface SseWalkInWaitingData {
  participantId: string;
}

interface SseRingForHelpData {
  token: string;
}

interface SseRingForHelpEndedData {
  cutSound: boolean;
}

interface SseDataSourceSyncData {
  sourceId: string;
  sourceName: string;
  inProgress: boolean;
  added: number;
  updated: number;
  skipped: number;
  errors: number;
  errorSamples: string[];
  detail: string | null;
}

interface SseRawEvent {
  eventType: string;
  type: string;
  data:
    | SseProgressData
    | SseSuccessData
    | SseErrorData
    | SseAttendanceData
    | SseAttendanceClearedData
    | SseWalkInWaitingData
    | SseRingForHelpData
    | SseRingForHelpEndedData
    | SseDataSourceSyncData;
}

export interface UseEventStreamReturn {
  createParticipantProgress: ProgressState | null;
  sendEmailProgress: ProgressState | null;
  generateTicketQrProgress: ProgressState | null;
  exportTicketZipProgress: ProgressState | null;
  ticketZipDownloadId: string | null;
  ticketZipErrorCount: number;
  downloadTicketZip: () => Promise<void>;
  resultDialog: { resultId: string } | null;
  dismissResultDialog: () => void;
  walkInAdmit: { participantId: string } | null;
  dismissWalkInAdmit: () => void;
  openWalkInAdmit: (participantId: string) => void;
  ringForHelp: boolean;
  dismissRingForHelp: () => void;
  openRingForHelp: () => void;
  dataSourceSync: DataSourceSyncState | null;
}

type ProgressSetter = (value: ProgressState | null) => void;

export function useEventStream(
  eventId: string,
  queryClient: QueryClient,
): UseEventStreamReturn {
  const { isAuthenticated } = useAuth();
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();
  const navigate = useNavigate();

  const refs = useRef({
    queryClient,
    enqueueSnackbar,
    closeSnackbar,
    navigate,
  });
  useEffect(() => {
    refs.current = {
      queryClient,
      enqueueSnackbar,
      closeSnackbar,
      navigate,
    };
  });

  const [createParticipantProgress, setCreateParticipantProgress] =
    useState<ProgressState | null>(null);
  const [sendEmailProgress, setSendEmailProgress] =
    useState<ProgressState | null>(null);
  const [generateTicketQrProgress, setGenerateTicketQrProgress] =
    useState<ProgressState | null>(null);
  const [exportTicketZipProgress, setExportTicketZipProgress] =
    useState<ProgressState | null>(null);
  const [resultDialog, setResultDialog] = useState<{
    resultId: string;
  } | null>(null);
  const [walkInAdmit, setWalkInAdmit] = useState<{
    participantId: string;
  } | null>(null);
  const [ringForHelp, setRingForHelp] = useState(false);
  const [dataSourceSync, setDataSourceSync] =
    useState<DataSourceSyncState | null>(null);

  const {
    ticketZipDownloadId,
    ticketZipErrorCount,
    offerTicketZip,
    downloadTicketZip,
  } = useTicketZipDownload(eventId);

  const dismissResultDialog = useCallback(() => {
    setResultDialog(null);
  }, []);

  const dismissWalkInAdmit = useCallback(() => {
    setWalkInAdmit(null);
  }, []);

  const openWalkInAdmit = useCallback((participantId: string) => {
    setWalkInAdmit({ participantId });
  }, []);

  const dismissRingForHelp = useCallback(() => {
    setRingForHelp(false);
  }, []);

  const openRingForHelp = useCallback(() => {
    setRingForHelp(true);
  }, []);

  const invalidateParticipants = () =>
    refs.current.queryClient.invalidateQueries({
      queryKey: ["participants", eventId],
    });

  const patchAttendance = (
    participantId: string,
    sessionId: string,
    checkedInAt: string | null,
  ) => {
    refs.current.queryClient.setQueryData(
      ["participants", eventId],
      (old: ParticipantItem[] | undefined) => {
        if (!old) return old;
        return old.map((a) => {
          if (a.id !== participantId) return a;
          return {
            ...a,
            sessions: a.sessions.map((s) =>
              s.id === sessionId ? { ...s, checkedInAt } : s,
            ),
          };
        });
      },
    );
  };

  function handleMessage(ev: SseRawEvent) {
    /** Icon-only action: the label stays as the tooltip and the accessible name. */
    const toastAction = (label: string, onClick: () => void) => (
      <Tooltip title={label}>
        <IconButton
          size="small"
          color="inherit"
          aria-label={label}
          onClick={onClick}
        >
          <LaunchIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    );

    const handleNotificationSuccess = (message: string, resultId?: string) => {
      if (resultId) {
        refs.current.enqueueSnackbar(message, {
          variant: "success",
          action: (key) =>
            toastAction("View result", () => {
              setResultDialog({ resultId });
              refs.current.closeSnackbar(key);
            }),
        });
      } else {
        refs.current.enqueueSnackbar(message, { variant: "success" });
      }
      invalidateParticipants();
    };

    const handleNotificationError = (message: string) => {
      refs.current.enqueueSnackbar(message, { variant: "error" });
      invalidateParticipants();
    };

    /** Two lines read better than one long sentence on a sync failure. */
    const syncToast = (title: string, body: string) => (
      <Box>
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        <Typography variant="body1">{body}</Typography>
      </Box>
    );

    const sourceAction =
      (sourceId: string | null, label: string) => (key: SnackbarKey) =>
        toastAction(label, () => {
          void refs.current.navigate({
            to: "/admin/events/$eventId/dataSources",
            params: { eventId },
            search: sourceId ? { syncErrors: sourceId } : {},
          });
          refs.current.closeSnackbar(key);
        });

    const progressTargets: Array<{
      eventType: string;
      setProgress: ProgressSetter;
      doneText: string | null;
      failText: string;
    }> = [
      {
        eventType: "CREATE_PARTICIPANT",
        setProgress: setCreateParticipantProgress,
        doneText: "Participant import completed",
        failText: "Import failed",
      },
      {
        eventType: "SEND_EMAIL",
        setProgress: setSendEmailProgress,
        doneText: "Bulk email sending completed",
        failText: "Email sending failed",
      },
      {
        eventType: "GENERATE_TICKET_QR",
        setProgress: setGenerateTicketQrProgress,
        doneText: "Ticket QR generation completed",
        failText: "Ticket QR generation failed",
      },
      {
        eventType: "EXPORT_TICKET_ZIP",
        setProgress: setExportTicketZipProgress,
        doneText: null,
        failText: "Ticket export failed",
      },
    ];

    const target = progressTargets.find((t) => t.eventType === ev.eventType);
    if (target) {
      if (ev.type === "PROGRESS") {
        const data = ev.data as SseProgressData;
        target.setProgress({
          inProgress: data.inProgress,
          numCompleted: data.numCompleted,
          numTotal: data.numTotal,
          estRemainMin: data.estRemainMin ?? null,
          numErrors: data.numErrors ?? 0,
        });
      } else if (ev.type === "NOTIFICATION") {
        const data = ev.data as SseSuccessData | SseErrorData;
        if (data.type === "success") {
          if (target.doneText) {
            handleNotificationSuccess(
              target.doneText,
              (data as SseSuccessData).resultId,
            );
          }
        } else if (data.type === "error") {
          const errorData = data as SseErrorData;
          handleNotificationError(
            `${target.failText}: ${errorData.detail || "Unknown error"}`,
          );
        }
      }
      return;
    }

    if (ev.eventType === "EXPORT_TICKET_ZIP_READY") {
      // Sticky, so a reload or a late tab still gets the download button.
      if (ev.type === "NOTIFICATION") {
        const { downloadId, numErrors } = ev.data as SseSuccessData;
        if (downloadId) {
          offerTicketZip(downloadId, numErrors ?? 0);
        }
      }
    } else if (ev.eventType === "DATA_SOURCE_SYNC") {
      const data = ev.data as SseDataSourceSyncData;
      if (data.inProgress) {
        // A page opened mid-sync still sees it: the backend keeps this event while it runs.
        setDataSourceSync({
          sourceId: data.sourceId,
          sourceName: data.sourceName,
        });
        // Fetch the list now: a tab that has not listed this source yet needs its
        // card on screen to show the sync in progress.
        refs.current.queryClient.invalidateQueries({
          queryKey: ["dataSources", eventId],
        });
      } else {
        setDataSourceSync(null);
        invalidateParticipants();
        refs.current.queryClient.invalidateQueries({
          queryKey: ["dataSources", eventId],
        });
        // shortcut: one toast per changed source per cycle, no batching; batch them
        // if a deployment ever runs many chatty sources.
        if (data.detail) {
          refs.current.enqueueSnackbar(
            syncToast(`${data.sourceName} — sync failed`, data.detail),
            { variant: "error", action: sourceAction(null, "View") },
          );
        } else if (data.added > 0 || data.updated > 0 || data.errors > 0) {
          const parts = summaryParts(data);
          if (data.errors > 0) {
            const first = data.errorSamples[0];
            const more = data.errorSamples.length - 1;
            refs.current.enqueueSnackbar(
              syncToast(
                `${data.sourceName} — some participant records could not be synced`,
                first
                  ? `${parts.join(", ")}. ${first}${more > 0 ? ` and ${more} more` : ""}`
                  : parts.join(", "),
              ),
              {
                variant: "warning",
                action: sourceAction(data.sourceId, "View errors"),
              },
            );
          } else {
            refs.current.enqueueSnackbar(
              `${data.sourceName}: ${parts.join(", ")}`,
              { variant: "success" },
            );
          }
        }
      }
    } else if (ev.eventType === "RING_FOR_HELP") {
      setRingForHelp(true);
    } else if (ev.eventType === "RING_FOR_HELP_ENDED") {
      setRingForHelp(false);
    } else if (ev.eventType === "WALK_IN_WAITING") {
      if (ev.type === "NOTIFICATION") {
        invalidateParticipants();
      }
    } else if (ev.eventType === "WALK_IN_SIGNUP") {
      if (ev.type === "NOTIFICATION") {
        invalidateParticipants();
      }
    } else if (ev.eventType === "PARTICIPANT_CHANGED") {
      if (ev.type === "NOTIFICATION") {
        invalidateParticipants();
      }
    } else if (ev.eventType === "ATTENDANCE") {
      if (ev.type === "NOTIFICATION") {
        const data = ev.data as SseAttendanceData;
        patchAttendance(data.participantId, data.sessionId, data.checkInAt);
        refs.current.enqueueSnackbar(
          `${data.title ? data.title + " " : ""}${data.name} checked in`,
          { variant: "success" },
        );
      }
    } else if (ev.eventType === "ATTENDANCE_CLEARED") {
      if (ev.type === "NOTIFICATION") {
        const data = ev.data as SseAttendanceClearedData;
        patchAttendance(data.participantId, data.sessionId, null);
      }
    }
  }

  useSseStream({
    url: `${apiUrl}/api/events/${eventId}/streams`,
    enabled: Boolean(eventId) && isAuthenticated,
    onOpen: () => {
      // A ring that ended while offline is not replayed; sticky frames that
      // follow this open the dialog again if the ring is still up.
      setRingForHelp(false);
      // Missed events during the drop left the list stale; refetch it.
      invalidateParticipants();
    },
    onMessage: (data) => {
      try {
        handleMessage(JSON.parse(data) as SseRawEvent);
      } catch (err) {
        console.error("[SSE] parse error:", err);
      }
    },
  });

  return useMemo(
    () => ({
      createParticipantProgress,
      sendEmailProgress,
      generateTicketQrProgress,
      exportTicketZipProgress,
      ticketZipDownloadId,
      ticketZipErrorCount,
      downloadTicketZip,
      resultDialog,
      dismissResultDialog,
      walkInAdmit,
      dismissWalkInAdmit,
      openWalkInAdmit,
      ringForHelp,
      dismissRingForHelp,
      openRingForHelp,
      dataSourceSync,
    }),
    [
      createParticipantProgress,
      sendEmailProgress,
      generateTicketQrProgress,
      exportTicketZipProgress,
      ticketZipDownloadId,
      ticketZipErrorCount,
      downloadTicketZip,
      resultDialog,
      dismissResultDialog,
      walkInAdmit,
      dismissWalkInAdmit,
      openWalkInAdmit,
      ringForHelp,
      dismissRingForHelp,
      openRingForHelp,
      dataSourceSync,
    ],
  );
}
