import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  IconButton,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import OutgoingMailIcon from "@mui/icons-material/OutgoingMail";
import ScheduleSendIcon from "@mui/icons-material/ScheduleSend";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useSnackbar } from "notistack";
import { getErrorMessage, queryErrorState, retryQueries, useApi } from "@/api";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import SectionHeading from "@/components/SectionHeading";
import { useAppInfo } from "@/providers/useAppInfo";
import type { EventItem } from "@/domain/events";
import MessageTemplateEditor from "./components/MessageTemplateEditor";
import HistoryEduIcon from "@mui/icons-material/HistoryEdu";

interface EmailSettings {
  subject: string | null;
  senderName: string | null;
  emailOnAdmission: boolean;
}

function errorDetail(error: unknown): string {
  return getErrorMessage(error).replace(/\.$/, "") + ".";
}

export default function TicketDelivery() {
  const { eventId } = useParams({
    from: "/app-shell/admin/events/$eventId/ticketDelivery",
  });
  const navigate = useNavigate();
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const { orgName, emailFooterEnabled, emailConfigured } = useAppInfo();

  const [senderDraft, setSenderDraft] = useState<string | null>(null);
  const [subjectDraft, setSubjectDraft] = useState<string | null>(null);
  const [emailOnAdmissionDraft, setEmailOnAdmissionDraft] = useState<
    boolean | null
  >(null);
  const [templateDraft, setTemplateDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const eventQuery = useQuery<EventItem>({
    queryKey: ["event", eventId],
    queryFn: () => api.get(`/api/events/${eventId}`),
    enabled: !!eventId,
  });
  const settingsQuery = useQuery<EmailSettings>({
    queryKey: ["emailSettings", eventId],
    queryFn: () => api.get(`/api/events/${eventId}/emailSettings`),
    enabled: !!eventId,
  });
  const templateQuery = useQuery<{ text: string }>({
    queryKey: ["emailTemplate", eventId],
    queryFn: () => api.get(`/api/events/${eventId}/emailTemplate`),
    enabled: !!eventId,
  });

  const settings = settingsQuery.data;
  const template = templateQuery.data;
  const senderName = senderDraft ?? settings?.senderName ?? "";
  const subject = subjectDraft ?? settings?.subject ?? "";
  const emailOnAdmission =
    emailOnAdmissionDraft ?? settings?.emailOnAdmission ?? false;
  const templateText = templateDraft ?? template?.text ?? "";
  const ready = settings !== undefined && template !== undefined;
  const loadError = queryErrorState([eventQuery, settingsQuery, templateQuery]);

  const handleSave = async () => {
    const cleanSenderName = senderName.trim() || null;
    const cleanSubject = subject.trim() || null;
    setSaving(true);
    setSaveError(null);

    const results = await Promise.allSettled([
      api.put(`/api/events/${eventId}/emailSettings`, {
        subject: cleanSubject,
        senderName: cleanSenderName,
        emailOnAdmission,
      }),
      api.put(`/api/events/${eventId}/emailTemplate`, { text: templateText }),
    ]);

    const failures: string[] = [];
    const [settingsResult, templateResult] = results;

    if (settingsResult.status === "fulfilled") {
      setSenderDraft(cleanSenderName);
      setSubjectDraft(cleanSubject);
      setEmailOnAdmissionDraft(emailOnAdmission);
      void queryClient.invalidateQueries({
        queryKey: ["emailSettings", eventId],
      });
    } else {
      failures.push(`Email delivery: ${errorDetail(settingsResult.reason)}`);
    }

    if (templateResult.status === "fulfilled") {
      setTemplateDraft(templateText);
      void queryClient.invalidateQueries({
        queryKey: ["emailTemplate", eventId],
      });
    } else {
      failures.push(`Message template: ${errorDetail(templateResult.reason)}`);
    }

    if (failures.length > 0) {
      const savedSome = results.some((result) => result.status === "fulfilled");
      setSaveError(
        `Some settings were not saved. ${failures.join(" ")} ${
          savedSome ? "The other settings were saved." : "Nothing was saved."
        }`,
      );
    } else {
      enqueueSnackbar("Ticket delivery settings saved.", {
        variant: "success",
      });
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
    settingsQuery.isPending ||
    templateQuery.isPending
  ) {
    return (
      <Stack
        spacing={2}
        sx={{ maxWidth: 960 }}
        role="status"
        aria-label="Loading ticket delivery settings"
        aria-busy="true"
      >
        {eventQuery.data ? (
          <PageHeader
            title="Ticket delivery"
            subtitle={eventQuery.data.name}
            onBack={goBack}
          />
        ) : (
          <Stack direction="row" spacing={0} sx={{ alignItems: "center" }}>
            <IconButton
              size="large"
              aria-label="Go back"
              onClick={goBack}
              sx={{ flexShrink: 0 }}
            >
              <ArrowBackIcon fontSize="inherit" />
            </IconButton>
            <Stack spacing={0} sx={{ minWidth: 0 }}>
              <Typography variant="h6" component="h1" noWrap>
                Ticket delivery
              </Typography>
              <Skeleton variant="text" width={140} />
            </Stack>
          </Stack>
        )}

        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <SectionHeading icon={<OutgoingMailIcon />}>
            Email behavior
          </SectionHeading>
          {!emailConfigured && (
            <Chip
              label="Email account is not configured"
              color="warning"
              size="small"
            />
          )}
        </Stack>
        <Typography variant="body1">
          Customize how email ticket delivery works. Leave blank to use default
          value shown.
        </Typography>
        <SkeletonField label="Sender name" />
        <SkeletonField label="Subject line" />

        <Stack spacing={1}>
          <SectionHeading icon={<ScheduleSendIcon />}>
            Auto email on admission
          </SectionHeading>
          <Typography variant="body1">
            Email the ticket the first time a guest is admitted. Walk-in guests
            will always receive emails when they are approved.
          </Typography>
          <FormControlLabel
            control={<Checkbox disabled />}
            label="Send a ticket email on first admission"
          />
        </Stack>

        <SectionHeading icon={<HistoryEduIcon />}>
          Message template
        </SectionHeading>
        <Typography variant="body1">
          Write the message that is delivered alongside every ticket. Use{" "}
          <strong>[+ Field]</strong> to include key information into the
          template.
          {emailFooterEnabled &&
            " (A short InQRess footer is also added when this is sent by email.)"}
        </Typography>
        <Skeleton variant="rounded" height={300} />

        <Button
          variant="contained"
          startIcon={<SaveIcon />}
          disabled
          sx={{ alignSelf: "flex-start" }}
        >
          Save
        </Button>
      </Stack>
    );
  }

  if (loadError) {
    return (
      <Stack spacing={2} sx={{ maxWidth: 960 }}>
        <PageHeader
          title="Ticket delivery"
          subtitle={eventQuery.data?.name}
          onBack={goBack}
        />
        <ErrorState {...loadError} />
      </Stack>
    );
  }
  if (!settings || !template) {
    return (
      <Stack spacing={2} sx={{ maxWidth: 960 }}>
        <PageHeader
          title="Ticket delivery"
          subtitle={eventQuery.data?.name}
          onBack={goBack}
        />
        <ErrorState
          error={new Error("Could not load ticket delivery settings.")}
          onRetry={retryQueries([eventQuery, settingsQuery, templateQuery])}
        />
      </Stack>
    );
  }

  return (
    <Stack spacing={2} sx={{ maxWidth: 960 }}>
      <PageHeader
        title="Ticket delivery"
        subtitle={eventQuery.data?.name}
        onBack={goBack}
      />

      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <SectionHeading icon={<OutgoingMailIcon />}>
          Email behavior
        </SectionHeading>
        {!emailConfigured && (
          <Chip
            label="Email account is not configured"
            color="warning"
            size="small"
          />
        )}
      </Stack>
      <Stack spacing={2}>
        <Typography variant="body1">
          Customize how email ticket delivery works. Leave blank to use default
          value shown.
        </Typography>
        <TextField
          label="Sender name"
          value={senderName}
          onChange={(event) => setSenderDraft(event.target.value)}
          placeholder={orgName || "Event Organizer"}
          fullWidth
          disabled={saving}
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: { maxLength: 200 },
          }}
        />
        <TextField
          label="Subject line"
          value={subject}
          onChange={(event) => setSubjectDraft(event.target.value)}
          placeholder={`[Ticket] ${eventQuery.data?.name ?? ""}`}
          fullWidth
          disabled={saving}
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: { maxLength: 200 },
          }}
        />
      </Stack>

      <Stack spacing={1}>
        <SectionHeading icon={<ScheduleSendIcon />}>
          Auto email on admission
        </SectionHeading>
        <Typography variant="body1">
          Email the ticket the first time a guest is admitted. Walk-in guests
          will always receive emails when they are approved.
        </Typography>
        <FormControlLabel
          control={
            <Checkbox
              checked={emailOnAdmission}
              onChange={(event) =>
                setEmailOnAdmissionDraft(event.target.checked)
              }
              disabled={saving}
            />
          }
          label="Send a ticket email on first admission"
        />
      </Stack>

      <SectionHeading icon={<HistoryEduIcon />}>
        Message template
      </SectionHeading>
      <Typography variant="body1">
        Write the message that is delivered alongside every ticket. Use{" "}
        <strong>[+ Field]</strong> to include key information into the template.
        {emailFooterEnabled &&
          " (A short InQRess footer is also added when this is sent by email.)"}
      </Typography>
      <MessageTemplateEditor
        initialText={template.text}
        onChange={setTemplateDraft}
      />

      {saveError && <Alert severity="error">{saveError}</Alert>}

      <Button
        variant="contained"
        startIcon={<SaveIcon />}
        onClick={handleSave}
        loading={saving}
        disabled={!ready}
        sx={{ alignSelf: "flex-start" }}
      >
        Save
      </Button>
    </Stack>
  );
}

/** Outlined TextField shape with its floating label, value shimmering. */
function SkeletonField({ label }: { label: string }) {
  return (
    <Box
      sx={{
        position: "relative",
        height: 56,
        border: 1,
        borderColor: "rgba(0, 0, 0, 0.23)",
        borderRadius: 1,
        px: 1.75,
        display: "flex",
        alignItems: "center",
      }}
    >
      <Typography
        variant="caption"
        sx={{
          position: "absolute",
          top: -9,
          left: 10,
          px: 0.5,
          bgcolor: "background.paper",
          color: "text.secondary",
        }}
      >
        {label}
      </Typography>
      <Skeleton variant="text" sx={{ width: "45%" }} />
    </Box>
  );
}
