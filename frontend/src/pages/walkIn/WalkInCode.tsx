import type { ReactNode } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  Typography,
} from "@mui/material";
import { useNavigate, useParams } from "@tanstack/react-router";
import { readWalkInCode } from "./storage";

const STEPS = ["Tap Walk-in on the kiosk.", "Punch in this code."];

function Page({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "#f5f5f5",
        px: 2,
        pt: "max(16px, env(safe-area-inset-top))",
        pb: "max(16px, env(safe-area-inset-bottom))",
      }}
    >
      <Card variant="outlined" sx={{ width: "100%", maxWidth: 440 }}>
        <CardContent>{children}</CardContent>
      </Card>
    </Box>
  );
}

export default function WalkInCode() {
  const { eventId } = useParams({ strict: false }) as { eventId: string };
  const navigate = useNavigate();
  const saved = readWalkInCode(eventId);

  if (!saved) {
    return (
      <Page>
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
      </Page>
    );
  }

  return (
    <Page>
      <Typography
        variant="h5"
        component="h1"
        align="center"
        gutterBottom
        sx={{ fontWeight: 500 }}
      >
        {saved.eventName}
      </Typography>
      <Stack
        component="ol"
        spacing={1.5}
        sx={{ m: 0, mb: 2, p: 0, listStyle: "none" }}
      >
        {STEPS.map((step, index) => (
          <Stack
            key={step}
            component="li"
            direction="row"
            spacing={1.5}
            sx={{ alignItems: "flex-start" }}
          >
            <Box
              aria-hidden
              sx={{
                width: 28,
                height: 28,
                borderRadius: "50%",
                bgcolor: "primary.main",
                color: "primary.contrastText",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                flex: "0 0 28px",
              }}
            >
              {index + 1}
            </Box>
            <Typography sx={{ pt: "2px" }}>{step}</Typography>
          </Stack>
        ))}
      </Stack>
      <Typography
        component="p"
        align="center"
        aria-label={saved.code.split("").join(" ")}
        sx={{
          m: 0,
          fontFamily: "monospace",
          fontWeight: 700,
          fontSize: 40,
          letterSpacing: "0.08em",
          lineHeight: 1.2,
        }}
      >
        {saved.code}
      </Typography>
    </Page>
  );
}
