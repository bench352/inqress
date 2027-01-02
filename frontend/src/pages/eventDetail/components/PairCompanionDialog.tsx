import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Box,
  Button,
  Card,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Skeleton,
  Stack,
  ToggleButton,
  useMediaQuery,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import PublicIcon from "@mui/icons-material/Public";
import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import VideoLabelIcon from "@mui/icons-material/VideoLabel";
import { QRCodeSVG } from "qrcode.react";
import AppDialog from "@/components/AppDialog";
import { useFullScreenDialog } from "@/hooks/useFullScreenDialog";
import { pairLink, type CompanionMode } from "../../companion/pairing";

interface Props {
  open: boolean;
  eventId: string;
  companionToken: string | null;
  onRotate: () => void;
  onClose: () => void;
}

const HINTS: {
  icon: typeof QrCodeScannerIcon;
  title: string;
  body: ReactNode;
}[] = [
  {
    icon: QrCodeScannerIcon,
    title: "Scan the QR code directly",
    body: "Your device will be automatically paired with the right mode.",
  },
  {
    icon: PublicIcon,
    title: "From the InQRess app",
    body: (
      <>
        <strong>&ldquo;Use as Companion device&rdquo;</strong> &gt;{" "}
        <strong>&ldquo;Pair this device&rdquo;</strong> &gt; Scan the QR code on
        the screen.
      </>
    ),
  },
];

export default function PairCompanionDialog({
  open,
  eventId,
  companionToken,
  onRotate,
  onClose,
}: Props) {
  const [mode, setMode] = useState<CompanionMode>("scanner");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [confirmUnpair, setConfirmUnpair] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const fullScreen = useFullScreenDialog();
  // Phones in landscape are wider than the full-screen breakpoint but short
  // enough that the pinned layout is still needed.
  const shortViewport = useMediaQuery("(max-height: 500px)");
  const compact = fullScreen || shortViewport;
  const [prevOpen, setPrevOpen] = useState(open);

  // Closed from anywhere (including browser Back) resets the dialog so the
  // next open starts on Scanner.
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (!open) {
      setMode("scanner");
      setCopyState("idle");
      setConfirmUnpair(false);
    }
  }

  useEffect(() => {
    if (open) return;
    if (copyTimer.current !== null) {
      window.clearTimeout(copyTimer.current);
      copyTimer.current = null;
    }
  }, [open]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const handleClose = () => {
    onClose();
  };

  const copyProvisionLink = async (token: string) => {
    const url = pairLink(window.location.origin, eventId, token, mode, true);
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopyState("idle"), 1500);
    } catch {
      if (copyTimer.current !== null) {
        window.clearTimeout(copyTimer.current);
        copyTimer.current = null;
      }
      setCopyState("failed");
    }
  };

  return (
    <>
      <AppDialog
        open={open}
        onClose={handleClose}
        maxWidth="xs"
        title="Link companion"
        contentSx={
          compact
            ? {
                p: 0,
                borderTop: 0,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              }
            : { p: 0, borderTop: 0 }
        }
        banner={
          <Box
            sx={{
              borderTop: 1,
              borderBottom: 1,
              borderColor: "divider",
            }}
          >
            <ToggleButtonGroup
              exclusive
              fullWidth
              value={mode}
              onChange={(_, next: CompanionMode | null) => {
                if (next) setMode(next);
              }}
              aria-label="Mode"
              sx={{
                borderRadius: 0,
                "& .MuiToggleButton-root": {
                  flex: 1,
                  gap: 1,
                  border: 0,
                  borderRadius: 0,
                },
                "& .MuiToggleButton-root + .MuiToggleButton-root": {
                  borderLeft: 1,
                  borderLeftColor: "divider",
                  ml: 0,
                },
              }}
            >
              <ToggleButton value="scanner" color="primary">
                <PhoneAndroidIcon fontSize="small" />
                Scanner
              </ToggleButton>
              <ToggleButton value="kiosk" color="primary">
                <VideoLabelIcon fontSize="small" />
                Kiosk
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
        }
      >
        <Stack
          spacing={1.5}
          sx={{
            px: 3,
            py: 2,
            ...(compact ? { flex: 1, minHeight: 0 } : {}),
          }}
        >
          <Stack
            spacing={1.5}
            sx={
              compact ? { flex: 1, minHeight: 0, overflowY: "auto" } : undefined
            }
          >
            <Typography>To pair a new device to this event:</Typography>
            {HINTS.map(({ icon: Icon, title, body }) => (
              <Card
                key={title}
                variant="outlined"
                sx={{ p: 1.5, flexShrink: 0 }}
              >
                <Stack
                  direction="row"
                  spacing={1.5}
                  sx={{ alignItems: "flex-start" }}
                >
                  <Icon color="action" sx={{ fontSize: 28, mt: 0.25 }} />
                  <Stack spacing={0.5}>
                    <Typography variant="subtitle1">{title}</Typography>
                    <Typography variant="body2" color="textSecondary">
                      {body}
                    </Typography>
                  </Stack>
                </Stack>
              </Card>
            ))}
            <Box
              sx={
                compact
                  ? {
                      flex: "1 1 0",
                      // Keep a small square when the hints force scrolling.
                      minHeight: 120,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      containerType: "size",
                    }
                  : undefined
              }
            >
              {companionToken ? (
                <QRCodeSVG
                  value={pairLink(
                    window.location.origin,
                    eventId,
                    companionToken,
                    mode,
                  )}
                  size={220}
                  style={
                    compact
                      ? {
                          width: "min(100cqw, 100cqh)",
                          height: "min(100cqw, 100cqh)",
                          display: "block",
                        }
                      : {
                          width: "100%",
                          height: "auto",
                          display: "block",
                          marginInline: "auto",
                          // Shrink against the viewport so the dialog fits without
                          // scrolling whenever there is room; 580px covers title,
                          // toggle, hints, buttons and dialog margins.
                          maxWidth:
                            "min(100%, max(220px, calc(100dvh - 580px)))",
                        }
                  }
                />
              ) : (
                <Skeleton
                  variant="rectangular"
                  sx={
                    compact
                      ? {
                          width: "min(100cqw, 100cqh)",
                          height: "min(100cqw, 100cqh)",
                        }
                      : {
                          width: "100%",
                          height: "auto",
                          aspectRatio: "1 / 1",
                          mx: "auto",
                          maxWidth:
                            "min(100%, max(220px, calc(100dvh - 580px)))",
                        }
                  }
                />
              )}
            </Box>
          </Stack>
          <Button
            fullWidth
            size="large"
            variant="outlined"
            disabled={!companionToken}
            startIcon={
              copyState === "copied" ? (
                <CheckIcon />
              ) : copyState === "failed" ? undefined : (
                <ContentCopyIcon />
              )
            }
            onClick={
              companionToken
                ? () => void copyProvisionLink(companionToken)
                : undefined
            }
          >
            {copyState === "failed"
              ? "Couldn't copy"
              : copyState === "copied"
                ? "Copied"
                : "Copy provision link"}
          </Button>
          <Button
            fullWidth
            size="large"
            variant="outlined"
            color="error"
            onClick={() => setConfirmUnpair(true)}
          >
            Unpair existing devices
          </Button>
        </Stack>
      </AppDialog>

      <Dialog
        open={confirmUnpair}
        onClose={() => setConfirmUnpair(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Unpair existing devices?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Existing paired devices and existing Provision Links will stop
            working. Pair the devices again to use them for this event.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmUnpair(false)}>Cancel</Button>
          <Button
            color="error"
            onClick={() => {
              setConfirmUnpair(false);
              onRotate();
            }}
          >
            Unpair
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
