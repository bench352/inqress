import { useCallback, useRef, useState } from "react";
import { useSnackbar } from "notistack";
import { CircularProgress, type SxProps, type Theme } from "@mui/material";

import { ApiError, useApi } from "../../api";
import { downloadBlob } from "@/utils/download";
import DownloadingMessage from "@/components/DownloadingMessage";
import {
  resetDownloadProgress,
  setDownloadProgress,
} from "@/utils/downloadProgress";

const DOWNLOAD_SNACKBAR_KEY = "ticket-zip-download";

// Dark snackbar, matching the "Updating…" one (SnackbarAlert renders an Alert).
const snackbarSx: SxProps<Theme> = {
  "&&": {
    backgroundColor: (theme) => theme.vars?.palette.SnackbarContent.bg,
    color: (theme) => theme.vars?.palette.SnackbarContent.color,
  },
};

export interface TicketZipDownloadState {
  ticketZipDownloadId: string | null;
  ticketZipErrorCount: number;
  offerTicketZip: (downloadId: string, numErrors: number) => void;
  downloadTicketZip: () => Promise<void>;
}

export function useTicketZipDownload(eventId: string): TicketZipDownloadState {
  const api = useApi();
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();
  // Guards against a second click starting a parallel fetch mid-download.
  const downloadingRef = useRef(false);
  // The finished zip the event is offering. Held until the user downloads it.
  const [ticketZipDownloadId, setTicketZipDownloadId] = useState<string | null>(
    null,
  );
  // How many ticket images were missing from that zip, shown on the download card.
  const [ticketZipErrorCount, setTicketZipErrorCount] = useState(0);

  const offerTicketZip = useCallback(
    (downloadId: string, numErrors: number) => {
      setTicketZipDownloadId(downloadId);
      setTicketZipErrorCount(numErrors);
    },
    [],
  );

  /** The zip stays on the server until it expires, so the card stays after a download and a failed one can be retried. */
  const downloadTicketZip = useCallback(async () => {
    if (!ticketZipDownloadId || downloadingRef.current) return;
    downloadingRef.current = true;
    const downloadPath = `/api/events/${eventId}/ticketImages/${ticketZipDownloadId}`;
    resetDownloadProgress();
    // icon/sx are read by SnackbarAlert but absent from notistack's options
    // type; a variable (not a literal) sidesteps the excess-property check.
    const options = {
      key: DOWNLOAD_SNACKBAR_KEY,
      persist: true,
      preventDuplicate: true,
      icon: <CircularProgress size={20} color="inherit" />,
      sx: snackbarSx,
    };
    enqueueSnackbar(<DownloadingMessage />, options);
    try {
      const blob = await api.getBlobWithProgress(
        downloadPath,
        setDownloadProgress,
      );
      closeSnackbar(DOWNLOAD_SNACKBAR_KEY);
      downloadBlob(blob, "tickets.zip");
      enqueueSnackbar("Ticket images downloaded.", { variant: "success" });
    } catch (err) {
      closeSnackbar(DOWNLOAD_SNACKBAR_KEY);
      if (err instanceof ApiError && err.status === 404) {
        setTicketZipDownloadId(null);
        setTicketZipErrorCount(0);
        enqueueSnackbar(
          "That export has expired or was replaced. Start a new one from event settings.",
          { variant: "error" },
        );
        return;
      }
      enqueueSnackbar("Could not download the ticket images. Try again.", {
        variant: "error",
      });
    } finally {
      resetDownloadProgress();
      downloadingRef.current = false;
    }
  }, [eventId, ticketZipDownloadId, api, enqueueSnackbar, closeSnackbar]);

  return {
    ticketZipDownloadId,
    ticketZipErrorCount,
    offerTicketZip,
    downloadTicketZip,
  };
}
