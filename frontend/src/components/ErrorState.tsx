import { Box, Button, Stack, Typography } from "@mui/material";
import CloudOffIcon from "@mui/icons-material/CloudOff";
import ErrorOutlineOutlinedIcon from "@mui/icons-material/ErrorOutlineOutlined";
import ReplayIcon from "@mui/icons-material/Replay";
import { getErrorMessage, NetworkError } from "@/api/client";

interface Props {
  error: unknown;
  onRetry?: () => void;
}

/** Centred icon, cause and Retry for a first-load failure. */
export default function ErrorState({ error, onRetry }: Props) {
  const offline = error instanceof NetworkError;
  return (
    <Stack
      spacing={2}
      sx={{ alignItems: "center", textAlign: "center", py: 6 }}
    >
      <Box
        sx={{
          display: "flex",
          color: "text.disabled",
          "& svg": { fontSize: 64 },
        }}
      >
        {offline ? <CloudOffIcon /> : <ErrorOutlineOutlinedIcon />}
      </Box>
      <Typography sx={{ maxWidth: 360 }}>{getErrorMessage(error)}</Typography>
      {onRetry && (
        <Button variant="text" startIcon={<ReplayIcon />} onClick={onRetry}>
          Retry
        </Button>
      )}
    </Stack>
  );
}
