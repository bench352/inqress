import { useEffect } from "react";
import { Dialog, DialogContent, Stack, Typography } from "@mui/material";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import sessionSwitchedSound from "@/assets/soundEffects/CompanionSessionSwitched.aac";
import { playSound, stopSound } from "./sounds";
import { CARD_ENTER_MS, CARD_EXIT_MS } from "./kiosk/KioskScreenTransition";

const ICON_SIZE = 60;
const DISMISS_MS = 5000;

/**
 * Session-change card. Same shape as the low-battery alert, without the alarm
 * color. Mounted by the page so the dialog exit transition runs.
 */
export default function SessionChangeAlert({
  open,
  sessionId,
  sessionName,
  onClose,
}: {
  open: boolean;
  sessionId: string | null;
  sessionName: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    playSound(sessionSwitchedSound);
    navigator.vibrate?.(500);
    const timer = window.setTimeout(onClose, DISMISS_MS);
    return () => {
      window.clearTimeout(timer);
      stopSound(sessionSwitchedSound);
      navigator.vibrate?.(0);
    };
  }, [open, sessionId, onClose]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      transitionDuration={{ enter: CARD_ENTER_MS, exit: CARD_EXIT_MS }}
      aria-labelledby="session-change-title"
      sx={{ zIndex: (theme) => theme.zIndex.modal + 2 }}
      slotProps={{ paper: { onClick: onClose } }}
    >
      <DialogContent>
        <Stack spacing={2} sx={{ alignItems: "center", textAlign: "center" }}>
          <AccessTimeIcon sx={{ fontSize: ICON_SIZE }} />
          <Typography
            id="session-change-title"
            variant="h5"
            sx={{ fontWeight: 500 }}
          >
            {sessionName}
          </Typography>
          <Typography variant="body1">Session changed</Typography>
          <Typography variant="body1" color="textSecondary">
            Tap to dismiss
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
