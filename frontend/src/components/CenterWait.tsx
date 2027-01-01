import type { PropsWithChildren } from "react";
import { Box, Fade, Stack } from "@mui/material";

interface Props extends PropsWithChildren {
  /** Whether the centered content is visible. */
  ready?: boolean;
  /** Fade duration in ms; 0 shows the content at once. */
  timeout?: number;
}

/** Full-page white wait shell shared by the boot and pairing overlays. */
export default function CenterWait({
  ready = true,
  timeout = 0,
  children,
}: Props) {
  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: (theme) => theme.zIndex.modal,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "#fff",
      }}
    >
      <Fade in={ready} appear={false} timeout={timeout}>
        <Stack spacing={32} sx={{ alignItems: "center" }}>
          {children}
        </Stack>
      </Fade>
    </Box>
  );
}
