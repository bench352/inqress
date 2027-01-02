import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Skeleton,
  Stack,
  TextField,
  ThemeProvider,
  Typography,
} from "@mui/material";
import ChatOutlinedIcon from "@mui/icons-material/ChatOutlined";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import DeleteIcon from "@mui/icons-material/Delete";
import PaletteOutlinedIcon from "@mui/icons-material/PaletteOutlined";
import SaveIcon from "@mui/icons-material/Save";
import { MuiColorInput } from "mui-color-input";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage, queryErrorState, retryQueries, useApi } from "@/api";
import {
  deleteBoothImage,
  getBoothImage,
  getKioskAccentColor,
  getKioskMessage,
  setKioskAccentColor,
  setKioskMessage,
  uploadBoothImage,
} from "@/api/companion";
import {
  getEvent,
  getEventSessions,
  queryKeys,
  type EventSessionList,
} from "@/api/events";
import { useRedirectIfEventMissing } from "@/hooks/useRedirectIfEventMissing";
import { useSnackbar } from "notistack";
import { useDebounce } from "@/hooks/useDebounce";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import type { EventItem } from "@/domain/events";
import ErrorState from "@/components/ErrorState";
import FileUploadField from "@/components/FileUploadField";
import PageHeader from "@/components/PageHeader";
import SectionHeading from "@/components/SectionHeading";
import CoverScreen, {
  DEFAULT_KIOSK_MESSAGE,
} from "../companion/kiosk/CoverScreen";
import PhoneCheckinPanel from "../companion/kiosk/PhoneCheckinPanel";
import ScaledKioskPreview from "../companion/kiosk/ScaledKioskPreview";
import {
  accentReadable,
  KIOSK_MARKS_SURFACE,
  useKioskTheme,
} from "../companion/kiosk/kioskStyles";

function KioskCoverPreview({
  eventName,
  sessionName,
  message,
  accentColor,
  coverUrl,
}: {
  eventName?: string;
  sessionName?: string;
  message: string;
  accentColor: string;
  coverUrl: string | null;
}) {
  const kioskTheme = useKioskTheme();

  return (
    <ScaledKioskPreview label="Preview of the kiosk screen">
      <ThemeProvider theme={kioskTheme}>
        <CoverScreen
          eventName={eventName}
          sessionName={sessionName}
          message={message}
          accentColor={accentColor}
          coverUrl={coverUrl}
          onPhone={() => {}}
          onEmail={() => {}}
        />
      </ThemeProvider>
    </ScaledKioskPreview>
  );
}

/** Static rendering of the phone check-in dialog; never interactive. */
function KioskPhonePreview({ accentColor }: { accentColor: string }) {
  const kioskTheme = useKioskTheme();

  return (
    <ScaledKioskPreview label="Preview of the phone check-in screen">
      <ThemeProvider theme={kioskTheme}>
        <PhoneCheckinPanel
          accentColor={accentColor}
          countryCodes={["+1"]}
          selectedCountryCode="+1"
          phoneNo=""
        />
      </ThemeProvider>
    </ScaledKioskPreview>
  );
}

function errorDetail(error: unknown): string {
  return getErrorMessage(error).replace(/\.$/, "") + ".";
}

function CustomizeKioskSkeleton({ onBack }: { onBack: () => void }) {
  return (
    <Stack
      spacing={2}
      sx={{ maxWidth: 960 }}
      role="status"
      aria-label="Loading kiosk settings"
      aria-busy="true"
    >
      <PageHeader title="Kiosk customization" subtitleLoading onBack={onBack} />
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          gap: 2,
        }}
      >
        <Skeleton
          variant="rounded"
          sx={{
            flex: 1,
            minWidth: 0,
            height: "auto",
            aspectRatio: "16 / 9",
            borderRadius: 1,
            border: 1,
            borderColor: "divider",
          }}
        />
        <Skeleton
          variant="rounded"
          sx={{
            flex: 1,
            minWidth: 0,
            height: "auto",
            aspectRatio: "16 / 9",
            borderRadius: 1,
            border: 1,
            borderColor: "divider",
          }}
        />
      </Box>
      <Skeleton
        variant="text"
        sx={{ fontSize: "0.875rem", mx: "auto", width: { xs: "80%", sm: 420 } }}
      />
      <Stack spacing={2}>
        <SectionHeading icon={<CloudUploadIcon />}>Cover image</SectionHeading>
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
          <Skeleton
            variant="rounded"
            sx={{
              width: { xs: 112, sm: 160 },
              height: "auto",
              aspectRatio: "16 / 9",
              flexShrink: 0,
              borderRadius: 1,
              border: 1,
              borderColor: "divider",
            }}
          />
          <Stack spacing={0.5} sx={{ flexGrow: 1, minWidth: 0 }}>
            <Skeleton variant="rounded" width={140} height={36} />
            <Skeleton variant="text" sx={{ fontSize: "0.75rem", width: 200 }} />
          </Stack>
        </Stack>
      </Stack>
      <Stack spacing={2}>
        <SectionHeading icon={<PaletteOutlinedIcon />}>
          Accent color
        </SectionHeading>
        <Skeleton
          variant="text"
          sx={{ fontSize: "1rem", width: { xs: "90%", sm: 420 } }}
        />
        <Skeleton variant="rounded" height={56} width={200} />
      </Stack>
      <Stack spacing={2}>
        <SectionHeading icon={<ChatOutlinedIcon />}>
          Message for guests
        </SectionHeading>
        <Skeleton
          variant="text"
          sx={{ fontSize: "1rem", width: { xs: "90%", sm: 420 } }}
        />
        <Skeleton variant="rounded" height={80} />
      </Stack>
      <Skeleton variant="rounded" width={110} height={44} />
    </Stack>
  );
}

export default function CustomizeKiosk() {
  useDocumentTitle("Customize kiosk");
  const { eventId } = useParams({
    from: "/app-shell/admin/events/$eventId/customizeKiosk",
  });
  const navigate = useNavigate();
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [removePending, setRemovePending] = useState(false);
  const [accentDraft, setAccentDraft] = useState<string | null>(null);
  const [messageDraft, setMessageDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const eventQuery = useQuery<EventItem>({
    queryKey: queryKeys.event(eventId),
    queryFn: () => getEvent(api, eventId),
    enabled: !!eventId,
  });
  useRedirectIfEventMissing(eventQuery.error);

  const accentColorQuery = useQuery({
    queryKey: ["accentColor", eventId],
    queryFn: () => getKioskAccentColor(api, eventId),
    enabled: !!eventId,
  });
  const kioskMessageQuery = useQuery({
    queryKey: ["kioskMessage", eventId],
    queryFn: () => getKioskMessage(api, eventId),
    enabled: !!eventId,
  });
  const sessionsQuery = useQuery<EventSessionList>({
    queryKey: queryKeys.sessions(eventId),
    queryFn: () => getEventSessions(api, eventId),
    enabled: !!eventId,
  });
  const activeSessionName = sessionsQuery.data?.sessions.find(
    (session) => session.id === sessionsQuery.data?.activeSessionId,
  )?.name;

  const currentAccentColor =
    accentDraft ?? accentColorQuery.data?.colorCode ?? "#000000";
  const previewAccent = useDebounce(currentAccentColor, 150);
  const accentTooLight = !accentReadable(previewAccent, KIOSK_MARKS_SURFACE);
  const currentMessage = messageDraft ?? kioskMessageQuery.data?.message ?? "";

  useEffect(() => {
    if (!eventQuery.data?.hasBoothImage) return;

    let cancelled = false;
    let blobUrl: string | null = null;
    getBoothImage(api, eventId)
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
  }, [eventId, eventQuery.data?.hasBoothImage, api]);

  const imageLoading =
    !!eventQuery.data?.hasBoothImage && !imageUrl && !imageFailed;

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
        section: "Cover image",
        run: async () => {
          await uploadBoothImage(api, eventId, selectedFile);
          setImageUrl(URL.createObjectURL(selectedFile));
          clearSelection();
          setRemovePending(false);
          void queryClient.invalidateQueries({
            queryKey: queryKeys.event(eventId),
          });
        },
      });
    } else if (removePending) {
      tasks.push({
        section: "Cover image",
        run: async () => {
          await deleteBoothImage(api, eventId);
          setImageUrl(null);
          clearSelection();
          setRemovePending(false);
          void queryClient.invalidateQueries({
            queryKey: queryKeys.event(eventId),
          });
        },
      });
    }

    tasks.push({
      section: "Accent color",
      run: async () => {
        await setKioskAccentColor(api, eventId, currentAccentColor);
        void queryClient.invalidateQueries({
          queryKey: ["accentColor", eventId],
        });
      },
    });
    tasks.push({
      section: "Message for guests",
      run: async () => {
        const message = currentMessage.trim();
        await setKioskMessage(api, eventId, message);
        setMessageDraft(message);
        void queryClient.invalidateQueries({
          queryKey: ["kioskMessage", eventId],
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
      enqueueSnackbar("Kiosk settings saved.", { variant: "success" });
    }
    setSaving(false);
  };

  const goBack = () =>
    navigate({
      to: "/admin/events/$eventId/settings",
      params: { eventId },
    });

  if (
    eventQuery.isPending ||
    accentColorQuery.isPending ||
    kioskMessageQuery.isPending
  ) {
    return <CustomizeKioskSkeleton onBack={goBack} />;
  }

  const ready = !!(
    eventQuery.data &&
    accentColorQuery.data &&
    kioskMessageQuery.data
  );
  const loadError = queryErrorState([
    eventQuery,
    accentColorQuery,
    kioskMessageQuery,
  ]);
  if (loadError) {
    return (
      <Stack spacing={2} sx={{ maxWidth: 960 }}>
        <PageHeader
          title="Kiosk customization"
          subtitle={eventQuery.data?.name}
          onBack={goBack}
        />
        <ErrorState {...loadError} />
      </Stack>
    );
  }
  if (!ready) {
    return (
      <Stack spacing={2} sx={{ maxWidth: 960 }}>
        <PageHeader
          title="Kiosk customization"
          subtitle={eventQuery.data?.name}
          onBack={goBack}
        />
        <ErrorState
          error={new Error("Could not load kiosk settings.")}
          onRetry={retryQueries([
            eventQuery,
            accentColorQuery,
            kioskMessageQuery,
          ])}
        />
      </Stack>
    );
  }
  const displayUrl = removePending ? null : (previewUrl ?? imageUrl);

  return (
    <Stack spacing={2} sx={{ maxWidth: 960 }}>
      <PageHeader
        title="Kiosk customization"
        subtitle={eventQuery.data?.name}
        onBack={goBack}
      />

      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          gap: 2,
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <KioskCoverPreview
            eventName={eventQuery.data?.name}
            sessionName={activeSessionName}
            message={currentMessage}
            accentColor={previewAccent}
            coverUrl={displayUrl}
          />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <KioskPhonePreview accentColor={previewAccent} />
        </Box>
      </Box>
      <Typography variant="body2" color="textSecondary" align="center">
        Preview only. The actual kiosk UI differs with screen size and aspect
        ratio.
      </Typography>

      <Stack spacing={2}>
        <SectionHeading icon={<CloudUploadIcon />}>Cover image</SectionHeading>
        <FileUploadField
          accept="image/png,image/jpeg,image/gif,image/webp"
          formats="PNG, JPEG, GIF, or WebP"
          prompt="Upload image"
          previewUrl={displayUrl}
          previewAlt="Kiosk cover image"
          onFileSelect={handleFileSelect}
          disabled={saving}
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
        <SectionHeading icon={<PaletteOutlinedIcon />}>
          Accent color
        </SectionHeading>
        <Typography variant="body1" color="textSecondary">
          {accentTooLight
            ? "Used for the buttons only."
            : "Used for the buttons, the event name, and the icons."}
        </Typography>
        <MuiColorInput
          format="hex"
          value={currentAccentColor}
          onChange={setAccentDraft}
          disabled={saving}
        />
        {accentTooLight && (
          <Alert severity="warning">
            The chosen color is too light to be read on the kiosk screen. Event
            name and icons will be shown in black for readability.
          </Alert>
        )}
      </Stack>

      <Stack spacing={2}>
        <SectionHeading icon={<ChatOutlinedIcon />}>
          Message for guests
        </SectionHeading>
        <Typography variant="body1" color="textSecondary">
          Shown on the kiosk cover. Leave blank to use the default message.
        </Typography>
        <TextField
          fullWidth
          multiline
          minRows={2}
          value={currentMessage}
          onChange={(e) => setMessageDraft(e.target.value)}
          placeholder={DEFAULT_KIOSK_MESSAGE}
          disabled={saving}
        />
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
