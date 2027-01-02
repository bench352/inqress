import { useEffect, useRef, useState } from "react";
import { Box, Button, Dialog, Stack, Typography } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import EmailIcon from "@mui/icons-material/Email";
import PersonSearchIcon from "@mui/icons-material/PersonSearch";
import PhoneIcon from "@mui/icons-material/Phone";
import TouchAppOutlinedIcon from "@mui/icons-material/TouchAppOutlined";
import confirmSound from "@/assets/soundEffects/KioskNeedConfirmation.aac";
import { maskEmail, maskPhone } from "@/utils/masking";
import { useCompanionApi } from "@/api";
import { playSound } from "../sounds";
import CheckinResultDisplay from "./CheckinResultDisplay";
import { KioskPhaseFade } from "./KioskScreenTransition";
import { type CheckinResponse, isSuccessDetail } from "./types";
import { accentOnSurface, KIOSK_MARKS_SURFACE } from "./kioskStyles";

type ConfirmPhase = "input" | "loading" | "success" | "error";

const INITIAL_TIMEOUT_S = 60;

interface Props {
  eventId: string;
  participantId: string;
  title: string | null;
  name: string;
  countryCode: string | null;
  phone: string | null;
  email: string | null;
  accentColor: string;
  /** A request is going out: hold the stream's copy of it. */
  onCheckinStart?: () => void;
  /** The request settled. The name is the guest's, or null when it did not check in. */
  onCheckinSettled?: (name: string | null) => void;
  onClose: () => void;
  /** The low battery card is in front: freeze the countdown. */
  paused?: boolean;
  /** The kiosk frame the dialog portals into, so screen fades cover it. */
  container?: HTMLElement | null;
}

export default function AssistedConfirmationDialog({
  eventId,
  participantId,
  title,
  name,
  countryCode,
  phone,
  email,
  accentColor,
  onCheckinStart,
  onCheckinSettled,
  onClose,
  paused = false,
  container,
}: Props) {
  const api = useCompanionApi();
  const [phase, setPhase] = useState<ConfirmPhase>("input");
  const [result, setResult] = useState<CheckinResponse | null>(null);
  const [countdown, setCountdown] = useState(INITIAL_TIMEOUT_S);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef = useRef(INITIAL_TIMEOUT_S);

  useEffect(() => {
    playSound(confirmSound);
  }, []);

  // Read through a ref so a pause does not restart the effect and reset the
  // clock to 60.
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    countdownRef.current = INITIAL_TIMEOUT_S;
    // clearInterval cannot cancel a tick the browser already queued; without
    // this, that tick closes the confirm that replaced this dialog.
    let cancelled = false;

    timerRef.current = setInterval(() => {
      if (cancelled || pausedRef.current) return;
      countdownRef.current -= 1;
      setCountdown(countdownRef.current);
      if (countdownRef.current <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        onClose();
      }
    }, 1000);

    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [onClose]);

  const handleYes = () => {
    onCheckinStart?.();
    setPhase("loading");
    api
      .post<CheckinResponse>(
        `/api/events/${eventId}/companion/checkin/manual`,
        { participantId },
      )
      .then((data) => {
        onCheckinSettled?.(
          data.success && isSuccessDetail(data.detail)
            ? data.detail.name
            : null,
        );
        setResult(data);
        setPhase(data.success ? "success" : "error");
      })
      .catch((err: unknown) => {
        onCheckinSettled?.(null);
        const detail =
          err && typeof err === "object" && "detail" in err
            ? (err as { detail: unknown }).detail
            : null;
        setResult({
          success: false,
          detail: {
            reason: typeof detail === "string" ? detail : "Check-in failed",
          },
        });
        setPhase("error");
      });
  };
  return (
    <Dialog
      open
      fullScreen
      transitionDuration={0}
      container={container ?? undefined}
    >
      <KioskPhaseFade phaseKey={phase}>
        {phase !== "input" ? (
          <CheckinResultDisplay
            phase={phase}
            result={result}
            accentColor={accentColor}
            onDismiss={onClose}
          />
        ) : (
          <Box
            sx={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              p: 8,
            }}
          >
            <PersonSearchIcon
              sx={{
                fontSize: 120,
                color: accentOnSurface(accentColor, KIOSK_MARKS_SURFACE),
              }}
            />
            <Typography variant="kioskResultTitle">
              Confirm this is you
            </Typography>
            <Typography variant="kioskName">
              {title ? `${title} ` : ""}
              {name}
            </Typography>
            <Stack spacing={1}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <PhoneIcon fontSize="large" />
                <Typography variant="kioskDetail" sx={{ fontSize: "2.125rem" }}>
                  {countryCode && phone
                    ? `${countryCode} ${maskPhone(phone)}`
                    : "(No phone number)"}
                </Typography>
              </Stack>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <EmailIcon fontSize="large" />
                <Typography variant="kioskDetail" sx={{ fontSize: "2.125rem" }}>
                  {email ? maskEmail(email) : "(No email address)"}
                </Typography>
              </Stack>
            </Stack>
            <Stack direction="row" spacing={4} sx={{ mt: 4 }}>
              <Button
                variant="contained"
                size="large"
                color="error"
                onClick={onClose}
                startIcon={<CancelIcon />}
                sx={{
                  py: 2,
                  px: 4,
                  fontSize: "2rem",
                  width: "300px",
                }}
              >
                No ({countdown}s)
              </Button>
              <Button
                variant="contained"
                size="large"
                color="success"
                onClick={handleYes}
                startIcon={<CheckCircleIcon />}
                sx={{
                  py: 2,
                  px: 4,
                  fontSize: "2rem",
                  width: "300px",
                }}
              >
                Yes
              </Button>
            </Stack>

            <Stack
              direction="row"
              spacing={1}
              sx={{
                alignItems: "center",
                justifyContent: "center",
                color: "text.secondary",
              }}
            >
              <TouchAppOutlinedIcon fontSize="medium" />
              <Typography variant="kioskHint">
                Tap an option on the screen to select
              </Typography>
            </Stack>
          </Box>
        )}
      </KioskPhaseFade>
    </Dialog>
  );
}
