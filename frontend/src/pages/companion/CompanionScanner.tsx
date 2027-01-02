import {
  Fragment,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  Divider,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
// Pins the self-hosted scanner WASM before this module uses it.
import "../../wasm-pin";
import { Scanner as QrScanner } from "@yudiel/react-qr-scanner";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import PhonelinkLockIcon from "@mui/icons-material/PhonelinkLock";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ScienceOutlinedIcon from "@mui/icons-material/ScienceOutlined";
import SensorsOutlinedIcon from "@mui/icons-material/SensorsOutlined";
import SensorsOffOutlinedIcon from "@mui/icons-material/SensorsOffOutlined";
import VideocamOffOutlinedIcon from "@mui/icons-material/VideocamOffOutlined";
import ErrorIcon from "@mui/icons-material/Error";
import { useParams } from "@tanstack/react-router";
import { ApiError, useCompanionApi } from "@/api";
import { useBootHold } from "@/components/bootHold";
import { useThemeColor } from "@/hooks/useThemeColor";
import { themeColor } from "@/themeColor";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { setUpdateBusy } from "@/utils/updateGate";
import { useSystemClock } from "@/providers/useSystemClock";
import scannedBeep from "@/assets/soundEffects/ScannerQRAccepted.aac";
import successSound from "@/assets/soundEffects/ScannerCheckInSuccess.aac";
import failSound from "@/assets/soundEffects/ScannerCheckInFailed.aac";
import lowBatterySound from "@/assets/soundEffects/CompanionBatteryLow.aac";
import sessionSwitchedSound from "@/assets/soundEffects/CompanionSessionSwitched.aac";
import ringForHelpSound from "@/assets/soundEffects/KioskRingForHelp.aac";
import { playSound, stopSound, useSounds } from "./sounds";
import {
  type CheckinAttribute,
  type CheckinResponse,
  isErrorDetail,
  isSuccessDetail,
} from "./kiosk/types";
import CompanionAdminSessionAlert from "./CompanionAdminSessionAlert";
import useClearAdminSession from "./useClearAdminSession";
import FullscreenPrompt from "./FullscreenPrompt";
import useWakeLock from "./useWakeLock";
import BatteryIndicator, { LowBatteryAlert } from "./BatteryIndicator";
import SessionChangeAlert from "./SessionChangeAlert";
import RingForHelpAlert from "./RingForHelpAlert";
import { readSessionChange } from "./sessionChange";
import useBattery, { type BatteryState, batteryAlertOpen } from "./useBattery";
import useStreamWatchdog from "./useStreamWatchdog";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { CAMERA_KEY, cameraErrorMessage, isCameraStartError } from "./camera";

const CameraSettingsDialog = lazy(() => import("./CameraSettingsDialog"));
const RESULT_MS = 6000;
const RESULT_WITH_ATTRIBUTES_MS = 10000;
const RESULT_ICON_SIZE = 60;
// A tracker drops the library's idle rate to 33ms. Stay at the idle pace so a
// result dialog does not keep the decoder hot.
const SCAN_INTERVAL_MS = 500;
// A ticket seen again within this window is the same hold, not a new scan.
// Long enough to survive a dropped detection frame, short enough to retry.
const SEEN_WINDOW_MS = 3000;
// A failed display read on first load would otherwise leave the scanner waiting
// until a reload.
const DISPLAY_RETRY_MS = 5000;
const SCANNER_SOUNDS = [
  scannedBeep,
  successSound,
  failSound,
  lowBatterySound,
  sessionSwitchedSound,
  ringForHelpSound,
];
const RING_VIBRATION = [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000];

function rawValues(codes: unknown): string[] {
  if (!Array.isArray(codes)) {
    const value = String(codes ?? "");
    return value ? [value] : [];
  }
  return codes
    .map((code) =>
      String((code as { rawValue?: unknown } | undefined)?.rawValue ?? ""),
    )
    .filter(Boolean);
}

interface Display {
  eventName: string;
  kioskMessage: string;
  mode: string;
  sessionId: string;
  sessionName: string;
}

type ConnectionStatus = "connecting" | "connected" | "lost";

type ScanOutcome = {
  ok: boolean;
  title?: string | null;
  name?: string;
  reason?: string;
  attributes?: CheckinAttribute[];
} | null;

// Shared bottom bar, so a closed scanner keeps the event name and the status
// mark instead of swapping to a full-screen layout without them.
function ScannerFooter({
  display,
  status,
  battery,
  busy = false,
}: {
  display: Display | null;
  status: ConnectionStatus;
  battery: BatteryState | null;
  busy?: boolean;
}) {
  const { time } = useSystemClock();
  return (
    <Box
      sx={{
        width: "100%",
        px: 2,
        py: 1.5,
        bgcolor: "#111",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 1,
      }}
    >
      <Typography
        variant="h6"
        component="div"
        noWrap
        aria-label={display?.eventName}
        sx={{ maxWidth: "100%", lineHeight: 1.3 }}
      >
        {display?.eventName ?? ""}
      </Typography>
      <Box
        sx={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          minWidth: 0,
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            minWidth: 0,
            flex: 1,
          }}
        >
          <Typography
            variant="body2"
            sx={{
              fontWeight: 500,
              lineHeight: 1,
              fontVariantNumeric: "tabular-nums",
              flexShrink: 0,
            }}
          >
            {time}
          </Typography>
          {display?.sessionName && (
            <Chip
              size="small"
              icon={<AccessTimeIcon />}
              label={display.sessionName}
              aria-label={`Active session: ${display.sessionName}`}
              sx={{
                minWidth: 0,
                bgcolor: "#e0e0e0",
                color: "#111",
                "& .MuiChip-icon": { color: "#111" },
                "& .MuiChip-label": { minWidth: 0 },
              }}
            />
          )}
        </Box>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "center", flexShrink: 0 }}
        >
          {busy && (
            <CircularProgress
              size={18}
              color="inherit"
              aria-label="Verifying ticket"
            />
          )}
          {display?.mode === "test" && (
            <ScienceOutlinedIcon
              fontSize="small"
              color="warning"
              titleAccess="Test mode"
            />
          )}
          <BatteryIndicator battery={battery} size="small" />
          {status === "connected" ? (
            <SensorsOutlinedIcon
              fontSize="small"
              sx={{ color: "#fff", flexShrink: 0 }}
            />
          ) : (
            <SensorsOffOutlinedIcon
              fontSize="small"
              color="error"
              sx={{ flexShrink: 0 }}
            />
          )}
        </Stack>
      </Box>
    </Box>
  );
}

export default function CompanionScanner() {
  useThemeColor(themeColor.scanner);
  useDocumentTitle("Scanner");
  useWakeLock();
  const { eventId } = useParams({ strict: false }) as { eventId: string };
  const api = useCompanionApi();
  const [display, setDisplay] = useState<Display | null>(null);
  const [displayLoaded, setDisplayLoaded] = useState(false);
  const [unpaired, setUnpaired] = useState(false);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [cameraErrorKind, setCameraErrorKind] = useState<string | null>(null);
  const [result, setResult] = useState<ScanOutcome>(null);
  const [busy, setBusy] = useState(false);
  const [sessionAlert, setSessionAlert] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [sessionAlertOpen, setSessionAlertOpen] = useState(false);
  const [ringForHelpOpen, setRingForHelpOpen] = useState(false);
  const [cameraDeviceId, setCameraDeviceId] = useState(
    () => localStorage.getItem(CAMERA_KEY) || "",
  );
  const [cameraDialogOpen, setCameraDialogOpen] = useState(false);
  const [scannerKey, setScannerKey] = useState(0);
  const tryAgainRef = useRef<HTMLButtonElement | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const resultTimer = useRef<number | null>(null);
  const resultLeftRef = useRef(RESULT_MS);
  const resultDeadlineRef = useRef(0);
  const mountedAt = useRef(0);
  const seenTicket = useRef<string | null>(null);
  const seenAt = useRef(0);
  const acceptLock = useRef(false);
  const resultRef = useRef<ScanOutcome>(null);
  const cameraOnRef = useRef(false);
  const displayRef = useRef<Display | null>(null);
  const ringForHelpOpenRef = useRef(false);
  const ringForHelpTokenRef = useRef<string | null>(null);
  // A ring this phone dismissed stays dismissed across sticky replay; cleared
  // when the ring ends globally.
  const dismissedRingTokenRef = useRef<string | null>(null);
  const closeSessionAlert = useCallback(() => setSessionAlertOpen(false), []);
  const handleCameraSaved = useCallback((deviceId: string) => {
    setCameraDeviceId(deviceId);
    setCameraErrorKind(null);
    setScannerKey((n) => n + 1);
  }, []);
  const openRingForHelp = useCallback((token: string | null) => {
    if (ringForHelpOpenRef.current) return;
    if (token !== null && token === dismissedRingTokenRef.current) return;
    ringForHelpTokenRef.current = token;
    ringForHelpOpenRef.current = true;
    setRingForHelpOpen(true);
    playSound(ringForHelpSound);
    navigator.vibrate?.(RING_VIBRATION);
  }, []);
  const closeRingForHelp = useCallback((cutSound: boolean) => {
    ringForHelpOpenRef.current = false;
    setRingForHelpOpen(false);
    if (cutSound) {
      stopSound(ringForHelpSound);
      navigator.vibrate?.(0);
    }
  }, []);
  const dismissRingForHelp = useCallback(() => {
    dismissedRingTokenRef.current = ringForHelpTokenRef.current;
    closeRingForHelp(true);
  }, [closeRingForHelp]);
  useEffect(
    () => () => {
      stopSound(ringForHelpSound);
      navigator.vibrate?.(0);
    },
    [],
  );
  useEffect(() => {
    displayRef.current = display;
  }, [display]);

  useEffect(() => {
    if (cameraErrorKind !== null) tryAgainRef.current?.focus();
  }, [cameraErrorKind]);

  useEffect(() => {
    const root = document.documentElement;
    const prevRoot = root.style.overflow;
    const prevBody = document.body.style.overflow;
    root.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      root.style.overflow = prevRoot;
      document.body.style.overflow = prevBody;
    };
  }, []);
  const dismissResult = useCallback(() => {
    resultRef.current = null;
    setResult(null);
    if (resultTimer.current !== null) {
      window.clearTimeout(resultTimer.current);
      resultTimer.current = null;
    }
  }, []);

  // Called where the camera pauses, so a result cannot outlive its check-in.
  const pauseScanner = useCallback(() => {
    // Closes the window where a scan already in flight could still show a
    // result after the mode left live/test.
    cameraOnRef.current = false;
    dismissResult();
    setCameraErrorKind(null);
    seenTicket.current = null;
  }, [dismissResult]);

  const loadDisplay = useCallback(async () => {
    try {
      const d = await api.get<Display>(
        `/api/events/${eventId}/companion/display`,
      );
      setDisplay(d);
      setUnpaired(false);
      if (d.mode === "disabled") {
        setSessionAlertOpen(false);
        pauseScanner();
      }
      return true;
    } catch (e: unknown) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 404)) {
        setUnpaired(true);
        pauseScanner();
        closeRingForHelp(true);
        return false;
      }
      return true;
    } finally {
      setDisplayLoaded(true);
    }
  }, [api, eventId, pauseScanner, closeRingForHelp]);

  const connectRef = useRef<() => void>(() => {});
  const markSeen = useStreamWatchdog(
    () => connectRef.current(),
    () => setStatus("lost"),
    !unpaired,
  );

  const connect = useCallback(() => {
    esRef.current?.close();
    const url = `${import.meta.env.VITE_BACKEND_API_URL ?? ""}/api/events/${eventId}/companion/streams?mode=scanner`;
    const es = new EventSource(url, { withCredentials: true });
    esRef.current = es;
    markSeen();

    es.onopen = () => {
      markSeen();
      setStatus("connected");
      // A reconnect re-reads sticky frames, so a ring that ended while offline
      // cannot leave this card up.
      closeRingForHelp(true);
    };
    es.onerror = () => {
      setStatus("lost");
      void loadDisplay().then((paired) => {
        if (!paired) es.close();
      });
    };
    es.onmessage = (ev) => {
      markSeen();
      let parsed;
      try {
        parsed = JSON.parse(ev.data);
      } catch {
        return; // ignore malformed frames
      }
      try {
        if (
          parsed.eventType === "CHANGE_MODE" &&
          typeof parsed.data?.value === "string"
        ) {
          setDisplay((d) => (d ? { ...d, mode: parsed.data.value } : d));
          if (parsed.data.value === "disabled") setSessionAlertOpen(false);
          if (parsed.data.value !== "test" && parsed.data.value !== "live") {
            pauseScanner();
          }
        }
        if (parsed.eventType === "CHANGE_SESSION") {
          const current = displayRef.current;
          const { fields, changed } = readSessionChange(current, parsed.data);
          if (changed && current?.mode !== "disabled") {
            setSessionAlert({ id: fields.sessionId, name: fields.sessionName });
            setSessionAlertOpen(true);
          }
          setDisplay((d) => (d ? { ...d, ...fields } : d));
        }
        if (parsed.eventType === "RING_FOR_HELP") {
          const token = parsed.data?.token;
          openRingForHelp(typeof token === "string" ? token : null);
        }
        if (parsed.eventType === "RING_FOR_HELP_ENDED") {
          dismissedRingTokenRef.current = null;
          closeRingForHelp(Boolean(parsed.data?.cutSound));
        }
        if (parsed.eventType === "CONTROL") {
          if (parsed.data?.command === "CLOSE") {
            window.location.assign("/companion");
          }
          if (parsed.data?.command === "REFRESH") {
            window.location.reload();
          }
        }
      } catch (err) {
        console.error("[SSE] handler error:", err);
      }
    };
  }, [
    eventId,
    loadDisplay,
    pauseScanner,
    markSeen,
    closeRingForHelp,
    openRingForHelp,
  ]);
  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  // A handheld shares the browser with the admin pages; leaving the admin
  // signed in would expose the admin section to whoever picks it up.
  const {
    cleared: adminCleared,
    failed: adminClearFailed,
    retry: retryClearAdmin,
  } = useClearAdminSession();

  const battery = useBattery();
  const batteryOpen = batteryAlertOpen(battery);
  const soundsReady = useSounds(SCANNER_SOUNDS);

  // The battery card sits above the result rather than closing it, so the
  // result's clock freezes with the card open and resumes with what was left.
  useEffect(() => {
    if (!resultRef.current) return;
    if (batteryOpen) {
      if (resultTimer.current !== null) {
        window.clearTimeout(resultTimer.current);
        resultTimer.current = null;
        resultLeftRef.current = Math.max(
          0,
          resultDeadlineRef.current - Date.now(),
        );
      }
      return;
    }
    if (resultTimer.current === null) {
      resultDeadlineRef.current = Date.now() + resultLeftRef.current;
      resultTimer.current = window.setTimeout(
        dismissResult,
        resultLeftRef.current,
      );
    }
  }, [batteryOpen, dismissResult]);
  useBootHold(
    !unpaired && !(display !== null && soundsReady),
    "Getting scanner ready...",
  );

  // An update reload must not cut a check-in in flight or its result.
  const updateBusy = busy || result !== null;
  useEffect(() => {
    setUpdateBusy(updateBusy);
  }, [updateBusy]);
  useEffect(() => () => setUpdateBusy(false), []);

  useEffect(() => {
    (async () => {
      await loadDisplay();
    })();
    connect();
    return () => {
      esRef.current?.close();
      if (resultTimer.current !== null)
        window.clearTimeout(resultTimer.current);
    };
  }, [loadDisplay, connect]);

  // The scanner stays mounted for the whole visit. Pausing it is the only stop
  // that is queued behind a camera start already in flight; unmounting is not.
  const cameraOn =
    !unpaired &&
    display !== null &&
    (display.mode === "test" || display.mode === "live");

  useEffect(() => {
    cameraOnRef.current = cameraOn;
    if (cameraOn) {
      // The error window starts when the lens starts, not when the page does.
      mountedAt.current = Date.now();
    }
  }, [cameraOn, scannerKey]);

  useEffect(() => {
    if (!displayLoaded || display || unpaired) return;
    const id = window.setInterval(() => void loadDisplay(), DISPLAY_RETRY_MS);
    return () => window.clearInterval(id);
  }, [displayLoaded, display, unpaired, loadDisplay]);

  const showResult = (outcome: Exclude<ScanOutcome, null>) => {
    playSound(outcome.ok ? successSound : failSound);
    resultRef.current = outcome;
    setResult(outcome);
    if (resultTimer.current !== null) window.clearTimeout(resultTimer.current);
    const delay = outcome.attributes?.length
      ? RESULT_WITH_ATTRIBUTES_MS
      : RESULT_MS;
    resultLeftRef.current = delay;
    resultDeadlineRef.current = Date.now() + delay;
    resultTimer.current = window.setTimeout(dismissResult, delay);
  };

  const onScan = async (codes: unknown) => {
    const text = rawValues(codes)[0];
    if (!text) return;
    // Refresh even while a result dialog is up, so a held ticket stays held.
    if (
      text === seenTicket.current &&
      Date.now() - seenAt.current < SEEN_WINDOW_MS
    ) {
      seenAt.current = Date.now();
      return;
    }
    if (acceptLock.current || resultRef.current || !cameraOnRef.current) {
      return;
    }

    acceptLock.current = true;
    seenTicket.current = text;
    seenAt.current = Date.now();
    setBusy(true);
    // Beep as soon as the ticket is accepted, not when the result arrives.
    playSound(scannedBeep);
    // Same moment as the beep. A held ticket returns above, so it stays still.
    navigator.vibrate?.(200);
    try {
      const res = await api.post<CheckinResponse>(
        `/api/events/${eventId}/companion/scan`,
        { ticket: text },
      );
      // Check-in may have closed while the scan was in flight.
      if (!cameraOnRef.current) return;
      if (res.success && isSuccessDetail(res.detail)) {
        showResult({
          ok: true,
          title: res.detail.title,
          name: res.detail.name,
          attributes: res.detail.attributes ?? [],
        });
      } else {
        const detail = isErrorDetail(res.detail) ? res.detail : null;
        showResult({
          ok: false,
          reason: detail?.reason ?? "Check-in failed",
          title: detail?.title ?? null,
          name: detail?.name ?? undefined,
          attributes: detail?.attributes ?? [],
        });
      }
    } catch (e: unknown) {
      if (e instanceof ApiError && e.status === 401) {
        setUnpaired(true);
        pauseScanner();
      } else if (cameraOnRef.current) {
        const detail =
          e && typeof e === "object" && "detail" in e
            ? (e as { detail: unknown }).detail
            : null;
        showResult({
          ok: false,
          reason: typeof detail === "string" ? detail : "Check-in failed",
        });
      }
    } finally {
      acceptLock.current = false;
      setBusy(false);
    }
  };

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        pb: "env(safe-area-inset-bottom, 0px)",
        display: "flex",
        flexDirection: "column",
        bgcolor: "#000",
        color: "#fff",
        overflow: "hidden",
        overscrollBehavior: "none",
      }}
    >
      <Box
        sx={{
          position: "relative",
          width: "100%",
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <QrScanner
          key={scannerKey}
          paused={!cameraOn || cameraErrorKind !== null || cameraDialogOpen}
          onScan={onScan}
          onError={(error) => {
            if (cameraOn && isCameraStartError(error, mountedAt.current)) {
              setCameraErrorKind(error.kind);
            }
          }}
          allowMultiple
          scanDelay={SCAN_INTERVAL_MS}
          retryDelay={SCAN_INTERVAL_MS}
          sound={false}
          tracker={(codes) => {
            const ticket = seenTicket.current;
            if (ticket && codes.some((code) => code.rawValue === ticket)) {
              seenAt.current = Date.now();
            }
          }}
          constraints={
            cameraDeviceId
              ? {
                  deviceId: { exact: cameraDeviceId },
                  width: { ideal: 1080 },
                  height: { ideal: 1920 },
                }
              : {
                  facingMode: "environment",
                  width: { ideal: 1080 },
                  height: { ideal: 1920 },
                }
          }
          components={{
            finder: false,
            torch: false,
            onOff: false,
            zoom: false,
          }}
          styles={{
            container: { width: "100%", height: "100%", aspectRatio: "auto" },
            video: {
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
            },
          }}
        />

        {!display ? (
          !unpaired && (
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CircularProgress color="inherit" />
            </Box>
          )
        ) : display.mode === "disabled" ? (
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              gap: 2,
              p: 4,
              bgcolor: "#000",
            }}
          >
            <PhonelinkLockIcon sx={{ fontSize: 72 }} />
            <Typography variant="h4">QR scanner is disabled</Typography>
            <Typography variant="subtitle1">
              The scanner will activate once the host opens check-in.
            </Typography>
          </Box>
        ) : cameraErrorKind !== null ? (
          <Stack
            role="alert"
            spacing={2}
            sx={{
              position: "absolute",
              inset: 0,
              alignItems: "center",
              justifyContent: "center",
              p: 3,
              textAlign: "center",
              bgcolor: "#000",
            }}
          >
            <Box
              sx={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                bgcolor: "rgba(237, 108, 2, 0.14)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <VideocamOffOutlinedIcon
                sx={{ fontSize: 34, color: "warning.main" }}
              />
            </Box>
            <Typography variant="h5" component="h2">
              Camera unavailable
            </Typography>
            <Typography
              variant="body1"
              sx={{ color: "#b8b8b8", maxWidth: 300 }}
            >
              {cameraErrorMessage(cameraErrorKind)}
            </Typography>
            <Button
              ref={tryAgainRef}
              variant="contained"
              size="large"
              onClick={() => {
                setCameraErrorKind(null);
                setScannerKey((n) => n + 1);
              }}
              sx={{ width: "100%", maxWidth: 240 }}
            >
              Try again
            </Button>
            <Button
              variant="outlined"
              size="large"
              color="inherit"
              onClick={() => setCameraDialogOpen(true)}
              sx={{
                width: "100%",
                maxWidth: 240,
                borderColor: "rgba(255, 255, 255, 0.55)",
              }}
            >
              Switch camera
            </Button>
          </Stack>
        ) : null}
      </Box>

      <ScannerFooter
        display={display}
        status={status}
        battery={battery}
        busy={busy && cameraOn && !result}
      />

      {/* Above the result card: the result is not closed to make room. */}
      {battery && (
        <LowBatteryAlert
          open={batteryAlertOpen(battery)}
          onClose={battery.dismiss}
        />
      )}
      <SessionChangeAlert
        open={sessionAlertOpen}
        sessionId={sessionAlert?.id ?? null}
        sessionName={sessionAlert?.name ?? ""}
        onClose={closeSessionAlert}
      />
      <RingForHelpAlert open={ringForHelpOpen} onClose={dismissRingForHelp} />

      <Dialog
        open={!!result}
        onClose={dismissResult}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: { onClick: dismissResult, sx: { overflow: "hidden" } },
        }}
      >
        {result && (
          <>
            <DialogContent sx={{ overflow: "hidden" }}>
              <Stack
                spacing={2}
                sx={{ alignItems: "center", textAlign: "center" }}
              >
                {result.ok ? (
                  <CheckCircleIcon
                    color="success"
                    sx={{ fontSize: RESULT_ICON_SIZE }}
                  />
                ) : (
                  <ErrorIcon
                    color="error"
                    sx={{ fontSize: RESULT_ICON_SIZE }}
                  />
                )}
                <Typography variant="h5" sx={{ fontWeight: 500 }} noWrap>
                  {result.ok
                    ? "Check-in successful"
                    : (result.reason ?? "Unknown error")}
                </Typography>
                {result.name && (
                  <Typography variant="h4" sx={{ fontWeight: 900 }} noWrap>
                    {result.title ? `${result.title} ` : ""}
                    {result.name}
                  </Typography>
                )}
                {result.attributes && result.attributes.length > 0 && (
                  <Stack sx={{ width: "100%" }}>
                    <Divider />
                    {/* Grid keeps each key next to its value in the DOM; the
                        key column hugs the widest key and stops at 40%. */}
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns:
                          "fit-content(40%) auto minmax(0, 1fr)",
                      }}
                    >
                      <Divider
                        orientation="vertical"
                        sx={{
                          gridColumn: 2,
                          gridRow: `1 / span ${result.attributes.length}`,
                        }}
                      />
                      {result.attributes.map((attribute) => (
                        <Fragment key={attribute.name}>
                          <Typography
                            variant="body1"
                            noWrap
                            sx={{
                              gridColumn: 1,
                              // minWidth 0 lets the fit-content(40%) cap beat a
                              // long nowrap key, so its ellipsis lands at the
                              // end (right), not the start.
                              minWidth: 0,
                              textAlign: "right",
                              color: "text.secondary",
                              pr: 1,
                              unicodeBidi: "plaintext",
                            }}
                          >
                            {attribute.name}
                          </Typography>
                          <Typography
                            variant="body1"
                            noWrap
                            sx={{
                              gridColumn: 3,
                              minWidth: 0,
                              fontWeight: 700,
                              pl: 1,
                            }}
                          >
                            {attribute.value}
                          </Typography>
                        </Fragment>
                      ))}
                    </Box>
                  </Stack>
                )}
                <Typography variant="body1" color="textSecondary">
                  Tap to dismiss
                </Typography>
              </Stack>
            </DialogContent>
          </>
        )}
      </Dialog>

      <Snackbar
        open={status === "lost" && !unpaired}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        message="Connection to the server was lost"
        action={
          <Button
            color="inherit"
            size="small"
            onClick={() => window.location.reload()}
          >
            Reload
          </Button>
        }
      />

      <CompanionAdminSessionAlert
        show={adminCleared}
        failed={adminClearFailed}
        onRetry={retryClearAdmin}
      />

      <FullscreenPrompt />

      <Suspense fallback={null}>
        <CameraSettingsDialog
          open={cameraDialogOpen}
          onSave={handleCameraSaved}
          onClose={() => setCameraDialogOpen(false)}
        />
      </Suspense>

      {unpaired && (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 1,
            p: 3,
            textAlign: "center",
            bgcolor: "#FFFFFF",
          }}
        >
          <WarningAmberIcon sx={{ fontSize: 100, color: "error.main" }} />
          <Typography variant="h6" color="error">
            This scanner cannot be used
          </Typography>
          <Typography color="textSecondary" variant="body1">
            The pairing token was rotated or the event was removed.
          </Typography>
        </Box>
      )}
    </Box>
  );
}
