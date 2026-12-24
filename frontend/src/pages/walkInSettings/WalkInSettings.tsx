import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import LinkOutlinedIcon from "@mui/icons-material/LinkOutlined";
import SaveIcon from "@mui/icons-material/Save";
import ToggleOnOutlinedIcon from "@mui/icons-material/ToggleOnOutlined";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { useSnackbar } from "notistack";
import { ApiError, useApi } from "@/api.ts";
import FileUploadField from "@/components/FileUploadField";
import PageHeader from "@/components/PageHeader";
import SectionHeading from "@/components/SectionHeading";
import { useRedirectIfEventMissing } from "@/hooks/useRedirectIfEventMissing";
import type { EventItem } from "../eventsList/useEvents";

interface WalkInSettingsData {
  enabled: boolean;
  link: string;
  hasWaitingImage: boolean;
}

function errorDetail(error: unknown): string {
  const detail =
    error instanceof ApiError
      ? String(error.detail)
      : "Could not reach the server";
  return detail.replace(/\.$/, "") + ".";
}

export default function WalkInSettings() {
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
  const [removePending, setRemovePending] = useState(false);
  const [enabledDraft, setEnabledDraft] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  const eventQuery = useQuery<EventItem>({
    queryKey: ["event", eventId],
    queryFn: () => api.get(`/api/events/${eventId}`),
    enabled: !!eventId,
  });
  const settingsQuery = useQuery<WalkInSettingsData>({
    queryKey: ["walkInSettings", eventId],
    queryFn: () => api.get(`/api/events/${eventId}/walkIn`),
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
    api
      .getBlob(`/api/events/${eventId}/walkIn/image`)
      .then((blob) => {
        if (cancelled) return;
        blobUrl = URL.createObjectURL(blob);
        setImageUrl(blobUrl);
      })
      .catch(() => {
        if (!cancelled) setImageUrl(null);
      });

    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [eventId, settings?.hasWaitingImage, api]);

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
          const formData = new FormData();
          formData.append("file", selectedFile);
          await api.postFormData(
            `/api/events/${eventId}/walkIn/image`,
            formData,
          );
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
          await api.del(`/api/events/${eventId}/walkIn/image`);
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
        await api.put(`/api/events/${eventId}/walkIn`, { enabled });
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
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "walk-in-form-qr.png";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }, "image/png");
  };

  if (eventQuery.isLoading || settingsQuery.isLoading) {
    return <LinearProgress />;
  }

  const ready = !!eventQuery.data && !!settings;
  const displayUrl = removePending ? null : (previewUrl ?? imageUrl);

  return (
    <Stack spacing={3} sx={{ maxWidth: 720 }}>
      <PageHeader
        title="Walk-in guests"
        subtitle={eventQuery.data?.name}
        onBack={() =>
          navigate({
            to: "/admin/events/$eventId/settings",
            params: { eventId },
          })
        }
      />

      {!ready && (
        <Alert severity="error">
          Could not load the walk-in settings. Refresh to try again.
        </Alert>
      )}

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
        <Box
          sx={{
            width: "100%",
            maxWidth: 480,
            aspectRatio: "16 / 9",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
          }}
        >
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: "action.hover",
            }}
          >
            {displayUrl ? (
              <Box
                component="img"
                src={displayUrl}
                alt="Waiting image preview"
                sx={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                }}
              />
            ) : (
              <HourglassEmptyIcon
                color="action"
                sx={{ fontSize: 96 }}
                titleAccess="No waiting image"
              />
            )}
          </Box>
          <Box
            sx={{
              p: 1,
              textAlign: "center",
              bgcolor: "background.paper",
              borderTop: 1,
              borderColor: "divider",
            }}
          >
            <Typography variant="caption">
              Hi Mr. Chris Wong, please wait while we confirm your registration.
            </Typography>
          </Box>
        </Box>
        <FileUploadField
          accept="image/png,image/jpeg,image/gif,image/webp"
          formats="PNG, JPEG, GIF, or WebP"
          prompt="Upload image"
          onFileSelect={handleFileSelect}
          disabled={!ready || saving}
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
            gridTemplateColumns: doorLink
              ? linkRow
                ? "auto minmax(0, 1fr)"
                : "88px minmax(0, 1fr)"
              : "minmax(0, 1fr)",
            gap: 2,
            alignItems: linkRow ? "stretch" : "start",
          }}
        >
          {doorLink && (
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
              </Box>
            </Box>
          )}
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
