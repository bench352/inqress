import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Skeleton,
  Stack,
  TextField,
  ThemeProvider,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import LinkOutlinedIcon from "@mui/icons-material/LinkOutlined";
import SaveIcon from "@mui/icons-material/Save";
import ToggleOnOutlinedIcon from "@mui/icons-material/ToggleOnOutlined";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { useSnackbar } from "notistack";
import { getErrorMessage, queryErrorState, retryQueries, useApi } from "@/api";
import { downloadBlob } from "@/utils/download";
import {
  deleteWalkInImage,
  getWalkInImage,
  getWalkInSettings,
  setWalkInEnabled,
  uploadWalkInImage,
} from "@/api/companion";
import { getEvent, queryKeys } from "@/api/events";
import FileUploadField from "@/components/FileUploadField";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import SectionHeading from "@/components/SectionHeading";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useRedirectIfEventMissing } from "@/hooks/useRedirectIfEventMissing";
import type { EventItem } from "@/domain/events";
import ScaledKioskPreview from "../companion/kiosk/ScaledKioskPreview";
import WalkInWait from "../companion/kiosk/WalkInWait";
import { useKioskTheme } from "../companion/kiosk/kioskStyles";

function errorDetail(error: unknown): string {
  return getErrorMessage(error).replace(/\.$/, "") + ".";
}

/** Static rendering of the walk-in wait screen; never interactive. */
function KioskWaitPreview({ imageUrl }: { imageUrl: string | null }) {
  const kioskTheme = useKioskTheme();

  return (
    <ScaledKioskPreview label="Preview of the walk-in waiting screen">
      <ThemeProvider theme={kioskTheme}>
        <WalkInWait
          guest={{ participantId: "preview", title: "Mr.", name: "Chris Wong" }}
          imageUrl={imageUrl}
        />
      </ThemeProvider>
    </ScaledKioskPreview>
  );
}

function WalkInSettingsSkeleton({ onBack }: { onBack: () => void }) {
  return (
    <Stack
      spacing={3}
      sx={{ maxWidth: 720 }}
      role="status"
      aria-label="Loading walk-in settings"
      aria-busy="true"
    >
      <PageHeader title="Walk-in guests" onBack={onBack} />
      <Stack spacing={1}>
        <SectionHeading icon={<ToggleOnOutlinedIcon />}>
          Allow walk-in guests
        </SectionHeading>
        <Typography variant="body2" color="textSecondary">
          Whether walk-in guests are allowed to be admitted while the event is
          live.
        </Typography>
        <FormControlLabel
          control={<Checkbox disabled />}
          label="Allow walk-in guests"
        />
      </Stack>
      <Stack spacing={2}>
        <SectionHeading icon={<ImageOutlinedIcon />}>
          Waiting image
        </SectionHeading>
        <Box sx={{ width: "100%", maxWidth: 480 }}>
          <Skeleton
            variant="rounded"
            sx={{
              width: "100%",
              height: "auto",
              aspectRatio: "16 / 9",
              borderRadius: 1,
            }}
          />
        </Box>
        <Skeleton variant="rounded" height={88} />
      </Stack>
      <Stack spacing={2}>
        <SectionHeading icon={<LinkOutlinedIcon />}>
          Link to walk-in guest form
        </SectionHeading>
        <Skeleton variant="rounded" height={56} />
        <Stack direction="row" spacing={1}>
          <Skeleton variant="rounded" height={44} sx={{ flex: 1 }} />
          <Skeleton variant="rounded" height={44} sx={{ flex: 1 }} />
        </Stack>
      </Stack>
      <Skeleton variant="rounded" width={100} height={44} />
    </Stack>
  );
}

export default function WalkInSettings() {
  useDocumentTitle("Walk-in settings");
  const { eventId } = useParams({
    from: "/app-shell/admin/events/$eventId/walkIn",
  });
  const navigate = useNavigate();
  const theme = useTheme();
  const linkRow = useMediaQuery(theme.breakpoints.up(640));
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [removePending, setRemovePending] = useState(false);
  const [enabledDraft, setEnabledDraft] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  const eventQuery = useQuery<EventItem>({
    queryKey: queryKeys.event(eventId),
    queryFn: () => getEvent(api, eventId),
    enabled: !!eventId,
  });
  const settingsQuery = useQuery({
    queryKey: ["walkInSettings", eventId],
    queryFn: () => getWalkInSettings(api, eventId),
    enabled: !!eventId,
  });
  useRedirectIfEventMissing(settingsQuery.error ?? eventQuery.error);

  const settings = settingsQuery.data;
  const enabled = enabledDraft ?? settings?.enabled ?? false;
  const doorLink = settings
    ? new URL(settings.link, window.location.origin).toString()
    : "";

  useEffect(() => {
    if (!settings?.hasWaitingImage) return;

    let cancelled = false;
    let blobUrl: string | null = null;
    getWalkInImage(api, eventId)
      .then((blob) => {
        if (cancelled) return;
        blobUrl = URL.createObjectURL(blob);
        setImageFailed(false);
        setImageUrl(blobUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setImageFailed(true);
          setImageUrl(null);
        }
      });

    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [eventId, settings?.hasWaitingImage, api]);

  const imageLoading = !!settings?.hasWaitingImage && !imageUrl && !imageFailed;

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const clearSelection = () => {
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setRemovePending(false);
    setSaveError(null);
  };

  const handleRemoveClick = () => {
    setSaveError(null);
    clearSelection();
    setRemovePending(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);

    const tasks: { section: string; run: () => Promise<void> }[] = [];

    if (selectedFile) {
      tasks.push({
        section: "Waiting image",
        run: async () => {
          await uploadWalkInImage(api, eventId, selectedFile);
          setImageUrl(URL.createObjectURL(selectedFile));
          clearSelection();
          setRemovePending(false);
          void queryClient.invalidateQueries({
            queryKey: ["walkInSettings", eventId],
          });
        },
      });
    } else if (removePending) {
      tasks.push({
        section: "Waiting image",
        run: async () => {
          await deleteWalkInImage(api, eventId);
          setImageUrl(null);
          clearSelection();
          setRemovePending(false);
          void queryClient.invalidateQueries({
            queryKey: ["walkInSettings", eventId],
          });
        },
      });
    }

    tasks.push({
      section: "Allow walk-in guests",
      run: async () => {
        await setWalkInEnabled(api, eventId, enabled);
        void queryClient.invalidateQueries({
          queryKey: ["walkInSettings", eventId],
        });
      },
    });

    const results = await Promise.allSettled(tasks.map((task) => task.run()));
    const failures: string[] = [];
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        failures.push(`${tasks[index].section}: ${errorDetail(result.reason)}`);
      }
    });

    if (failures.length > 0) {
      const savedSome = results.some((result) => result.status === "fulfilled");
      setSaveError(
        `Some settings were not saved. ${failures.join(" ")} ${
          savedSome ? "The other settings were saved." : "Nothing was saved."
        }`,
      );
    } else {
      enqueueSnackbar("Walk-in settings saved.", { variant: "success" });
    }
    setSaving(false);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(doorLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      enqueueSnackbar(
        "Could not copy the link. Copy it from the box instead.",
        {
          variant: "error",
        },
      );
    }
  };

  const handleDownloadQr = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) {
        enqueueSnackbar("Could not download the QR code.", {
          variant: "error",
        });
        return;
      }
      downloadBlob(blob, "walk-in-form-qr.png");
    }, "image/png");
  };

  const goBack = () =>
    navigate({
      to: "/admin/events/$eventId/settings",
      params: { eventId },
    });

  if (eventQuery.isPending || settingsQuery.isPending) {
    return <WalkInSettingsSkeleton onBack={goBack} />;
  }

  const ready = !!eventQuery.data && !!settings;
  const loadError = queryErrorState([eventQuery, settingsQuery]);
  if (loadError) {
    return (
      <Stack spacing={3} sx={{ maxWidth: 720 }}>
        <PageHeader
          title="Walk-in guests"
          subtitle={eventQuery.data?.name}
          onBack={goBack}
        />
        <ErrorState {...loadError} />
      </Stack>
    );
  }
  if (!ready) {
    return (
      <Stack spacing={3} sx={{ maxWidth: 720 }}>
        <PageHeader
          title="Walk-in guests"
          subtitle={eventQuery.data?.name}
          onBack={goBack}
        />
        <ErrorState
          error={new Error("Could not load walk-in settings.")}
          onRetry={retryQueries([eventQuery, settingsQuery])}
        />
      </Stack>
    );
  }
  const displayUrl = removePending ? null : (previewUrl ?? imageUrl);

  return (
    <Stack spacing={3} sx={{ maxWidth: 720 }}>
      <PageHeader
        title="Walk-in guests"
        subtitle={eventQuery.data?.name}
        onBack={goBack}
      />

      <Stack spacing={1}>
        <SectionHeading icon={<ToggleOnOutlinedIcon />}>
          Allow walk-in guests
        </SectionHeading>
        <Typography variant="body2" color="textSecondary">
          Whether walk-in guests are allowed to be admitted while the event is
          live.
        </Typography>
        <FormControlLabel
          control={
            <Checkbox
              checked={enabled}
              onChange={(event) => setEnabledDraft(event.target.checked)}
              disabled={!ready || saving}
            />
          }
          label="Allow walk-in guests"
        />
      </Stack>

      <Stack spacing={2}>
        <SectionHeading icon={<ImageOutlinedIcon />}>
          Waiting image
        </SectionHeading>
        <Box sx={{ width: "100%", maxWidth: 480 }}>
          <KioskWaitPreview imageUrl={displayUrl} />
        </Box>
        <FileUploadField
          accept="image/png,image/jpeg,image/gif,image/webp"
          formats="PNG, JPEG, GIF, or WebP"
          prompt="Upload image"
          onFileSelect={handleFileSelect}
          disabled={!ready || saving}
          previewLoading={imageLoading}
        />
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
          {(previewUrl || imageUrl) && !removePending && (
            <Button
              color="error"
              startIcon={<DeleteIcon />}
              disabled={saving}
              onClick={handleRemoveClick}
            >
              Remove image
            </Button>
          )}
        </Stack>
      </Stack>

      <Stack spacing={2}>
        <SectionHeading icon={<LinkOutlinedIcon />}>
          Link to walk-in guest form
        </SectionHeading>
        <Box
          sx={{
            display: "grid",
            // The QR column is always present so the link field does not shift
            // when the door link arrives.
            gridTemplateColumns: linkRow
              ? "auto minmax(0, 1fr)"
              : "88px minmax(0, 1fr)",
            gap: 2,
            alignItems: linkRow ? "stretch" : "start",
          }}
        >
          <Box sx={{ display: "grid", minWidth: 0, minHeight: 0 }}>
            <Box
              sx={{
                position: "relative",
                height: linkRow ? "100%" : 88,
                aspectRatio: "1",
                width: linkRow ? "auto" : 88,
                maxHeight: "100%",
                minWidth: 0,
                minHeight: 0,
                boxSizing: "border-box",
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
                bgcolor: "common.white",
              }}
            >
              {doorLink ? (
                <QRCodeSVG
                  value={doorLink}
                  title="QR code for the walk-in form"
                  style={{
                    position: "absolute",
                    inset: 8,
                    width: "calc(100% - 16px)",
                    height: "calc(100% - 16px)",
                  }}
                />
              ) : (
                <Skeleton
                  variant="rounded"
                  sx={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    borderRadius: 0,
                  }}
                />
              )}
            </Box>
          </Box>
          <Stack spacing={1} sx={{ minWidth: 0 }}>
            <TextField
              fullWidth
              value={doorLink}
              disabled={!ready}
              slotProps={{
                input: {
                  readOnly: true,
                  sx: { fontFamily: "monospace", fontSize: 13 },
                },
              }}
            />
            <Stack
              direction={linkRow ? "row" : "column"}
              spacing={1}
              sx={{
                width: "100%",
                "& > .MuiButton-root": {
                  flex: linkRow ? "1 1 0" : undefined,
                  minWidth: 0,
                },
              }}
            >
              <Button
                size="large"
                variant="outlined"
                startIcon={<FileDownloadOutlinedIcon />}
                onClick={handleDownloadQr}
                disabled={!ready || !doorLink}
              >
                Download QR code
              </Button>
              <Button
                size="large"
                variant="outlined"
                startIcon={copied ? <CheckIcon /> : <ContentCopyIcon />}
                onClick={handleCopy}
                disabled={!ready || !doorLink}
              >
                {copied ? "Copied" : "Copy link"}
              </Button>
            </Stack>
          </Stack>
        </Box>
        {doorLink && (
          <QRCodeCanvas
            ref={qrCanvasRef}
            value={doorLink}
            size={512}
            marginSize={4}
            style={{ display: "none" }}
          />
        )}
      </Stack>

      {saveError && <Alert severity="error">{saveError}</Alert>}

      <Box>
        <Button
          variant="contained"
          size="large"
          startIcon={<SaveIcon />}
          onClick={handleSave}
          loading={saving}
          disabled={!ready}
        >
          Save
        </Button>
      </Box>
    </Stack>
  );
}
