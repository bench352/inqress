import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import NotificationsActiveIcon from "@mui/icons-material/NotificationsActive";

export default function RingForHelpDialog({
  open,
  loading,
  onDismiss,
}: {
  open: boolean;
  loading?: boolean;
  onDismiss: () => void;
}) {
  return (
    <Dialog
      open={open}
      maxWidth="xs"
      fullWidth
      aria-labelledby="ring-for-help-dialog-title"
      sx={{ zIndex: (theme) => theme.zIndex.modal + 1 }}
    >
      <DialogTitle id="ring-for-help-dialog-title" sx={{ textAlign: "center" }}>
        <NotificationsActiveIcon
          sx={{ fontSize: 40, display: "block", mx: "auto", mb: 1 }}
        />
        Ring for help
      </DialogTitle>
      <DialogContent>
        <Typography variant="body1" sx={{ mb: 2, textAlign: "center" }}>
          A guest is waiting for staff at the reception.
        </Typography>
        <Button
          variant="outlined"
          size="large"
          fullWidth
          loading={loading}
          onClick={onDismiss}
        >
          Dismiss
        </Button>
      </DialogContent>
    </Dialog>
  );
}
