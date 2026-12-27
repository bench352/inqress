import { Box, Typography } from "@mui/material";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import type { WalkInGuest } from "./types";

interface Props {
  guest: WalkInGuest;
  imageUrl: string | null;
}

export default function WalkInWait({ guest, imageUrl }: Props) {
  const title = guest.title?.trim();
  const displayName = title ? `${title} ${guest.name}` : guest.name;
  const showIcon = !imageUrl;

  return (
    <Box
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "background.paper",
      }}
    >
      <Box
        sx={{
          flex: imageUrl ? "0 1 auto" : 1,
          minHeight: 0,
          display: "flex",
          alignItems: showIcon ? "center" : "flex-start",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {imageUrl ? (
          <Box
            component="img"
            src={imageUrl}
            alt="Waiting image"
            sx={{
              width: "100%",
              height: "auto",
              maxHeight: "calc(100dvh - 70px)",
              objectFit: "contain",
              objectPosition: "center top",
              display: "block",
            }}
          />
        ) : showIcon ? (
          <HourglassEmptyIcon sx={{ fontSize: 200 }} />
        ) : null}
      </Box>

      <Box
        sx={{
          flex: imageUrl ? 1 : "0 0 auto",
          minHeight: 70,
          px: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
        }}
      >
        <Typography variant="kioskGreeting">
          Hi{" "}
          <Box component="strong" sx={{ fontWeight: 700 }}>
            {displayName}
          </Box>
          , please wait while we confirm your registration.
        </Typography>
      </Box>
    </Box>
  );
}
