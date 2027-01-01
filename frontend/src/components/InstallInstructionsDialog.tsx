import { Button, Stack, Typography } from "@mui/material";
import AddBoxOutlinedIcon from "@mui/icons-material/AddBoxOutlined";
import IosShareIcon from "@mui/icons-material/IosShare";
import AppDialog from "./AppDialog";

interface Props {
  open: boolean;
  onClose: () => void;
}

const stepRow = {
  direction: "row",
  spacing: 1,
  sx: { alignItems: "center", flexWrap: "wrap" },
} as const;

export default function InstallInstructionsDialog({ open, onClose }: Props) {
  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="Install InQRess on Apple devices"
      maxWidth="xs"
      actions={<Button onClick={onClose}>Got it</Button>}
    >
      <Stack spacing={1.5}>
        <Typography>To install the app on your Apple device:</Typography>
        <Stack {...stepRow}>
          <Typography>1. Tap</Typography>
          <IosShareIcon sx={{ color: "#000" }} />
          <Typography sx={{ fontWeight: 700 }}>Share</Typography>
        </Stack>
        <Stack {...stepRow}>
          <Typography>2. Tap</Typography>
          <AddBoxOutlinedIcon sx={{ color: "#000" }} />
          <Typography sx={{ fontWeight: 700 }}>Add to Home Screen</Typography>
        </Stack>
        <Typography>
          3. If you see "Open as Web App", make sure it is enabled, then tap{" "}
          <Typography component="span" sx={{ fontWeight: 700 }}>
            Add
          </Typography>{" "}
          to confirm.
        </Typography>
      </Stack>
    </AppDialog>
  );
}
