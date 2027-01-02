import { lazy, Suspense, useEffect, useState } from "react";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Skeleton,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CameraswitchIcon from "@mui/icons-material/Cameraswitch";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import VideoLabelIcon from "@mui/icons-material/VideoLabel";
import DeviceUnknownIcon from "@mui/icons-material/DeviceUnknown";
import LaunchIcon from "@mui/icons-material/Launch";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import CheckIcon from "@mui/icons-material/Check";
import { useNavigate } from "@tanstack/react-router";
import { useSnackbar } from "notistack";
import { useAuth } from "@/providers/useAuth";
import { useCompanionApi } from "@/api";
import EmptyState from "@/components/EmptyState";
import InstallPrompt from "@/components/InstallPrompt";
import { useThemeColor } from "@/hooks/useThemeColor";
import { themeColor } from "@/themeColor";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import {
  clearPairing,
  companionModeTo,
  readPairing,
  type StoredPairing,
} from "./pairing";

const CameraSettingsDialog = lazy(() => import("./CameraSettingsDialog"));

interface CompanionSession {
  eventId: string;
  name: string;
}

function modeLabel(mode: StoredPairing["mode"]): string {
  if (mode === "kiosk") return "Kiosk";
  return "Scanner";
}

export default function CompanionDevices() {
  useThemeColor(themeColor.admin);
  useDocumentTitle("Companion Device");
  const { isAuthenticated, logout } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const companionApi = useCompanionApi();
  const [cameraDialogOpen, setCameraDialogOpen] = useState(false);
  const [alertOpen, setAlertOpen] = useState(true);
  const [confirmUnpair, setConfirmUnpair] = useState(false);
  const [copied, setCopied] = useState(false);
  // Paired = live companion session AND local pairing for the same event.
  const [session, setSession] = useState<CompanionSession | null>(null);
  const [pairing, setPairing] = useState<StoredPairing | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void (async () => {
      const stored = readPairing();
      let sess: CompanionSession | null;
      try {
        sess = await companionApi.get<CompanionSession>(
          "/api/companion/session",
        );
      } catch {
        sess = null; // 401 or unreachable — no live pairing
      }
      if (sess && stored && stored.eventId === sess.eventId) {
        setSession(sess);
        setPairing(stored);
      } else {
        // Any mismatch (session without storage, storage without session,
        // or two different events) means unpaired; drop the stale storage and
        // the live cookie, so no credential is left the UI cannot manage.
        try {
          await companionApi.del("/api/companion/session");
        } catch {
          // Already gone — nothing to clear.
        }
        clearPairing();
        setSession(null);
        setPairing(null);
      }
      setLoaded(true);
    })();
  }, [companionApi]);

  const handleLogout = async () => {
    const signedOut = await logout();
    if (!signedOut) {
      enqueueSnackbar("Cannot sign out. Please try again.", {
        variant: "error",
      });
    }
  };

  const handleUnpair = async () => {
    setConfirmUnpair(false);
    try {
      await companionApi.del("/api/companion/session");
    } catch {
      // Idempotent — any outcome (401, network) leaves this browser unpaired.
    }
    clearPairing();
    setSession(null);
    setPairing(null);
  };

  const openDevice = () => {
    if (!pairing) return;
    navigate(companionModeTo(pairing.mode, pairing.eventId));
  };

  const goJoin = () => {
    navigate({ to: "/companion/join" });
  };

  const copyLink = async () => {
    if (!pairing) return;
    const url = `${window.location.origin}/companion/events/${pairing.eventId}/${pairing.mode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable (insecure context); ignore
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        pb: "env(safe-area-inset-bottom, 0px)",
        bgcolor: "background.default",
      }}
    >
      <AppBar position="static" color="primary" elevation={1}>
        <Toolbar>
          <IconButton
            edge="start"
            color="inherit"
            aria-label="back to home"
            onClick={() => navigate({ to: "/" })}
            sx={{ mr: 2 }}
          >
            <ArrowBackIcon />
          </IconButton>
          <Typography variant="h6" noWrap sx={{ flexGrow: 1, minWidth: 0 }}>
            Companion device
          </Typography>
          <InstallPrompt variant="text" color="inherit" />
          <Tooltip title="Switch camera">
            <IconButton
              color="inherit"
              aria-label="Switch camera"
              onClick={() => setCameraDialogOpen(true)}
            >
              <CameraswitchIcon />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      {isAuthenticated && alertOpen && (
        <Alert
          severity="warning"
          onClose={() => setAlertOpen(false)}
          sx={{ borderRadius: 0 }}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => void handleLogout()}
            >
              Log out
            </Button>
          }
        >
          An administrator is still signed in on this browser. On a guest-facing
          device, log out so no one else can reach the admin pages.
        </Alert>
      )}

      <Container maxWidth="sm" sx={{ py: 3 }}>
        {!loaded && (
          <Card variant="outlined" aria-busy="true">
            <CardContent sx={{ p: 2 }}>
              <Stack
                spacing={2}
                sx={{ alignItems: "center", textAlign: "center" }}
              >
                <Skeleton variant="circular" width={56} height={56} />
                <Stack spacing={0.5} sx={{ alignItems: "center" }}>
                  <Skeleton variant="text" width={140} sx={{ fontSize: 24 }} />
                  <Skeleton variant="rounded" width={60} height={24} />
                </Stack>
                <Stack spacing={1.5} sx={{ width: "100%", pt: 1 }}>
                  <Skeleton variant="rounded" height={48} />
                  <Skeleton variant="rounded" height={48} />
                  <Skeleton variant="rounded" height={48} />
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        )}

        {pairing && session && (
          <Card variant="outlined">
            <CardContent sx={{ p: 2 }}>
              <Stack
                spacing={2}
                sx={{ alignItems: "center", textAlign: "center" }}
              >
                <Avatar sx={{ bgcolor: "primary.main", width: 56, height: 56 }}>
                  {pairing.mode === "scanner" ? (
                    <PhoneAndroidIcon />
                  ) : (
                    <VideoLabelIcon />
                  )}
                </Avatar>
                <Stack
                  spacing={0.5}
                  sx={{ alignItems: "center", textAlign: "center" }}
                >
                  <Typography variant="h5" sx={{ fontWeight: 600 }}>
                    {session.name}
                  </Typography>
                  <Chip
                    size="small"
                    variant="outlined"
                    label={modeLabel(pairing.mode)}
                  />
                </Stack>
                <Stack spacing={1.5} sx={{ width: "100%", pt: 1 }}>
                  <Button
                    fullWidth
                    size="large"
                    variant="contained"
                    startIcon={<LaunchIcon />}
                    onClick={openDevice}
                  >
                    Open
                  </Button>
                  <Button
                    fullWidth
                    size="large"
                    variant="outlined"
                    startIcon={copied ? <CheckIcon /> : <ContentCopyIcon />}
                    onClick={() => void copyLink()}
                  >
                    Copy link
                  </Button>
                  <Button
                    fullWidth
                    size="large"
                    variant="outlined"
                    startIcon={<LinkOffIcon />}
                    color="error"
                    onClick={() => setConfirmUnpair(true)}
                  >
                    Unpair
                  </Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        )}

        {loaded && !pairing && (
          <EmptyState
            icon={<DeviceUnknownIcon />}
            actions={
              <Button variant="contained" onClick={goJoin}>
                Pair this device
              </Button>
            }
          >
            This device is not paired with any event.
          </EmptyState>
        )}
      </Container>

      <Dialog
        open={confirmUnpair}
        onClose={() => setConfirmUnpair(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Unpair this device?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            The kiosk/scanner session on this browser stops working until you
            pair again. Camera settings are kept.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmUnpair(false)}>Cancel</Button>
          <Button color="error" onClick={() => void handleUnpair()}>
            Unpair
          </Button>
        </DialogActions>
      </Dialog>

      <Suspense fallback={null}>
        <CameraSettingsDialog
          open={cameraDialogOpen}
          onClose={() => setCameraDialogOpen(false)}
        />
      </Suspense>
    </Box>
  );
}
