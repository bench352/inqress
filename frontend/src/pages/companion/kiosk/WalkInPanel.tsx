import { memo, useRef, useState } from "react";
import { Box, Button, Card, Stack, Typography } from "@mui/material";
import BackspaceIcon from "@mui/icons-material/Backspace";
import CloseIcon from "@mui/icons-material/Close";
import MeetingRoomOutlinedIcon from "@mui/icons-material/MeetingRoomOutlined";
import { QRCodeSVG } from "qrcode.react";
import { ApiError, useCompanionApi } from "@/api";
import type { WalkInGuest } from "./types";
import useIdleDismiss from "./useIdleDismiss";
import {
  DIAL_ACTION_FONT_SIZE,
  DIAL_BUTTON_HEIGHT,
  DIAL_DIGIT_FONT_SIZE,
  DIAL_PAD_MAX_WIDTH,
} from "./PhoneDialPad";
import {
  accentOnSurface,
  KIOSK_MARKS_SURFACE,
  kioskAccentClass,
  kioskContainedSx,
  kioskFrameClass,
  KIOSK_EDGE,
} from "./kioskStyles";

interface Props {
  eventId: string;
  accentColor: string;
  onAccepted: (guest: WalkInGuest) => void;
  onClose: () => void;
  onUnpaired: () => void;
  paused?: boolean;
}

const CARD_MAX_WIDTH = 480;
const SLOT_HEIGHT = 48;
const SLOT_FONT_SIZE = 22;
const KEYS: (string | null)[] = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  null,
  "0",
  "back",
];

/** Memoized so pad input never redraws the form QR. */
const FormQr = memo(function FormQr({ value }: { value: string }) {
  return (
    <QRCodeSVG
      value={value}
      title="QR code for the walk-in form"
      size={1024}
      level="M"
      marginSize={2}
      style={{ width: "100%", height: "100%", display: "block" }}
    />
  );
});

function StepHeading({
  step,
  title,
  body,
}: {
  step: number;
  title: string;
  body: string;
}) {
  return (
    <Stack
      spacing={0.5}
      sx={{
        alignItems: "center",
        textAlign: "center",
        px: 3,
        pt: 5,
        pb: 1,
      }}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Box
          component="span"
          sx={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            bgcolor: "common.black",
            color: "common.white",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "1rem",
            fontWeight: 700,
            flex: "0 0 auto",
          }}
        >
          {step}
        </Box>
        <Typography variant="kioskSectionHeading" component="h2">
          {title}
        </Typography>
      </Stack>
      <Typography
        variant="kioskSubtitle"
        color="text.secondary"
        sx={{ textAlign: "center" }}
      >
        {body}
      </Typography>
    </Stack>
  );
}

export default function WalkInPanel({
  eventId,
  accentColor,
  onAccepted,
  onClose,
  onUnpaired,
  paused = false,
}: Props) {
  const api = useCompanionApi();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const codeRef = useRef("");
  const bumpIdle = useIdleDismiss(onClose, !submitting, paused);

  const formUrl = `${window.location.origin}/walk-in/${eventId}`;

  const clearCode = () => {
    codeRef.current = "";
    setCode("");
  };

  const submit = async (value: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const data = await api.post<{ guest: WalkInGuest | null }>(
        `/api/events/${eventId}/companion/walkIn/code`,
        { code: value },
      );
      clearCode();
      if (data.guest === null) {
        setError("Incorrect code");
        return;
      }
      onAccepted(data.guest);
    } catch (e: unknown) {
      clearCode();
      if (e instanceof ApiError && e.status === 401) {
        onUnpaired();
        return;
      }
      setError(
        e instanceof ApiError &&
          (e.status === 403 || e.status === 429 || e.status === 409) &&
          typeof e.detail === "string"
          ? e.detail
          : "Sorry, please try again",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (submitting || codeRef.current.length >= 6) return;
    const next = codeRef.current + digit;
    codeRef.current = next;
    setCode(next);
    setError(null);
    bumpIdle();
    if (next.length === 6) void submit(next);
  };

  const handleBackspace = () => {
    if (submitting) return;
    codeRef.current = codeRef.current.slice(0, -1);
    setCode(codeRef.current);
    setError(null);
    bumpIdle();
  };

  const cardSx = {
    minWidth: 0,
    display: "grid",
    gridTemplateRows: "subgrid",
    gridRow: "1 / span 2",
  } as const;

  return (
    <Box
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "grey.100",
        p: 3,
      }}
    >
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          textAlign: "center",
          px: 5,
        }}
      >
        <MeetingRoomOutlinedIcon
          sx={{
            fontSize: "3rem",
            color: accentOnSurface(accentColor, KIOSK_MARKS_SURFACE),
            flex: "0 0 auto",
          }}
        />
        <Typography variant="kioskInstruction" component="h1">
          Sign up as a walk-in guest
        </Typography>
      </Box>

      <Box
        sx={{
          flex: "0 0 auto",
          display: "grid",
          gridTemplateColumns: `repeat(2, minmax(0, ${CARD_MAX_WIDTH}px))`,
          gridTemplateRows: "auto auto",
          justifyContent: "center",
          columnGap: 3,
          rowGap: 0,
        }}
      >
        <Card
          variant="outlined"
          className={kioskFrameClass}
          sx={{ ...cardSx, gridColumn: 1 }}
        >
          <StepHeading
            step={1}
            title="Submit your personal details"
            body="Scan the QR code and fill in the form."
          />
          <Box
            sx={{
              px: 3,
              pb: 3,
              minHeight: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Box
              sx={{
                width: "100%",
                maxWidth: DIAL_PAD_MAX_WIDTH,
                aspectRatio: "1",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FormQr value={formUrl} />
            </Box>
          </Box>
        </Card>

        <Card
          variant="outlined"
          className={kioskFrameClass}
          sx={{ ...cardSx, gridColumn: 2 }}
        >
          <StepHeading
            step={2}
            title="Already have a code?"
            body="Type the 6-digit code from your phone."
          />

          <Stack
            sx={{
              px: 3,
              pb: 3,
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
            }}
          >
            <Box
              sx={{
                width: "100%",
                maxWidth: DIAL_PAD_MAX_WIDTH,
                display: "flex",
                flexDirection: "column",
                gap: 0.5,
              }}
            >
              <Box sx={{ position: "relative", height: "2rem" }}>
                {error && (
                  <Typography
                    role="alert"
                    variant="kioskSubtitle"
                    color="error"
                    sx={{
                      position: "absolute",
                      insetInline: 0,
                      bottom: 0,
                      textAlign: "center",
                      fontWeight: 700,
                    }}
                  >
                    {error}
                  </Typography>
                )}
              </Box>

              <Stack direction="row" spacing={1} sx={{ width: "100%" }}>
                {Array.from({ length: 6 }, (_, index) => (
                  <Box
                    key={index}
                    sx={{
                      flex: 1,
                      height: SLOT_HEIGHT,
                      border: "2px solid",
                      borderColor: error ? "error.main" : KIOSK_EDGE,
                      borderRadius: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: SLOT_FONT_SIZE,
                    }}
                  >
                    {code[index] ?? ""}
                  </Box>
                ))}
              </Stack>
            </Box>

            <Box
              sx={{
                width: "100%",
                maxWidth: DIAL_PAD_MAX_WIDTH,
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 1,
              }}
            >
              {KEYS.map((key, index) =>
                key === null ? (
                  <Box key={index} />
                ) : key === "back" ? (
                  <Button
                    key={index}
                    fullWidth
                    variant="outlined"
                    aria-label="Delete digit"
                    disabled={submitting}
                    onClick={handleBackspace}
                    sx={{
                      height: DIAL_BUTTON_HEIGHT,
                      fontSize: DIAL_ACTION_FONT_SIZE,
                    }}
                  >
                    <BackspaceIcon />
                  </Button>
                ) : (
                  <Button
                    key={index}
                    fullWidth
                    variant="contained"
                    className={kioskAccentClass}
                    disabled={submitting}
                    onClick={() => handleDigit(key)}
                    sx={{
                      height: DIAL_BUTTON_HEIGHT,
                      fontSize: DIAL_DIGIT_FONT_SIZE,
                      ...kioskContainedSx(accentColor),
                    }}
                  >
                    {key}
                  </Button>
                ),
              )}
            </Box>

            <Button
              variant="outlined"
              startIcon={<CloseIcon />}
              onClick={onClose}
              sx={{
                width: "100%",
                maxWidth: DIAL_PAD_MAX_WIDTH,
                height: DIAL_BUTTON_HEIGHT,
                fontSize: DIAL_ACTION_FONT_SIZE,
              }}
            >
              Cancel
            </Button>
          </Stack>
        </Card>
      </Box>
    </Box>
  );
}
