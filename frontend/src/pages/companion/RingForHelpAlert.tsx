import { Dialog, DialogContent, Stack, Typography } from "@mui/material";
import NotificationsActiveIcon from "@mui/icons-material/NotificationsActive";

export default function RingForHelpAlert({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      aria-labelledby="scanner-ring-for-help-title"
      sx={{ zIndex: (theme) => theme.zIndex.modal + 2 }}
      slotProps={{ paper: { onClick: onClose } }}
    >
      <DialogContent>
        <Stack spacing={2} sx={{ alignItems: "center", textAlign: "center" }}>
          <NotificationsActiveIcon sx={{ fontSize: 60 }} />
          <Typography
            id="scanner-ring-for-help-title"
            variant="h5"
            sx={{ fontWeight: 500 }}
          >
            Ring for help
          </Typography>
          <Typography variant="body1">
            A guest is waiting for staff at the reception.
          </Typography>
          <Typography variant="body1" color="textSecondary">
            Tap to dismiss
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
