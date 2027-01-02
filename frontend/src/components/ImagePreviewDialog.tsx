import { useState } from "react";
import { Box, Dialog, Skeleton, Typography } from "@mui/material";
import BrokenImageOutlinedIcon from "@mui/icons-material/BrokenImageOutlined";
import Stack from "@mui/material/Stack";

interface Props {
  open: boolean;
  src: string | null;
  alt: string;
  error?: boolean;
  onClose: () => void;
}

// Ticket images render at 1440x2560 (9:16 portrait). Size the paper once from
// that known shape so the skeleton and the loaded image share one size.
const TICKET_WIDTH = 1440;
const TICKET_HEIGHT = 2560;

function displaySize() {
  // Dialog papers keep a 32px margin on each side.
  const scale = Math.min(
    (window.innerWidth - 64) / TICKET_WIDTH,
    (window.innerHeight - 64) / TICKET_HEIGHT,
    1,
  );
  return {
    width: Math.round(TICKET_WIDTH * scale),
    height: Math.round(TICKET_HEIGHT * scale),
  };
}

/** A picture only: no chrome, the paper hugs the image, a tap closes it. */
export default function ImagePreviewDialog({
  open,
  src,
  alt,
  error = false,
  onClose,
}: Props) {
  const [size, setSize] = useState(displaySize);
  const [loaded, setLoaded] = useState(false);
  const [lastOpen, setLastOpen] = useState(open);
  const [lastSrc, setLastSrc] = useState(src);

  // Reset in place instead of remounting: a key that changes when src arrives
  // unmounts the open dialog and flashes it out between skeleton and image.
  if (lastOpen !== open) {
    setLastOpen(open);
    if (open) {
      setSize(displaySize());
      setLoaded(false);
    }
  }
  if (lastSrc !== src) {
    setLastSrc(src);
    if (open) setLoaded(false);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      slotProps={{
        paper: {
          onClick: onClose,
          sx: {
            position: "relative",
            width: error ? "auto" : size.width,
            height: error ? "auto" : size.height,
            maxWidth: "calc(100% - 32px)",
            maxHeight: "calc(100% - 32px)",
            overflow: "hidden",
          },
        },
      }}
    >
      {error ? (
        <Stack
          direction="column"
          spacing={1}
          sx={{
            justifyContent: "center",
            alignItems: "center",
            p: 4,
          }}
        >
          <BrokenImageOutlinedIcon fontSize="large" color="error" />
          <Typography color="error">
            Image got lost on its way. Sorry about that!
          </Typography>
        </Stack>
      ) : (
        <>
          <Skeleton
            variant="rectangular"
            animation={loaded ? false : "pulse"}
            sx={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              opacity: loaded ? 0 : 1,
              transition: "opacity .35s ease",
            }}
          />
          {src && (
            <Box
              component="img"
              src={src}
              alt={alt}
              onLoad={() => requestAnimationFrame(() => setLoaded(true))}
              sx={{
                display: "block",
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "contain",
                opacity: loaded ? 1 : 0,
                transition: "opacity .35s ease",
              }}
            />
          )}
        </>
      )}
    </Dialog>
  );
}
