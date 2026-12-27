import { Box, Typography } from "@mui/material";
import DoorSlidingOutlinedIcon from "@mui/icons-material/DoorSlidingOutlined";

import type { BatteryState } from "../useBattery";
import KioskStatusLine from "./KioskStatusLine";
import { KIOSK_DISABLED_SX } from "./kioskStyles";
import type { StreamStatus } from "./useKioskStream";

export default function KioskDisabledScreen({
  eventName,
  status,
  battery,
}: {
  eventName?: string;
  status: StreamStatus;
  battery: BatteryState | null;
}) {
  const headline = "Check-in will open shortly";
  const subtitle = `Please wait until the host opens check-in${eventName ? ` for ${eventName}` : ""}.`;
  return (
    <Box sx={KIOSK_DISABLED_SX}>
      <DoorSlidingOutlinedIcon sx={{ fontSize: 200 }} />
      <Typography variant="kioskHeadline">{headline}</Typography>
      <Typography variant="kioskSubtitle" color="textSecondary">
        {subtitle}
      </Typography>
      <KioskStatusLine status={status} battery={battery} />
    </Box>
  );
}
