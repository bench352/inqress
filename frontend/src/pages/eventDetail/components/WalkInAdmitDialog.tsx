import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import EmailIcon from "@mui/icons-material/Email";
import PhoneIcon from "@mui/icons-material/Phone";
import VerifiedIcon from "@mui/icons-material/Verified";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import AppDialog from "@/components/AppDialog";
import { ApiError, useApi } from "@/api";
import type { ParticipantItem } from "../useEventDetail";

interface Props {
  eventId: string;
  participant: ParticipantItem;
  onClose: () => void;
}

export default function WalkInAdmitDialog({
  eventId,
  participant,
  onClose,
}: Props) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();

  const mutation = useMutation({
    mutationFn: (action: "admit" | "dismiss") =>
      api.post(`/api/events/${eventId}/walkIn/${participant.id}/${action}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
      onClose();
    },
    onError: (err: unknown) => {
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
      enqueueSnackbar(
        err instanceof ApiError && typeof err.detail === "string"
          ? err.detail
          : "Something went wrong. Try again.",
        { variant: "error" },
      );
    },
  });

  const busy = mutation.isPending;
  const displayName = participant.title
    ? `${participant.title} ${participant.name}`
    : participant.name;
  const email = participant.email ?? "No email address";
  const phone =
    participant.countryCode && participant.phone
      ? `${participant.countryCode} ${participant.phone}`
      : "No phone number";

  return (
    <AppDialog
      open
      onClose={onClose}
      title="A walk-in guest is waiting for your approval"
    >
      <Stack spacing={2}>
        <Stack spacing={0}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography
              variant="h5"
              sx={{ fontWeight: 900, flex: 1, minWidth: 0 }}
            >
              {displayName}
            </Typography>
            {participant.walkInWaiting && (
              <Chip label="Waiting" color="warning" size="small" />
            )}
          </Stack>
          <Stack spacing={0.5} sx={{ mt: 1 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <EmailIcon color="action" />
              <Typography
                variant="body1"
                color={email.startsWith("No ") ? "text.secondary" : "inherit"}
              >
                {email}
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <PhoneIcon color="action" />
              <Typography
                variant="body1"
                color={phone.startsWith("No ") ? "text.secondary" : "inherit"}
              >
                {phone}
              </Typography>
            </Stack>
          </Stack>
        </Stack>

        <Box
          sx={{
            bgcolor: "action.hover",
            borderRadius: 1,
            p: 2,
            textAlign: "center",
          }}
        >
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              display: "block",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Walk-in code
          </Typography>
          <Typography
            sx={{
              fontFamily: "monospace",
              fontWeight: 700,
              fontSize: 34,
              letterSpacing: "0.08em",
              lineHeight: 1.2,
            }}
          >
            {participant.walkInCode}
          </Typography>
        </Box>

        <Stack spacing={1.5}>
          <Button
            variant="contained"
            color="success"
            size="large"
            startIcon={<VerifiedIcon />}
            fullWidth
            loading={busy}
            onClick={() => mutation.mutate("admit")}
          >
            Approve
          </Button>
          <Button
            variant="outlined"
            size="large"
            fullWidth
            disabled={busy}
            onClick={() => mutation.mutate("dismiss")}
          >
            Cancel on kiosk
          </Button>
        </Stack>
      </Stack>
    </AppDialog>
  );
}
