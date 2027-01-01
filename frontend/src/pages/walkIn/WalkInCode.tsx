import { useEffect, useRef } from "react";
import { Box, Chip, Typography } from "@mui/material";
import type { WalkInCode as WalkInCodeData } from "./storage";
import { WalkInHeader, WalkInPage, WalkInStepper } from "./WalkInShell";

export default function WalkInCode({ saved }: { saved: WalkInCodeData }) {
  const codeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    codeRef.current?.focus();
  }, [saved.code]);

  return (
    <WalkInPage>
      <WalkInHeader
        eventName={saved.eventName}
        sessionName={saved.sessionName}
        sessionDate={saved.sessionDate}
      />
      <WalkInStepper activeStep={1}>
        <Typography sx={{ mb: 1 }}>
          Please continue your sign-up at the reception. On the kiosk device:
        </Typography>
        <Box component="ol" sx={{ m: 0, pl: 2.5 }}>
          <Typography component="li">
            Tap{" "}
            <Chip
              label="I'm a walk-in guest"
              variant="outlined"
              color="primary"
              size="small"
            />{" "}
            on the kiosk.
          </Typography>
          <Typography component="li">Punch in this code.</Typography>
        </Box>
        <Typography
          ref={codeRef}
          component="p"
          tabIndex={-1}
          align="center"
          aria-label={saved.code.split("").join(" ")}
          sx={{
            mt: 2,
            mb: 0,
            fontFamily: "monospace",
            fontWeight: 700,
            fontSize: 40,
            letterSpacing: "0.08em",
            lineHeight: 1.2,
            outline: 0,
          }}
        >
          {saved.code}
        </Typography>
      </WalkInStepper>
    </WalkInPage>
  );
}
