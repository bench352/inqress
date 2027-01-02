import { Stack, Typography } from "@mui/material";
import CloudDoneOutlinedIcon from "@mui/icons-material/CloudDoneOutlined";
import ScienceOutlinedIcon from "@mui/icons-material/ScienceOutlined";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";

import { useSystemClock } from "@/providers/useSystemClock";
import BatteryIndicator from "../BatteryIndicator";
import type { BatteryState } from "../useBattery";
import type { StreamStatus } from "./useKioskStream";

// Bottom-right stream status: battery, test-mode indicator, live indicator,
// then the wall clock.
export default function KioskStatusLine({
  status,
  mode,
  battery,
}: {
  status: StreamStatus;
  mode?: string;
  battery: BatteryState | null;
}) {
  const { time } = useSystemClock();
  const connected = status === "connected";
  return (
    <Stack
      direction="row"
      spacing={1.5}
      data-testid="kiosk-status-line"
      sx={{
        position: "absolute",
        right: 32,
        bottom: "max(32px, env(safe-area-inset-bottom, 0px))",
        alignItems: "center",
        lineHeight: 1,
        color: "textPrimary",
      }}
    >
      <BatteryIndicator battery={battery} />
      {mode === "test" && (
        <ScienceOutlinedIcon fontSize="medium" color="warning" />
      )}
      {connected ? (
        <CloudDoneOutlinedIcon fontSize="medium" sx={{ color: "#000" }} />
      ) : (
        <CloudOffOutlinedIcon fontSize="medium" color="error" />
      )}
      <Typography variant="kioskClock">{time}</Typography>
    </Stack>
  );
}
