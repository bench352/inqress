import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  Fade,
  Stack,
  Typography,
} from "@mui/material";
import { grey } from "@mui/material/colors";
import { keyframes } from "@mui/material/styles";
import ErrorOutlinedIcon from "@mui/icons-material/ErrorOutlined";
import HourglassTopOutlinedIcon from "@mui/icons-material/HourglassTopOutlined";
import NotificationsActiveIcon from "@mui/icons-material/NotificationsActive";
import { KIOSK_EDGE, KIOSK_SHADOW, kioskAccentClass } from "./kioskStyles";
import { CARD_ENTER_MS, CARD_EXIT_MS } from "./KioskScreenTransition";

const NOTICE_MS = 5000;
const ICON_SIZE = 60;

const ringPulse = keyframes`
  0% { background-color: ${grey[100]}; }
  100% { background-color: #fff9c4; }
`;

export function RingForHelpButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="contained"
      size="large"
      startIcon={<NotificationsActiveIcon fontSize="inherit" />}
      className={kioskAccentClass}
      sx={{
        "--kiosk-accent": "#fff9c4",
        "--kiosk-accent-ink": KIOSK_EDGE,
        "--variant-containedBg": "#fff9c4",
        "--variant-containedColor": KIOSK_EDGE,
        fontSize: "1.25rem",
        position: "fixed",
        top: 32,
        right: 32,
        zIndex: (theme) => theme.zIndex.modal + 3,
      }}
      onClick={onClick}
    >
      Ring for help
    </Button>
  );
}

export function RingForHelpScreen({
  open,
  pending,
  cancelPending,
  onCancel,
}: {
  open: boolean;
  pending: boolean;
  cancelPending: boolean;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={open}
      maxWidth="sm"
      fullWidth
      transitionDuration={{ enter: CARD_ENTER_MS, exit: CARD_EXIT_MS }}
      aria-labelledby="ring-for-help-title"
      sx={{ zIndex: (theme) => theme.zIndex.modal + 4 }}
      slotProps={{
        backdrop: { sx: { backgroundColor: "rgba(0, 0, 0, 0.45)" } },
        paper: {
          sx: {
            width: "min(600px, 100%)",
            m: 3,
            border: `2px solid ${KIOSK_EDGE}`,
            borderRadius: 1,
            boxShadow: "none",
            overflow: "hidden",
            textAlign: "center",
          },
        },
      }}
    >
      <Box
        sx={{
          py: 3,
          px: 2,
          bgcolor: grey[100],
          animation: pending
            ? undefined
            : `${ringPulse} 1.2s ease-in-out infinite alternate`,
        }}
      >
        <NotificationsActiveIcon
          sx={{
            fontSize: 88,
            color: KIOSK_EDGE,
            display: "block",
            mx: "auto",
          }}
        />
      </Box>
      <Box sx={{ bgcolor: "#ffffff", p: 4, pt: 3 }}>
        <Stack spacing={2.5} sx={{ alignItems: "center" }}>
          <Typography id="ring-for-help-title" variant="kioskHeadline">
            Ringing for help
          </Typography>
          <Typography variant="kioskSubtitle">
            {pending
              ? "Contacting staff…"
              : "Staff have been notified. Thank you for your patience."}
          </Typography>
          <Button
            variant="outlined"
            size="large"
            loading={pending || cancelPending}
            loadingIndicator={
              <CircularProgress color="inherit" size={24} thickness={4} />
            }
            onClick={onCancel}
          >
            Cancel
          </Button>
        </Stack>
      </Box>
    </Dialog>
  );
}

export function RingForHelpNotice({
  kind,
  onDismiss,
}: {
  kind: "quiet" | "failed";
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setOpen(false), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const failed = kind === "failed";
  const Icon = failed ? ErrorOutlinedIcon : HourglassTopOutlinedIcon;

  return createPortal(
    <Fade
      in={open}
      timeout={{ enter: CARD_ENTER_MS, exit: CARD_EXIT_MS }}
      onExited={onDismiss}
    >
      <Box
        onClick={() => setOpen(false)}
        role="status"
        aria-live="polite"
        sx={{
          position: "fixed",
          top: 32,
          left: 32,
          width: 420,
          maxWidth: "calc(100vw - 48px)",
          zIndex: (theme) => theme.zIndex.modal + 5,
          p: 2,
          bgcolor: "background.paper",
          border: `2px solid ${KIOSK_EDGE}`,
          boxShadow: KIOSK_SHADOW,
          borderRadius: 1,
          textAlign: "center",
          cursor: "pointer",
        }}
      >
        <Stack spacing={1} sx={{ alignItems: "center" }}>
          <Icon sx={{ fontSize: ICON_SIZE, color: KIOSK_EDGE }} />
          <Typography variant="kioskDetail" sx={{ color: KIOSK_EDGE }}>
            {failed
              ? "Sorry, please try again."
              : "Thank you for your patience. Please try ringing the bell after a moment."}
          </Typography>
        </Stack>
      </Box>
    </Fade>,
    document.body,
  );
}
