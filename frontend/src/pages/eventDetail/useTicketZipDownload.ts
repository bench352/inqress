import { useCallback, useState } from "react";
import { useSnackbar } from "notistack";

import { ApiError, useApi } from "../../api";

export interface TicketZipDownloadState {
  ticketZipDownloadId: string | null;
  ticketZipErrorCount: number;
  offerTicketZip: (downloadId: string, numErrors: number) => void;
  downloadTicketZip: () => Promise<void>;
}

export function useTicketZipDownload(eventId: string): TicketZipDownloadState {
  const api = useApi();
  const { enqueueSnackbar } = useSnackbar();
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
    if (!ticketZipDownloadId) return;
    const downloadPath = `/api/events/${eventId}/ticketImages/${ticketZipDownloadId}`;
    try {
      const blob = await api.getBlob(downloadPath);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "tickets.zip";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      enqueueSnackbar("Ticket images downloaded.", { variant: "success" });
    } catch (err) {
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
    }
  }, [eventId, ticketZipDownloadId, api, enqueueSnackbar]);

  return {
    ticketZipDownloadId,
    ticketZipErrorCount,
    offerTicketZip,
    downloadTicketZip,
  };
}
