import { useEffect, useRef } from "react";
import { Box, Button, Typography } from "@mui/material";
import { useNavigate, useParams } from "@tanstack/react-router";
import { readWalkInCode } from "./storage";
import { WalkInHeader, WalkInPage, WalkInStepper } from "./WalkInShell";

const INSTRUCTIONS = ["Tap Walk-in on the kiosk.", "Punch in this code."];

export default function WalkInCode() {
  const { eventId } = useParams({ strict: false }) as { eventId: string };
  const navigate = useNavigate();
  const saved = readWalkInCode(eventId);
  const codeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    codeRef.current?.focus();
  }, [saved?.code]);

  if (!saved) {
    return (
      <WalkInPage>
        <Typography align="center" sx={{ mb: 2 }}>
          This page does not have a code.
        </Typography>
        <Button
          variant="contained"
          fullWidth
          sx={{ minHeight: 44 }}
          onClick={() =>
            navigate({ to: "/walk-in/$eventId", params: { eventId } })
          }
        >
          Open the form
        </Button>
      </WalkInPage>
    );
  }

  return (
    <WalkInPage>
      <WalkInHeader eventName={saved.eventName} />
      <WalkInStepper activeStep={1}>
        <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
          {INSTRUCTIONS.map((line) => (
            <Typography key={line} component="li">
              {line}
            </Typography>
          ))}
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
