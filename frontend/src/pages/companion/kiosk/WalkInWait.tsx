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

  return (
    <Box
      sx={{
        // Fills the frame it is placed in: the kiosk's full-height wrapper or
        // the scaled admin preview.
        height: "100%",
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
          alignItems: imageUrl ? "flex-start" : "center",
          justifyContent: "center",
          overflow: "hidden",
          bgcolor: imageUrl ? undefined : "grey.100",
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
              maxHeight: "100%",
              objectFit: "contain",
              objectPosition: "center top",
              display: "block",
            }}
          />
        ) : (
          <HourglassEmptyIcon sx={{ fontSize: 200 }} />
        )}
      </Box>

      <Box
        sx={{
          // Takes whatever height the image leaves, so the greeting stays centered.
          flex: imageUrl ? "1 0 auto" : "0 0 auto",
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
