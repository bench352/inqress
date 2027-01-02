import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  Divider,
  IconButton,
  InputAdornment,
  LinearProgress,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import BlockIcon from "@mui/icons-material/Block";
import ClearIcon from "@mui/icons-material/Clear";
import GroupIcon from "@mui/icons-material/Group";
import PeopleAltIcon from "@mui/icons-material/PeopleAlt";
import PhonelinkIcon from "@mui/icons-material/Phonelink";
import PlayCircleOutlineOutlinedIcon from "@mui/icons-material/PlayCircleOutlineOutlined";
import ScienceOutlinedIcon from "@mui/icons-material/ScienceOutlined";
import SearchIcon from "@mui/icons-material/Search";
import SettingsIcon from "@mui/icons-material/Settings";
import SyncAltIcon from "@mui/icons-material/SyncAlt";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useSnackbar } from "notistack";
import {
  findSessionCheckIn,
  latestOtherSessionCheckIn,
  type ParticipantItem,
} from "./useEventDetail";
import { useEventLayout } from "./useEventLayout";
import type { EventSearch } from "./types";
import AddParticipantsButton from "./components/AddParticipantsButton";
import ActionsSection from "./components/ActionsSection";
import ParticipantDetailsDialog from "./components/ParticipantDetailsDialog";
import AttendanceSummary from "./components/AttendanceSummary";
import ImportResultDialog from "./components/ImportResultDialog";
import ModeDialog from "./components/ModeDialog";
import PairCompanionDialog from "./components/PairCompanionDialog";
import SessionPickerDialog from "./components/SessionPickerDialog";
import WalkInSection from "./components/WalkInSection";
import WalkInAdmitDialog from "./components/WalkInAdmitDialog";
import RingForHelpDialog from "./components/RingForHelpDialog";
import ParticipantGrid from "./components/ParticipantGrid";
import EmptyState from "@/components/EmptyState";
import SectionHeading from "@/components/SectionHeading";
import { useApi } from "@/api";
import { useAppInfo } from "@/providers/useAppInfo";
import { useDebounce } from "@/hooks/useDebounce.ts";

export default function EventDetail() {
  const { eventId } = useParams({ from: "/app-shell/admin/events/$eventId" });
  const search = useSearch({ from: "/app-shell/admin/events/$eventId" });
  const navigate = useNavigate();
  const api = useApi();
  const { emailConfigured } = useAppInfo();
  const { enqueueSnackbar } = useSnackbar();
  const {
    detail: {
      event,
      isEventLoading,
      eventError,
      refetchEvent,
      participants,
      attended,
      isParticipantsLoading,
      sessions,
      activeSession,
      isSessionsLoading,
      sessionsError,
      refetchSessions,
      setActiveSession,
      updateMode,
      isUpdatingMode,
    },
    stream: {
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
    },
  } = useEventLayout();

  const theme = useTheme();
  const isWide = useMediaQuery(theme.breakpoints.up("sm"));
  const [modeDialogOpen, setModeDialogOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [companionToken, setCompanionToken] = useState<string | null>(null);
  const [participantSearchQuery, setParticipantSearchQuery] = useState("");
  const debouncedParticipantSearchQuery = useDebounce(
    participantSearchQuery,
    100,
  );

  const selectedParticipant = search.participant
    ? (participants.find((a) => a.id === search.participant) ?? null)
    : null;
  const walkInGuest = walkInAdmit
    ? (participants.find(
        (a) => a.id === walkInAdmit.participantId && a.walkInWaiting,
      ) ?? null)
    : null;
  const waitingWalkInId =
    participants.find((p) => p.walkInCode != null && p.walkInWaiting)?.id ??
    null;
  const dismissedWalkInIdRef = useRef<string | null>(null);

  // Reconcile the approval dialog against the server's waiting flag, so a refresh
  // or reconnect reopens it. A manual close is remembered until that guest leaves.
  useEffect(() => {
    if (waitingWalkInId == null) {
      dismissedWalkInIdRef.current = null;
      return;
    }
    if (
      walkInAdmit?.participantId !== waitingWalkInId &&
      dismissedWalkInIdRef.current !== waitingWalkInId
    ) {
      openWalkInAdmit(waitingWalkInId);
    }
  }, [waitingWalkInId, walkInAdmit, openWalkInAdmit]);

  const closeWalkInDialog = useCallback(() => {
    dismissedWalkInIdRef.current = walkInAdmit?.participantId ?? null;
    dismissWalkInAdmit();
  }, [walkInAdmit, dismissWalkInAdmit]);

  const handleDismissRingForHelp = useCallback(async () => {
    dismissRingForHelp();
    try {
      await api.post(`/api/events/${eventId}/ringForHelp/dismiss`);
    } catch {
      openRingForHelp();
      enqueueSnackbar("Could not dismiss the ring. Try again.", {
        variant: "error",
      });
    }
  }, [api, eventId, dismissRingForHelp, openRingForHelp, enqueueSnackbar]);

  const reviewWalkIn = useCallback(
    (id: string) => {
      dismissedWalkInIdRef.current = null;
      openWalkInAdmit(id);
    },
    [openWalkInAdmit],
  );

  const pairOpen = search.pair === true;

  const go = useCallback(
    (next: EventSearch, replace = false) =>
      navigate({
        to: "/admin/events/$eventId",
        params: { eventId },
        search: next,
        replace,
      }),
    [navigate, eventId],
  );

  // One dialog at a time: pair wins over a participant, and a step without a
  // participant or an unknown id is not worth keeping in the URL.
  useEffect(() => {
    if (search.pair) {
      if (search.participant || search.step) go({ pair: true }, true);
      return;
    }
    if (search.step && !search.participant) {
      go({}, true);
      return;
    }
    if (
      search.participant &&
      !isParticipantsLoading &&
      participants.length > 0 &&
      !selectedParticipant
    ) {
      go({}, true);
    }
  }, [
    search,
    isParticipantsLoading,
    participants.length,
    selectedParticipant,
    go,
  ]);

  useEffect(() => {
    if (!pairOpen) return;
    let cancelled = false;
    api
      .get<{ token: string }>(`/api/admin/events/${eventId}/companion/token`)
      .then((t) => {
        if (!cancelled) setCompanionToken(t.token);
      })
      .catch(() => {
        if (!cancelled) {
          enqueueSnackbar("Could not load the pairing code. Try again.", {
            variant: "error",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pairOpen, eventId, api, enqueueSnackbar]);

  const handleModeChange = (
    _: React.MouseEvent<HTMLElement>,
    newMode: string | null,
  ) => {
    if (newMode && newMode !== event?.mode) {
      setPendingMode(newMode);
      setModeDialogOpen(true);
    }
  };

  const handleModeConfirm = () => {
    if (pendingMode) {
      updateMode(pendingMode, {
        onSuccess: () => setModeDialogOpen(false),
      });
    }
  };

  const handleSelectSession = (sessionId: string) => {
    setPickerOpen(false);
    if (sessionId !== activeSession?.id) setActiveSession(sessionId);
  };

  const handleRotateToken = async () => {
    try {
      const t = await api.post<{ token: string }>(
        `/api/admin/events/${eventId}/companion/rotate`,
      );
      setCompanionToken(t.token);
      enqueueSnackbar(
        "New pairing code generated. Existing devices will need to be paired again.",
        { variant: "success" },
      );
    } catch {
      enqueueSnackbar("Could not rotate the pairing code. Try again.", {
        variant: "error",
      });
    }
  };

  const closePair = () => {
    setCompanionToken(null);
    go({}, true);
  };

  const totalCount = participants.length;
  const attendedCount = attended.length;
  const activeSessionId = activeSession?.id ?? null;

  const {
    attended: filteredAttended,
    checkedOther: filteredCheckedOther,
    walkIns: filteredWalkIns,
    pending: filteredPending,
    notAttended: filteredNotAttended,
    notDelivered: filteredNotDelivered,
    ticketUndelivered: filteredTicketUndelivered,
    deactivated: filteredDeactivated,
  } = useMemo(() => {
    const query = debouncedParticipantSearchQuery.toLowerCase();
    const byName = (a: ParticipantItem, b: ParticipantItem) =>
      a.name.localeCompare(b.name);
    const checkedOther: ParticipantItem[] = [];
    const walkIns: ParticipantItem[] = [];
    const pending: ParticipantItem[] = [];
    const notAttended: ParticipantItem[] = [];
    const notDelivered: ParticipantItem[] = [];
    const ticketUndelivered: ParticipantItem[] = [];
    const deactivated: ParticipantItem[] = [];
    for (const p of participants) {
      if (!p.name.toLowerCase().includes(query)) continue;
      if (activeSessionId && findSessionCheckIn(p, activeSessionId) != null) {
        continue;
      }
      const otherCheckIn = activeSessionId
        ? latestOtherSessionCheckIn(p, activeSessionId)
        : null;
      if (otherCheckIn?.checkedInAt) {
        checkedOther.push(p);
        continue;
      }
      if (p.walkInCode != null) walkIns.push(p);
      else if (p.activated == null) pending.push(p);
      else if (p.activated === false) deactivated.push(p);
      else if (!p.isTicketReady) ticketUndelivered.push(p);
      else if (!p.isTicketDelivered) notDelivered.push(p);
      else notAttended.push(p);
    }
    checkedOther.sort(byName);
    walkIns.sort(byName);
    pending.sort(byName);
    notAttended.sort(byName);
    notDelivered.sort(byName);
    ticketUndelivered.sort(byName);
    deactivated.sort(byName);
    return {
      attended: attended.filter((p) => p.name.toLowerCase().includes(query)),
      checkedOther,
      walkIns,
      pending,
      notAttended,
      notDelivered,
      ticketUndelivered,
      deactivated,
    };
  }, [
    participants,
    attended,
    activeSessionId,
    debouncedParticipantSearchQuery,
  ]);

  const undeliveredReadyCount = participants.filter(
    (a) =>
      a.isTicketReady &&
      !a.isTicketDelivered &&
      a.email &&
      a.activated === true,
  ).length;
  const pendingCount = participants.filter(
    (a) => a.activated == null && a.walkInCode == null,
  ).length;
  const isTicketNotReady = (a: ParticipantItem) =>
    !a.sessions.some((s) => s.checkedInAt != null) &&
    !a.isTicketReady &&
    a.walkInCode == null;
  const notReadyCount = participants.filter(isTicketNotReady).length;
  const notReadyIds = participants.filter(isTicketNotReady).map((a) => a.id);

  const hasActionsContent =
    filteredPending.length > 0 ||
    (emailConfigured && undeliveredReadyCount > 0) ||
    notReadyCount > 0 ||
    !!createParticipantProgress?.inProgress ||
    !!sendEmailProgress?.inProgress ||
    !!generateTicketQrProgress?.inProgress ||
    !!exportTicketZipProgress?.inProgress ||
    !!ticketZipDownloadId;

  if (eventError || sessionsError) {
    return (
      <Alert
        severity="error"
        action={
          <Button
            color="inherit"
            size="small"
            onClick={() => {
              refetchEvent();
              refetchSessions();
            }}
          >
            Retry
          </Button>
        }
      >
        Failed to load this event.
      </Alert>
    );
  }

  if (isEventLoading || isSessionsLoading || !event || !activeSession) {
    return <LinearProgress />;
  }

  const actionButtons = isWide ? (
    <>
      <Button
        variant="outlined"
        startIcon={<PhonelinkIcon />}
        onClick={() => go({ pair: true })}
      >
        Link companion
      </Button>
      <Button
        variant="contained"
        startIcon={<SettingsIcon />}
        onClick={() =>
          navigate({
            to: "/admin/events/$eventId/settings",
            params: { eventId },
            search: {},
          })
        }
      >
        Settings
      </Button>
    </>
  ) : (
    <>
      <IconButton
        aria-label="Link companion"
        onClick={() => go({ pair: true })}
      >
        <PhonelinkIcon />
      </IconButton>
      <IconButton
        aria-label="Settings"
        onClick={() =>
          navigate({
            to: "/admin/events/$eventId/settings",
            params: { eventId },
            search: {},
          })
        }
      >
        <SettingsIcon />
      </IconButton>
    </>
  );

  return (
    <Stack spacing={2} sx={{ pb: 10 }}>
      <Card variant="outlined" sx={{ overflow: "hidden" }}>
        <Box sx={{ p: 2 }}>
          <Stack spacing={2}>
            <Stack spacing={0.5}>
              <Stack
                direction="row"
                spacing={2}
                sx={{
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                }}
              >
                <Typography variant="h4" component="h1" sx={{ minWidth: 0 }}>
                  {event.name}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                  {actionButtons}
                </Stack>
              </Stack>
              <Typography variant="body1">
                {event.description || "(No description)"}
              </Typography>
            </Stack>
          </Stack>
        </Box>
        <Divider />
        <Stack
          direction={{ xs: "column", sm: "row" }}
          sx={{ alignItems: "stretch" }}
          divider={
            <>
              <Divider
                orientation="vertical"
                flexItem
                sx={{ display: { xs: "none", sm: "block" } }}
              />
              <Divider sx={{ display: { xs: "block", sm: "none" } }} />
            </>
          }
        >
          <Button
            variant="text"
            color="inherit"
            onClick={() => setPickerOpen(true)}
            aria-haspopup="dialog"
            aria-label={`Active session: ${activeSession.name} · ${activeSession.date}. Switch session.`}
            sx={{
              px: 2,
              py: 1.5,
              gap: 1.5,
              justifyContent: "flex-start",
              textAlign: "left",
              textTransform: "none",
              width: { xs: "100%", sm: "40%" },
              flexShrink: 0,
              borderRadius: 0,
            }}
          >
            <AccessTimeIcon color="primary" />
            <Box sx={{ minWidth: 0, flexGrow: 1 }}>
              <Typography
                variant="subtitle1"
                component="span"
                noWrap
                sx={{ display: "block" }}
              >
                {activeSession.name}
              </Typography>
              <Typography
                variant="body2"
                component="span"
                color="text.secondary"
                sx={{ display: "block" }}
              >
                {activeSession.date}
              </Typography>
            </Box>
            <SyncAltIcon color="action" />
          </Button>
          <ToggleButtonGroup
            exclusive
            value={event.mode}
            onChange={handleModeChange}
            disabled={isUpdatingMode}
            size="small"
            aria-label="Attendance mode"
            sx={{ width: "100%", flex: 1, borderRadius: 0 }}
          >
            <ToggleButton
              value="disabled"
              color="error"
              sx={{
                flex: 1,
                gap: 0.5,
                border: 0,
                borderRadius: 0,
                marginLeft: 0,
                borderRight: "1px solid",
                borderColor: "divider",
              }}
            >
              <BlockIcon fontSize="small" />
              Disabled
            </ToggleButton>
            <ToggleButton
              value="test"
              color="warning"
              sx={{
                flex: 1,
                gap: 0.5,
                border: 0,
                borderRadius: 0,
                marginLeft: 0,
                borderRight: "1px solid",
                borderColor: "divider",
              }}
            >
              <ScienceOutlinedIcon fontSize="small" />
              Test
            </ToggleButton>
            <ToggleButton
              value="live"
              color="success"
              sx={{
                flex: 1,
                gap: 0.5,
                border: 0,
                borderRadius: 0,
                marginLeft: 0,
              }}
            >
              <PlayCircleOutlineOutlinedIcon fontSize="small" />
              Live
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <Divider />
        <AttendanceSummary
          totalCount={totalCount}
          attendedCount={attendedCount}
        />
      </Card>

      {hasActionsContent && (
        <ActionsSection
          eventId={eventId}
          pendingCount={pendingCount}
          undeliveredReadyCount={undeliveredReadyCount}
          notReadyCount={notReadyCount}
          notReadyIds={notReadyIds}
          createParticipantProgress={createParticipantProgress}
          sendEmailProgress={sendEmailProgress}
          generateTicketQrProgress={generateTicketQrProgress}
          exportTicketZipProgress={exportTicketZipProgress}
          ticketZipDownloadId={ticketZipDownloadId}
          ticketZipErrorCount={ticketZipErrorCount}
          onDownloadTicketZip={downloadTicketZip}
        />
      )}

      {isParticipantsLoading && <LinearProgress />}

      {totalCount === 0 && !isParticipantsLoading && (
        <EmptyState
          icon={<PeopleAltIcon />}
          actions={
            <Stack spacing={0} sx={{ alignItems: "center" }}>
              <Button
                sx={{ color: "text.secondary" }}
                onClick={() =>
                  navigate({
                    to: "/admin/events/$eventId/addParticipantsManually",
                    params: { eventId },
                  })
                }
              >
                Add manually
              </Button>
              <Button
                sx={{ color: "text.secondary" }}
                onClick={() =>
                  navigate({
                    to: "/admin/events/$eventId/addParticipantsBySpreadsheet",
                    params: { eventId },
                  })
                }
              >
                Import spreadsheet
              </Button>
              <Button
                sx={{ color: "text.secondary" }}
                onClick={() =>
                  navigate({
                    to: "/admin/events/$eventId/dataSources",
                    params: { eventId },
                  })
                }
              >
                Add data source
              </Button>
            </Stack>
          }
        >
          No participants yet. Bring your guests in by data sources or by hand.
        </EmptyState>
      )}

      {totalCount > 0 && (
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{
            justifyContent: "space-between",
            alignItems: { xs: "stretch", sm: "center" },
          }}
        >
          <SectionHeading icon={<GroupIcon />}>Participants</SectionHeading>
          <TextField
            size="small"
            placeholder="Search participants by name…"
            value={participantSearchQuery}
            onChange={(e) => setParticipantSearchQuery(e.target.value)}
            sx={{ minWidth: { sm: 280 } }}
            slotProps={{
              htmlInput: { "aria-label": "Search participants by name" },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: participantSearchQuery ? (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label="Clear search"
                      onClick={() => setParticipantSearchQuery("")}
                      edge="end"
                    >
                      <ClearIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : null,
              },
            }}
          />
        </Stack>
      )}

      {filteredWalkIns.length > 0 && (
        <WalkInSection
          participants={filteredWalkIns}
          onOpen={(id) => go({ participant: id })}
        />
      )}

      {filteredPending.length > 0 && (
        <ParticipantGrid
          id="pending-participants"
          participants={filteredPending}
          title="To be admitted"
          onClick={(id) => go({ participant: id })}
        />
      )}

      {filteredAttended.length > 0 && (
        <ParticipantGrid
          participants={filteredAttended}
          title="Attended"
          activeSessionId={activeSession.id}
          attended
          onClick={(id) => go({ participant: id })}
        />
      )}

      {filteredCheckedOther.length > 0 && (
        <ParticipantGrid
          participants={filteredCheckedOther}
          title="Checked into another session"
          onClick={(id) => go({ participant: id })}
        />
      )}

      {filteredNotAttended.length > 0 && (
        <ParticipantGrid
          participants={filteredNotAttended}
          title="Not attended"
          onClick={(id) => go({ participant: id })}
        />
      )}

      {filteredNotDelivered.length > 0 && (
        <ParticipantGrid
          participants={filteredNotDelivered}
          title="Ticket not delivered"
          onClick={(id) => go({ participant: id })}
        />
      )}

      {filteredTicketUndelivered.length > 0 && (
        <ParticipantGrid
          participants={filteredTicketUndelivered}
          title="Ticket not ready"
          onClick={(id) => go({ participant: id })}
        />
      )}

      {filteredDeactivated.length > 0 && (
        <ParticipantGrid
          participants={filteredDeactivated}
          title="Deactivated"
          onClick={(id) => go({ participant: id })}
        />
      )}

      {totalCount > 0 &&
        filteredWalkIns.length === 0 &&
        filteredPending.length === 0 &&
        filteredAttended.length === 0 &&
        filteredCheckedOther.length === 0 &&
        filteredNotAttended.length === 0 &&
        filteredNotDelivered.length === 0 &&
        filteredTicketUndelivered.length === 0 &&
        filteredDeactivated.length === 0 && (
          <Typography color="textSecondary">No matches found.</Typography>
        )}

      <AddParticipantsButton eventId={eventId} />

      {resultDialog && (
        <ImportResultDialog
          eventId={eventId}
          resultId={resultDialog.resultId}
          onClose={dismissResultDialog}
        />
      )}

      <ModeDialog
        open={modeDialogOpen}
        currentMode={event.mode}
        pendingMode={pendingMode}
        loading={isUpdatingMode}
        onClose={() => setModeDialogOpen(false)}
        onConfirm={handleModeConfirm}
      />

      <SessionPickerDialog
        open={pickerOpen}
        sessions={sessions}
        activeSessionId={activeSession.id}
        onClose={() => setPickerOpen(false)}
        onSelect={handleSelectSession}
      />

      <PairCompanionDialog
        open={pairOpen}
        eventId={eventId}
        companionToken={companionToken}
        onRotate={handleRotateToken}
        onClose={closePair}
      />

      {walkInGuest && (
        <WalkInAdmitDialog
          eventId={eventId}
          participant={walkInGuest}
          onClose={closeWalkInDialog}
        />
      )}

      <RingForHelpDialog
        open={ringForHelp}
        onDismiss={() => void handleDismissRingForHelp()}
      />

      {selectedParticipant && (
        <ParticipantDetailsDialog
          participant={selectedParticipant}
          eventId={eventId}
          eventName={event.name}
          eventMode={event.mode}
          activeSessionId={activeSession.id}
          step={search.step ?? null}
          onStep={(step) =>
            go(
              step
                ? { participant: selectedParticipant.id, step }
                : { participant: selectedParticipant.id },
              false,
            )
          }
          onClose={() => go({}, true)}
          onReviewWalkIn={() => reviewWalkIn(selectedParticipant.id)}
        />
      )}
    </Stack>
  );
}
