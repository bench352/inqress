import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Card,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  LinearProgress,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PhonelinkIcon from "@mui/icons-material/Phonelink";
import { useNavigate } from "@tanstack/react-router";
// Pins the self-hosted scanner WASM before this module uses it.
import "../../wasm-pin";
import { Scanner as QrScanner } from "@yudiel/react-qr-scanner";
import { useCompanionApi } from "@/api";
import CenterWait from "@/components/CenterWait";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { isCameraStartError } from "./camera";
import {
  companionModeTo,
  readPairHash,
  writePairing,
  type CompanionMode,
  type PairLink,
} from "./pairing";

const INVALID_LINK =
  "The pairing link is not valid. Please pair again by scanning the QR Code from the admin page.";
const MISSING_MODE =
  "This pairing link is missing a mode. Please pair again by scanning the QR Code from the admin page.";
const PAIR_FAILED =
  "Pairing failed. Please pair again by scanning the QR Code from the admin page.";
const CAMERA_UNAVAILABLE =
  "Camera unavailable. Check camera settings on the Companion device page.";

interface PairError {
  message: string;
  action: "scan" | "back";
}

type ReadyPair = PairLink & { mode: CompanionMode };

function isReadyPair(link: PairLink): link is ReadyPair {
  return link.mode !== null;
}

function asString(v: unknown): string {
  if (Array.isArray(v)) {
    const first = v[0] as { rawValue?: unknown } | undefined;
    return String(first?.rawValue ?? "");
  }
  return String(v ?? "");
}

export default function CompanionJoin() {
  useDocumentTitle("Pair companion");
  const navigate = useNavigate();
  const companionApi = useCompanionApi();
  const [urlHash, setUrlHash] = useState<string | null>(() =>
    window.location.hash.startsWith("#v1.") ? window.location.hash : null,
  );
  const [pendingPair] = useState(() => readPairHash(urlHash ?? ""));
  const [error, setError] = useState<PairError | null>(() => {
    if (!urlHash) return null;
    if (!pendingPair) return { message: INVALID_LINK, action: "scan" };
    if (!pendingPair.mode) return { message: MISSING_MODE, action: "scan" };
    return null;
  });
  const [busy, setBusy] = useState(() => Boolean(urlHash && pendingPair?.mode));
  const [replacePrompt, setReplacePrompt] = useState<
    (ReadyPair & { oldName: string }) | null
  >(null);
  const [cameraError, setCameraError] = useState(false);
  const [scannerKey, setScannerKey] = useState(0);
  const scannerMountedAt = useRef(0);
  const exchangingRef = useRef(false);

  useEffect(() => {
    scannerMountedAt.current = Date.now();
  }, [scannerKey]);

  // The destructive step: exchanges the token, replacing the session cookie.
  const exchangePairing = useCallback(
    async ({ eventId, token, mode, open }: ReadyPair) => {
      setError(null);
      setBusy(true);
      try {
        const res = await companionApi.postNoAuth<{
          eventId: string;
          name: string;
        }>("/api/companion/session", { event_id: eventId, token });
        // The token has been exchanged; drop it from the URL and history.
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
        writePairing({ eventId: res.eventId, mode });
        if (open) {
          navigate(companionModeTo(mode, res.eventId));
        } else {
          navigate({ to: "/companion" });
        }
      } catch (e: unknown) {
        const detail =
          e && typeof e === "object" && "detail" in e
            ? (e as { detail: unknown }).detail
            : null;
        setError({
          message: typeof detail === "string" ? detail : PAIR_FAILED,
          action: "scan",
        });
        setBusy(false);
      }
    },
    [companionApi, navigate],
  );

  // Guard for every exchange path (QR, hash): if this browser already holds a
  // live pairing for a DIFFERENT event, confirm before replacing it.
  const requestPairing = useCallback(
    async (link: ReadyPair) => {
      if (exchangingRef.current) return;
      exchangingRef.current = true;
      try {
        let current: { eventId: string; name: string } | null = null;
        try {
          current = await companionApi.get<{ eventId: string; name: string }>(
            "/api/companion/session",
          );
        } catch {
          current = null; // 401 or unreachable — nothing to replace
        }
        if (current && current.eventId !== link.eventId) {
          setBusy(false);
          setReplacePrompt({ ...link, oldName: current.name });
          return;
        }
        await exchangePairing(link);
      } finally {
        exchangingRef.current = false;
      }
    },
    [companionApi, exchangePairing],
  );

  function confirmReplace() {
    const pending = replacePrompt;
    setReplacePrompt(null);
    if (pending) void exchangePairing(pending);
  }

  function cancelReplace() {
    const pending = replacePrompt;
    setReplacePrompt(null);
    if (pending) {
      setError({
        message: `Pairing cancelled. This device stays paired with ${pending.oldName}.`,
        action: "back",
      });
    }
  }

  // Auto-exchange when the URL hash carries the pairing payload.
  useEffect(() => {
    if (!pendingPair || !isReadyPair(pendingPair)) return;
    void requestPairing(pendingPair);
  }, [pendingPair, requestPairing]);

  function onQrDecode(result: unknown) {
    const text = asString(result);
    const marker = text.indexOf("/companion/join#v1.");
    if (marker === -1) return;
    const parsed = readPairHash(text.slice(marker + "/companion/join".length));
    if (!parsed) {
      setError({ message: INVALID_LINK, action: "scan" });
      return;
    }
    if (!isReadyPair(parsed)) {
      setError({ message: MISSING_MODE, action: "scan" });
      return;
    }
    void requestPairing(parsed);
  }

  function pairByScanning() {
    // Drop the bad hash so the scanner mounts and a refresh does not retry it.
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
    setUrlHash(null);
    setError(null);
  }

  if (urlHash && busy) {
    return (
      <CenterWait>
        <PhonelinkIcon sx={{ fontSize: 72 }} />
        <Stack
          spacing={1}
          sx={{ alignItems: "center" }}
          role="status"
          aria-live="polite"
        >
          <LinearProgress
            sx={{ width: 180 }}
            color="inherit"
            aria-label="Pairing"
          />
          <Typography
            variant="body1"
            color="textSecondary"
            noWrap
            sx={{ maxWidth: 360 }}
          >
            Pairing in progress…
          </Typography>
        </Stack>
      </CenterWait>
    );
  }

  return (
    <Box sx={{ minHeight: "100dvh" }}>
      <AppBar position="static" color="inherit" elevation={0}>
        <Toolbar>
          <IconButton
            edge="start"
            aria-label="back to companion device"
            onClick={() => navigate({ to: "/companion" })}
          >
            <ArrowBackIcon />
          </IconButton>
          <Typography variant="h6" sx={{ ml: 2 }}>
            Pair device
          </Typography>
        </Toolbar>
      </AppBar>

      <Container maxWidth="sm" sx={{ py: 3 }}>
        {urlHash ? (
          error && (
            <Stack
              spacing={2}
              sx={{
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                minHeight: "60dvh",
                py: 4,
              }}
            >
              <PhonelinkIcon sx={{ fontSize: 72, color: "action" }} />
              <Typography
                variant="body1"
                color="textSecondary"
                sx={{ maxWidth: 280 }}
              >
                {error.message}
              </Typography>
              <Button
                fullWidth
                size="large"
                variant="contained"
                onClick={
                  error.action === "scan"
                    ? pairByScanning
                    : () => navigate({ to: "/companion" })
                }
                sx={{ maxWidth: 280, mt: 1 }}
              >
                {error.action === "scan" ? "Pair by scanning" : "Back"}
              </Button>
            </Stack>
          )
        ) : (
          <Stack spacing={2}>
            <Card variant="outlined" sx={{ overflow: "hidden" }}>
              <Box sx={{ aspectRatio: "1 / 1", bgcolor: "#000" }}>
                <QrScanner
                  key={scannerKey}
                  onScan={onQrDecode}
                  onError={(error) => {
                    if (isCameraStartError(error, scannerMountedAt.current)) {
                      setCameraError(true);
                    }
                  }}
                  sound={false}
                  components={{
                    finder: false,
                    torch: false,
                    onOff: false,
                    zoom: false,
                  }}
                  styles={{
                    container: {
                      width: "100%",
                      height: "100%",
                      aspectRatio: "auto",
                    },
                    video: {
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    },
                  }}
                />
              </Box>
            </Card>
            {cameraError && (
              <Alert
                severity="error"
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => {
                      setCameraError(false);
                      setScannerKey((n) => n + 1);
                    }}
                  >
                    Retry
                  </Button>
                }
              >
                {CAMERA_UNAVAILABLE}
              </Alert>
            )}
            <Typography
              variant="body1"
              color="textSecondary"
              sx={{ textAlign: "center" }}
            >
              Scan the QR code shown in Link companion.
            </Typography>
            {error && (
              <Alert severity="error" onClose={() => setError(null)}>
                {error.message}
              </Alert>
            )}
          </Stack>
        )}
      </Container>

      <Dialog
        open={replacePrompt !== null}
        onClose={cancelReplace}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Replace existing pairing?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This browser is already paired with {replacePrompt?.oldName}.
            Pairing a new event means the current device will no longer work for
            that event.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={cancelReplace}>Cancel</Button>
          <Button onClick={confirmReplace}>Replace</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
