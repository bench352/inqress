import {
  Box,
  Button,
  Divider,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import DOMPurify from "dompurify";
import { useSnackbar } from "notistack";
import { useApi } from "@/api";
import AppDialog from "@/components/AppDialog";
import { useAppInfo } from "@/providers/useAppInfo";

interface Props {
  open: boolean;
  eventId: string;
  participantId: string;
  participantEmail: string;
  eventName: string;
  onClose: () => void;
}

export default function EmailTicketDialog({
  open,
  eventId,
  participantId,
  participantEmail,
  eventName,
  onClose,
}: Props) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const { fromHeader, fromError: infoFromError } = useAppInfo();

  const previewQuery = useQuery({
    queryKey: ["emailPreview", eventId, participantId],
    queryFn: () =>
      api.getText(
        `/api/events/${eventId}/participants/${participantId}/email/preview`,
      ),
    enabled: open,
  });

  const settingsQuery = useQuery({
    queryKey: ["emailSettings", eventId],
    queryFn: () =>
      api.get<{
        subject: string | null;
        fromHeader: string | null;
        fromError: string | null;
      }>(`/api/events/${eventId}/emailSettings`),
    enabled: open,
  });

  // The event's own sender name, until its settings load.
  const from = settingsQuery.data
    ? {
        text: settingsQuery.data.fromHeader ?? "",
        error: settingsQuery.data.fromError,
      }
    : { text: fromHeader, error: infoFromError };

  const sendMutation = useMutation({
    mutationFn: async () => {
      await api.post(
        `/api/events/${eventId}/participants/${participantId}/email`,
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
      enqueueSnackbar("Email sent.", { variant: "success" });
      onClose();
    },
  });

  const previewHtml = previewQuery.data ?? null;

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      title="Email ticket"
      actions={
        <>
          <Button onClick={onClose} disabled={sendMutation.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => sendMutation.mutate()}
            loading={sendMutation.isPending}
            disabled={!previewHtml}
          >
            Send email
          </Button>
        </>
      }
    >
      <Box sx={{ mt: 1 }}>
        {previewQuery.isLoading && (
          <Paper variant="outlined" sx={{ overflow: "hidden" }}>
            {[0, 1, 2].map((row) => (
              <Box key={row}>
                <Box sx={{ px: 2, py: 1 }}>
                  <Skeleton
                    variant="text"
                    width={row === 0 ? "45%" : row === 1 ? "35%" : "55%"}
                  />
                </Box>
                <Divider />
              </Box>
            ))}
            <Box sx={{ p: 2 }}>
              <Stack spacing={1}>
                <Skeleton variant="text" width="92%" />
                <Skeleton variant="text" width="86%" />
                <Skeleton variant="text" width="70%" />
                <Skeleton variant="text" width="80%" />
              </Stack>
            </Box>
          </Paper>
        )}
        {!previewQuery.isLoading && !previewHtml && (
          <Typography color="error">
            Could not load the email preview.
          </Typography>
        )}
        {previewHtml && (
          <Paper variant="outlined" sx={{ overflow: "hidden" }}>
            <Box sx={{ px: 2, py: 1 }}>
              <Typography
                variant="body1"
                color={from.error ? "error" : undefined}
              >
                <strong>From: </strong> {from.error ?? from.text}
              </Typography>
            </Box>
            <Divider />
            <Box sx={{ px: 2, py: 1 }}>
              <Typography variant="body1">
                <strong>To: </strong> {participantEmail}
              </Typography>
            </Box>
            <Divider />
            <Box sx={{ px: 2, py: 1 }}>
              <Typography variant="body1">
                <strong>Subject:</strong>{" "}
                {settingsQuery.data?.subject ?? `[Ticket] ${eventName}`}
              </Typography>
            </Box>
            <Divider />
            <Box
              sx={{ p: 2 }}
              dangerouslySetInnerHTML={{
                __html: DOMPurify.sanitize(previewHtml),
              }}
            />
          </Paper>
        )}
      </Box>
    </AppDialog>
  );
}
