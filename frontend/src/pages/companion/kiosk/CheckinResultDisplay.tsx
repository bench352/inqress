import { useEffect, useRef } from "react";
import {
  Alert,
  Box,
  CircularProgress,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import { keyframes } from "@mui/material/styles";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorIcon from "@mui/icons-material/Error";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import successSound from "@/assets/soundEffects/KioskCheckInSuccess.aac";
import failSound from "@/assets/soundEffects/KioskCheckInFailed.aac";
import { useConfetti } from "@/hooks/useConfetti";
import { playSound } from "../sounds";
import {
  type CheckinAttribute,
  type CheckinResponse,
  isErrorDetail,
  isSuccessDetail,
} from "./types";
import { accentOnSurface } from "./kioskStyles";

interface Props {
  phase: "loading" | "success" | "error";
  result: CheckinResponse | null;
  errorMessage?: string;
  accentColor?: string;
  emailConfigured?: boolean;
  onDismiss: () => void;
}

const RESULT_ICON_SIZE = 128;
const LOADING_SIZE = 96;
const DISMISS_DELAY_MS = 5000;
const BAND_DISMISS_DELAY_MS = 10000;
// A fast check-in settles before the spinner ever shows.
const LOADING_DELAY_MS = 1000;
const LOADING_REVEAL_MS = 250;
const loadingReveal = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;
const TOP_SX = {
  flex: 1,
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  gap: 4,
  p: 4,
} as const;

function KioskAttributes({ attributes }: { attributes: CheckinAttribute[] }) {
  if (attributes.length === 0) return null;
  return (
    <>
      <Divider />
      <Stack
        direction="row"
        divider={<Divider orientation="vertical" flexItem />}
        sx={{ flex: "none", alignItems: "stretch", textAlign: "center" }}
      >
        {attributes.map((attribute) => (
          <Stack
            key={attribute.name}
            spacing={0.5}
            sx={{ flex: 1, minWidth: 0, alignItems: "center", px: 3, py: 2 }}
          >
            <Typography
              noWrap
              sx={{
                alignSelf: "stretch",
                fontSize: 32,
                color: "text.secondary",
              }}
            >
              {attribute.name}
            </Typography>
            <Typography
              noWrap
              sx={{ alignSelf: "stretch", fontSize: 60, fontWeight: 700 }}
            >
              {attribute.value}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </>
  );
}

export default function CheckinResultDisplay({
  phase,
  result,
  errorMessage = "",
  accentColor,
  emailConfigured = false,
  onDismiss,
}: Props) {
  const { fire: fireConfetti } = useConfetti();

  useEffect(() => {
    if (phase === "success") {
      playSound(successSound);
      fireConfetti();
    }
    if (phase === "error") playSound(failSound);
  }, [phase, fireConfetti]);

  const errorDetail =
    phase === "error" &&
    result &&
    !result.success &&
    isErrorDetail(result.detail)
      ? result.detail
      : null;
  const successDetail =
    phase === "success" && result?.success && isSuccessDetail(result.detail)
      ? result.detail
      : null;
  const attributes = successDetail?.attributes ?? errorDetail?.attributes ?? [];
  const hasBand = attributes.length > 0;

  // A parent re-render must not restart the dismiss timer.
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (phase === "loading") return;
    const timer = setTimeout(
      () => onDismissRef.current(),
      hasBand ? BAND_DISMISS_DELAY_MS : DISMISS_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [phase, hasBand]);

  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        cursor: phase === "loading" ? "default" : "pointer",
      }}
      onClick={phase === "loading" ? undefined : onDismiss}
    >
      <Box sx={TOP_SX}>
        {phase === "loading" && (
          <Stack
            spacing={4}
            sx={{
              alignItems: "center",
              opacity: 0,
              animation: `${loadingReveal} ${LOADING_REVEAL_MS}ms ease ${LOADING_DELAY_MS}ms forwards`,
            }}
          >
            <CircularProgress
              size={LOADING_SIZE}
              sx={{
                color: accentColor ? accentOnSurface(accentColor) : undefined,
              }}
            />
            <Typography variant="kioskResultTitle">Just a moment...</Typography>
          </Stack>
        )}
        {successDetail && (
          <>
            <CheckCircleIcon
              sx={{ fontSize: RESULT_ICON_SIZE, color: "success.main" }}
            />
            <Typography variant="kioskResultTitle">Welcome</Typography>
            <Typography variant="kioskName">
              {successDetail.title ? `${successDetail.title} ` : ""}
              {successDetail.name}
            </Typography>
            {successDetail.method === "walk-in" && emailConfigured && (
              <Alert
                severity="info"
                variant="outlined"
                icon={<InfoOutlinedIcon sx={{ fontSize: 48 }} />}
                sx={{
                  maxWidth: 900,
                  color: accentColor ? accentOnSurface(accentColor) : undefined,
                  borderColor: accentColor
                    ? accentOnSurface(accentColor)
                    : undefined,
                  "& .MuiAlert-icon": {
                    color: accentColor
                      ? accentOnSurface(accentColor)
                      : undefined,
                  },
                }}
              >
                <Typography variant="kioskBody">
                  Your QR code ticket will be delivered to your email address
                </Typography>
              </Alert>
            )}
          </>
        )}
        {phase === "error" && (
          <>
            <ErrorIcon
              sx={{ fontSize: RESULT_ICON_SIZE, color: "error.main" }}
            />
            <Typography variant="kioskResultHeading">
              {errorDetail?.reason ?? (errorMessage || "Unknown error")}
            </Typography>
            {errorDetail?.name && (
              <Typography variant="kioskName">
                {errorDetail.title ? `${errorDetail.title} ` : ""}
                {errorDetail.name}
              </Typography>
            )}
          </>
        )}
      </Box>
      <KioskAttributes attributes={attributes} />
    </Box>
  );
}
