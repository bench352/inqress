import { useState } from "react";
import { Button, Snackbar } from "@mui/material";
import FullscreenIcon from "@mui/icons-material/Fullscreen";

/**
 * Offers fullscreen once on load, top centre, as a dark snackbar like the
 * scanner's reload prompt. Browsers without the API (iPhone Safari) and screens
 * already in fullscreen get nothing; it closes after ten seconds or when
 * pressed.
 */
export default function FullscreenPrompt() {
  const [open, setOpen] = useState(
    () => document.fullscreenEnabled && !document.fullscreenElement,
  );

  return (
    <Snackbar
      open={open}
      anchorOrigin={{ vertical: "top", horizontal: "center" }}
      autoHideDuration={10000}
      onClose={() => setOpen(false)}
      slotProps={{
        content: {
          sx: {
            // MUI's sm breakpoint minWidth (288) lands after merged sx rules,
            // so raise specificity to win back the shrink-wrap.
            "&.MuiSnackbarContent-root": { minWidth: 0 },
            flexGrow: "initial",
            p: 0.5,
            "& .MuiSnackbarContent-action": { m: 0, p: 0 },
          },
        },
      }}
      action={
        <Button
          color="inherit"
          size="small"
          startIcon={<FullscreenIcon />}
          onClick={() => {
            setOpen(false);
            void document.documentElement
              .requestFullscreen()
              .catch(() => undefined);
          }}
        >
          Fullscreen
        </Button>
      }
    />
  );
}
