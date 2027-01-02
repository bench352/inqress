import { useState } from "react";
import {
  Alert,
  AlertTitle,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Typography,
} from "@mui/material";
import BlockIcon from "@mui/icons-material/Block";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ConfirmationNumberIcon from "@mui/icons-material/ConfirmationNumber";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import EmailIcon from "@mui/icons-material/Email";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import LinkIcon from "@mui/icons-material/Link";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import PhoneIcon from "@mui/icons-material/Phone";
import QrCodeIcon from "@mui/icons-material/QrCode";
import ShareIcon from "@mui/icons-material/Share";
import PersonRemoveIcon from "@mui/icons-material/PersonRemove";
import VerifiedIcon from "@mui/icons-material/Verified";
import dayjs from "dayjs";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { getErrorMessage, useApi } from "@/api";
import { queryKeys } from "@/api/events";
import {
  assistedCheckin,
  deleteParticipant,
  manualCheckin,
  markTicketDelivered,
  setParticipantActivated,
  setParticipantDetached,
  undoAttendance,
  unmarkTicketDelivered,
} from "@/api/participants";
import AppDialog from "@/components/AppDialog";
import ImagePreviewDialog from "@/components/ImagePreviewDialog";
import { useFullScreenDialog } from "@/hooks/useFullScreenDialog";
import { useAppInfo } from "@/providers/useAppInfo";
import type { ParticipantItem } from "../useEventDetail";
import type { ParticipantStep } from "../types";
import { useTicketImage } from "../useTicketImage";
import AttributeValueGrid from "./AttributeValueGrid";
import EmailTicketDialog from "./EmailTicketDialog";
import EditParticipantDialog from "./EditParticipantDialog";
import ShareTicketDialog from "./ShareTicketDialog";

function ticketStatus(participant: ParticipantItem): string {
  if (!participant.isTicketReady) return "Preparing...";
  if (!participant.isTicketDelivered) return "Not delivered";
  return "Delivered";
}

type Confirm =
  | "deliver"
  | "attend"
  | "undo-attend"
  | "delete"
  | "deactivate"
  | "attach"
  | "detach";

interface Props {
  open: boolean;
  participant: ParticipantItem;
  eventId: string;
  eventName: string;
  eventMode: string;
  activeSessionId: string;
  step: ParticipantStep | null;
  onStep: (step: ParticipantStep | null) => void;
  onClose: () => void;
  onReviewWalkIn: () => void;
}

export default function ParticipantDetailsDialog({
  open,
  participant,
  eventId,
  eventName,
  eventMode,
  activeSessionId,
  step,
  onStep,
  onClose,
  onReviewWalkIn,
}: Props) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const { emailConfigured } = useAppInfo();
  const fullScreen = useFullScreenDialog();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const ticket = useTicketImage(eventId, participant.id, previewOpen);

  const name = `${participant.title ? `${participant.title} ` : ""}${participant.name}`;
  const isWalkIn = participant.walkInCode != null;
  const activeSession =
    participant.sessions.find((session) => session.id === activeSessionId) ??
    null;
  const identityLocked =
    participant.managedBy?.overwritesDetails === true &&
    participant.detached !== true;
  const canEditDetails =
    !identityLocked ||
    participant.attributes.some((attribute) => !attribute.locked);

  const refresh = () => {
    queryClient.invalidateQueries({
      queryKey: queryKeys.participants(eventId),
    });
  };

  const deliverMutation = useMutation({
    mutationFn: async () => {
      await markTicketDelivered(api, eventId, participant.id);
    },
    onSuccess: () => {
      refresh();
      enqueueSnackbar("Ticket marked as delivered.", { variant: "success" });
      setConfirm(null);
    },
  });

  const unmarkDeliveredMutation = useMutation({
    mutationFn: async () => {
      await unmarkTicketDelivered(api, eventId, participant.id);
    },
    onSuccess: () => {
      refresh();
      enqueueSnackbar("Ticket marked as not delivered.", {
        variant: "success",
      });
    },
    onError: () => {
      enqueueSnackbar("Could not mark the ticket as not delivered.", {
        variant: "error",
      });
    },
  });

  const undoCheckinMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      await undoAttendance(api, eventId, participant.id, sessionId);
    },
    onSuccess: () => {
      refresh();
      enqueueSnackbar("Check-in undone.", { variant: "success" });
      setConfirm(null);
    },
    onError: () => {
      setConfirm(null);
      enqueueSnackbar("Could not undo the check-in.", { variant: "error" });
    },
  });

  const checkinMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const data = await manualCheckin(api, eventId, participant.id, sessionId);
      if (!data.success) {
        throw new Error(
          "reason" in data.detail && typeof data.detail.reason === "string"
            ? data.detail.reason
            : "Could not check in this participant.",
        );
      }
      return data;
    },
    onSuccess: () => {
      refresh();
      setConfirm(null);
    },
    onError: (err: Error) => {
      setConfirm(null);
      enqueueSnackbar(err.message, { variant: "error" });
    },
  });

  const assistedMutation = useMutation({
    mutationFn: async () => {
      await assistedCheckin(api, eventId, participant.id);
    },
    onSuccess: () => {
      enqueueSnackbar("Confirmation sent to the kiosk", {
        variant: "success",
      });
      onClose();
    },
    onError: (err: Error) => {
      enqueueSnackbar(
        getErrorMessage(err) || "Could not send the confirmation to the kiosk.",
        { variant: "error" },
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await deleteParticipant(api, eventId, participant.id, isWalkIn);
    },
    onSuccess: () => {
      refresh();
      enqueueSnackbar("Participant deleted.", { variant: "success" });
      onClose();
    },
  });

  const setActivatedMutation = useMutation({
    mutationFn: async (activated: boolean) => {
      await setParticipantActivated(api, eventId, participant.id, activated);
    },
    onSuccess: () => {
      refresh();
      setConfirm(null);
    },
  });

  const setDetachedMutation = useMutation({
    mutationFn: async (detached: boolean) => {
      await setParticipantDetached(api, eventId, participant.id, detached);
    },
    onSuccess: () => {
      refresh();
      setConfirm(null);
    },
    onError: (err: Error) => {
      enqueueSnackbar(
        getErrorMessage(err) ||
          "Could not change syncing for this participant.",
        { variant: "error" },
      );
      setConfirm(null);
    },
  });

  const confirmDialog = (
    open: boolean,
    title: string,
    body: React.ReactNode,
    action: React.ReactNode,
    busy: boolean,
  ) => (
    <Dialog open={open} onClose={() => setConfirm(null)} fullWidth={fullScreen}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText>{body}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setConfirm(null)} disabled={busy}>
          Cancel
        </Button>
        {action}
      </DialogActions>
    </Dialog>
  );

  const details: {
    icon: React.ReactNode;
    key: string;
    value: string;
    valueColor?: string;
  }[] = [
    {
      icon: <EmailIcon color="action" />,
      key: "Email",
      value: participant.email ?? "No email address",
    },
    {
      icon: <PhoneIcon color="action" />,
      key: "Phone number",
      value:
        participant.countryCode && participant.phone
          ? `${participant.countryCode} ${participant.phone}`
          : "No phone number",
    },
    {
      icon: <ConfirmationNumberIcon color="action" />,
      key: "Ticket status",
      value: isWalkIn ? "(Walk-in guest)" : ticketStatus(participant),
    },
  ];

  return (
    <>
      <AppDialog
        open={open}
        onClose={onClose}
        maxWidth="md"
        title={
          <Typography variant="h6" component="h2" sx={{ minWidth: 0 }}>
            Participant details
          </Typography>
        }
        titleEnd={
          !isWalkIn && (
            <IconButton
              aria-label={
                participant.isTicketReady
                  ? "Preview ticket"
                  : "Ticket image is not ready yet"
              }
              disabled={!participant.isTicketReady}
              onClick={() => setPreviewOpen(true)}
              size="small"
            >
              <QrCodeIcon fontSize="inherit" />
            </IconButton>
          )
        }
      >
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
            <Stack spacing={0}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Typography
                  variant="h5"
                  sx={{ fontWeight: 900, flex: 1, minWidth: 0 }}
                >
                  {name}
                </Typography>
                {participant.activated === false && (
                  <Chip label="Deactivated" color="error" size="small" />
                )}
                {isWalkIn
                  ? activeSession?.checkedInAt == null && (
                      <Chip
                        label={
                          participant.walkInWaiting ? "Waiting" : "Walk-in"
                        }
                        color="warning"
                        size="small"
                      />
                    )
                  : participant.activated == null && (
                      <Chip
                        label="To be admitted"
                        color="warning"
                        size="small"
                      />
                    )}
              </Stack>
              <Stack spacing={0.5} sx={{ mt: 1 }}>
                {details.map((row, i) => (
                  <Stack
                    key={i}
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "center" }}
                  >
                    {row.icon}
                    <Typography
                      variant="body1"
                      color={
                        row.valueColor ??
                        (row.value.startsWith("No ")
                          ? "text.secondary"
                          : "inherit")
                      }
                    >
                      {row.value}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
              {participant.attributes.length > 0 && (
                <AttributeValueGrid attributes={participant.attributes} />
              )}
            </Stack>
            {participant.managedBy && (
              <Alert
                severity={participant.detached ? "warning" : "info"}
                role="status"
                icon={participant.detached ? <LinkOffIcon /> : <LinkIcon />}
                action={
                  participant.detached != null ? (
                    <Button
                      color="inherit"
                      size="small"
                      loading={setDetachedMutation.isPending}
                      onClick={() =>
                        setConfirm(participant.detached ? "attach" : "detach")
                      }
                    >
                      {participant.detached ? "Re-attach" : "Detach"}
                    </Button>
                  ) : undefined
                }
              >
                <AlertTitle>
                  {participant.detached
                    ? `Not synced with ${participant.managedBy.name}`
                    : `Synced with ${participant.managedBy.name}`}
                </AlertTitle>
                {participant.detached
                  ? "Your edits stay. Delete becomes available once the data source is removed."
                  : participant.managedBy.overwritesDetails
                    ? "Name and contact details cannot be edited while this data source is active."
                    : "Details can be edited because this data source does not write them. Delete becomes available once it is removed."}
              </Alert>
            )}
            <Divider />
            <Stack spacing={1}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <CheckCircleIcon color="action" />
                <Typography variant="body1" sx={{ fontWeight: 700 }}>
                  Check in records
                </Typography>
              </Stack>
              <Table size="small" aria-label="Session check-ins">
                <TableBody>
                  {participant.sessions.map((session) => (
                    <TableRow key={session.id}>
                      <TableCell
                        align="right"
                        title={session.name}
                        sx={{
                          borderBottom: 0,
                          borderRight: 1,
                          borderColor: "divider",
                          fontWeight: 500,
                          width: "1%",
                          maxWidth: 150,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {session.name}
                      </TableCell>
                      <TableCell
                        sx={{
                          borderBottom: 0,
                          color: session.checkedInAt
                            ? undefined
                            : "text.secondary",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {session.checkedInAt
                          ? dayjs(session.checkedInAt).format(
                              "MMM D, YYYY h:mm A",
                            )
                          : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Stack>
          </Stack>
          <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
            {participant.activated !== true && !isWalkIn && (
              <Button
                variant="contained"
                color="success"
                size="large"
                startIcon={<VerifiedIcon />}
                onClick={() => setActivatedMutation.mutate(true)}
                loading={setActivatedMutation.isPending}
                fullWidth
              >
                {participant.activated == null ? "Admit" : "Reactivate"}
              </Button>
            )}

            {eventMode !== "disabled" &&
              participant.activated === true &&
              !isWalkIn && (
                <Button
                  variant="contained"
                  size="large"
                  startIcon={<HowToRegIcon />}
                  onClick={() => assistedMutation.mutate()}
                  loading={assistedMutation.isPending}
                  disabled={!!activeSession?.checkedInAt}
                  fullWidth
                >
                  Confirm at kiosk
                </Button>
              )}

            {isWalkIn && activeSession?.checkedInAt == null && (
              <Button
                variant="contained"
                size="large"
                fullWidth
                disabled={!participant.walkInWaiting}
                onClick={onReviewWalkIn}
              >
                Review walk-in approvals
              </Button>
            )}

            <List disablePadding>
              <ListItemButton
                onClick={() => onStep("edit")}
                disabled={!canEditDetails}
                disableGutters
              >
                <ListItemIcon>
                  <EditIcon />
                </ListItemIcon>
                <ListItemText primary="Edit details" />
              </ListItemButton>
              {!isWalkIn && (
                <>
                  {emailConfigured && (
                    <ListItemButton
                      onClick={() => onStep("email")}
                      disabled={
                        !participant.isTicketReady || !participant.email
                      }
                      disableGutters
                    >
                      <ListItemIcon>
                        <EmailIcon />
                      </ListItemIcon>
                      <ListItemText primary="Email ticket" />
                    </ListItemButton>
                  )}
                  <ListItemButton
                    onClick={() => onStep("share")}
                    disabled={!participant.isTicketReady}
                    disableGutters
                  >
                    <ListItemIcon>
                      <ShareIcon />
                    </ListItemIcon>
                    <ListItemText primary="Share ticket" />
                  </ListItemButton>
                  <ListItemButton
                    onClick={() =>
                      participant.isTicketDelivered
                        ? unmarkDeliveredMutation.mutate()
                        : setConfirm("deliver")
                    }
                    disabled={
                      !participant.isTicketReady ||
                      (participant.isTicketDelivered
                        ? unmarkDeliveredMutation.isPending
                        : deliverMutation.isPending)
                    }
                    disableGutters
                  >
                    <ListItemIcon>
                      <LocalOfferIcon />
                    </ListItemIcon>
                    <ListItemText
                      primary={
                        participant.isTicketDelivered
                          ? "Mark not delivered"
                          : "Mark delivered"
                      }
                    />
                  </ListItemButton>
                  {activeSession && (
                    <ListItemButton
                      onClick={() =>
                        setConfirm(
                          activeSession.checkedInAt ? "undo-attend" : "attend",
                        )
                      }
                      disabled={
                        activeSession.checkedInAt
                          ? undoCheckinMutation.isPending
                          : participant.activated !== true ||
                            checkinMutation.isPending
                      }
                      disableGutters
                    >
                      <ListItemIcon>
                        {activeSession.checkedInAt ? (
                          <PersonRemoveIcon />
                        ) : (
                          <CheckCircleIcon />
                        )}
                      </ListItemIcon>
                      <ListItemText
                        primary={
                          activeSession.checkedInAt
                            ? `Undo check-in (${activeSession.name})`
                            : `Mark checked in (${activeSession.name})`
                        }
                      />
                    </ListItemButton>
                  )}
                  <ListItemButton
                    onClick={() => setConfirm("deactivate")}
                    disabled={
                      participant.activated === false ||
                      setActivatedMutation.isPending
                    }
                    disableGutters
                  >
                    <ListItemIcon>
                      <BlockIcon />
                    </ListItemIcon>
                    <ListItemText primary="Deactivate ticket" />
                  </ListItemButton>
                </>
              )}
              <ListItemButton
                onClick={() => setConfirm("delete")}
                disabled={participant.managedBy != null}
                disableGutters
              >
                <ListItemIcon>
                  <DeleteIcon
                    color={participant.managedBy != null ? "disabled" : "error"}
                  />
                </ListItemIcon>
                <ListItemText
                  primary="Delete participant"
                  slotProps={
                    participant.managedBy != null
                      ? undefined
                      : { primary: { sx: { color: "error.main" } } }
                  }
                />
              </ListItemButton>
            </List>
          </Stack>
        </Stack>
      </AppDialog>

      {confirmDialog(
        confirm === "deliver",
        "Mark ticket delivered?",
        `This records that ${name} received the ticket. No email is sent.`,
        <Button
          onClick={() => deliverMutation.mutate()}
          loading={deliverMutation.isPending}
        >
          Mark delivered
        </Button>,
        deliverMutation.isPending,
      )}

      {confirmDialog(
        confirm === "attend",
        "Check in this participant?",
        `Add a check-in record on the current session (${activeSession?.name ?? ""}) for ${name}.`,
        <Button
          onClick={() => {
            if (activeSession) checkinMutation.mutate(activeSession.id);
          }}
          loading={checkinMutation.isPending}
        >
          Check in
        </Button>,
        checkinMutation.isPending,
      )}

      {confirmDialog(
        confirm === "undo-attend",
        "Undo check-in?",
        `Remove check-in record on the current session (${activeSession?.name ?? ""}) for ${name}.`,
        <Button
          onClick={() => {
            if (activeSession) undoCheckinMutation.mutate(activeSession.id);
          }}
          color="error"
          loading={undoCheckinMutation.isPending}
        >
          Undo check-in
        </Button>,
        undoCheckinMutation.isPending,
      )}

      {confirmDialog(
        confirm === "delete",
        "Delete this participant?",
        `${name} and their ticket will be removed for good. Adding the same person again creates a different ticket.`,
        <Button
          onClick={() => deleteMutation.mutate()}
          color="error"
          loading={deleteMutation.isPending}
        >
          Delete
        </Button>,
        deleteMutation.isPending,
      )}

      {confirmDialog(
        confirm === "deactivate",
        "Deactivate this ticket?",
        `${name} will not be able to check in. You can reactivate the ticket at any time.`,
        <Button
          onClick={() => setActivatedMutation.mutate(false)}
          color="error"
          loading={setActivatedMutation.isPending}
        >
          Deactivate
        </Button>,
        setActivatedMutation.isPending,
      )}

      {confirmDialog(
        confirm === "detach",
        `Stop syncing with ${participant.managedBy?.name}?`,
        `Edits to ${name} will no longer be overwritten. The participant stays linked, so Delete remains unavailable until the data source is removed.`,
        <Button
          onClick={() => setDetachedMutation.mutate(true)}
          loading={setDetachedMutation.isPending}
        >
          Detach
        </Button>,
        setDetachedMutation.isPending,
      )}

      {confirmDialog(
        confirm === "attach",
        `Sync with ${participant.managedBy?.name} again?`,
        `Your changes to ${name} will be replaced by the data source on its next sync, and editing here will be unavailable.`,
        <Button
          onClick={() => setDetachedMutation.mutate(false)}
          loading={setDetachedMutation.isPending}
        >
          Re-attach
        </Button>,
        setDetachedMutation.isPending,
      )}

      <ImagePreviewDialog
        open={previewOpen}
        src={ticket.url}
        alt={`Ticket for ${name}`}
        error={ticket.isError}
        onClose={() => setPreviewOpen(false)}
      />

      <EditParticipantDialog
        key={`edit-${participant.id}`}
        open={step === "edit"}
        participant={participant}
        eventId={eventId}
        onClose={() => onStep(null)}
      />

      <EmailTicketDialog
        key={`email-${participant.id}`}
        open={step === "email"}
        eventId={eventId}
        participantId={participant.id}
        participantEmail={participant.email ?? ""}
        eventName={eventName}
        onClose={() => onStep(null)}
      />

      <ShareTicketDialog
        key={`share-${participant.id}`}
        open={step === "share"}
        eventId={eventId}
        participant={participant}
        eventName={eventName}
        onClose={() => onStep(null)}
      />
    </>
  );
}
