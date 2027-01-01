import type { ReactNode } from "react";
import dayjs from "dayjs";
import {
  Box,
  Card,
  CardContent,
  Step,
  StepContent,
  StepLabel,
  Stepper,
  Typography,
} from "@mui/material";

const STEPS = ["Submit personal information", "Continue at the reception"];

export function WalkInPage({ children }: { children: ReactNode }) {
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

export function WalkInHeader({
  eventName,
  sessionName,
  sessionDate,
}: {
  eventName: string;
  sessionName?: string;
  sessionDate?: string;
}) {
  return (
    <>
      <Typography
        variant="h5"
        component="h1"
        align="center"
        sx={{ fontWeight: 500 }}
      >
        {eventName}
      </Typography>
      {sessionName && (
        <Typography variant="body2" color="text.secondary" align="center">
          {sessionName}
          {sessionDate && ` · ${dayjs(sessionDate).format("MMM D, YYYY")}`}
        </Typography>
      )}
      <Typography
        variant="body2"
        color="text.secondary"
        align="center"
        sx={{ mb: 2 }}
      >
        Check in as a walk-in guest
      </Typography>
    </>
  );
}

export function WalkInStepper({
  activeStep,
  children,
}: {
  activeStep: 0 | 1;
  children: ReactNode;
}) {
  return (
    <Stepper orientation="vertical" activeStep={activeStep}>
      {STEPS.map((label, index) => (
        <Step key={label}>
          <StepLabel aria-current={activeStep === index ? "step" : undefined}>
            {label}
          </StepLabel>
          {activeStep === index && <StepContent>{children}</StepContent>}
        </Step>
      ))}
    </Stepper>
  );
}
