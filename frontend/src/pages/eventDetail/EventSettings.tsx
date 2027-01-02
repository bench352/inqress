import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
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
  Menu,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import AccessTimeOutlinedIcon from "@mui/icons-material/AccessTimeOutlined";
import CropOriginalIcon from "@mui/icons-material/CropOriginal";
import RoomPreferencesOutlinedIcon from "@mui/icons-material/RoomPreferencesOutlined";
import DatasetLinkedIcon from "@mui/icons-material/DatasetLinked";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import DownloadIcon from "@mui/icons-material/Download";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import DeleteIcon from "@mui/icons-material/Delete";
import SaveIcon from "@mui/icons-material/Save";
import TuneOutlinedIcon from "@mui/icons-material/TuneOutlined";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { visuallyHidden } from "@mui/utils";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import dayjs from "dayjs";
import { getErrorMessage, useApi } from "@/api";
import { downloadBlob } from "@/utils/download";
import type { EventSession } from "@/api/events";
import PageHeader from "@/components/PageHeader";
import SectionHeading from "@/components/SectionHeading";
import ErrorState from "@/components/ErrorState";
import { useEventLayout } from "./useEventLayout";
import { type EventPutPayload, type ParticipantItem } from "./useEventDetail";
import type { EventItem } from "@/domain/events";

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

export default function EventSettings() {
  const { eventId } = useParams({
    from: "/app-shell/admin/events/$eventId/settings",
  });

  const {
    detail: {
      event,
      isEventLoading,
      eventError,
      refetchEvent,
      sessions,
      isSessionsLoading,
      sessionsError,
      refetchSessions,
      participants,
      isParticipantsLoading,
      participantsError,
      refetchParticipants,
      saveEvent,
      isSavingEvent,
      deleteEvent,
      isDeleting,
    },
  } = useEventLayout();
  const navigate = useNavigate();
  const api = useApi();
  const { enqueueSnackbar } = useSnackbar();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const exportTicketsMutation = useMutation({
    mutationFn: () => api.post(`/api/events/${eventId}/ticketImages`),
    onSuccess: () =>
      enqueueSnackbar(
        "Export started but it'll take a while. Check the progress on the event page.",
        {
          variant: "success",
        },
      ),
    onError: (err: Error) =>
      enqueueSnackbar(getErrorMessage(err), { variant: "error" }),
  });

  const exportAttendanceMutation = useMutation({
    mutationFn: async () => {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!timezone) {
        throw new Error("Could not determine your timezone.");
      }
      return api.getBlob(
        `/api/events/${eventId}/attendance?timezone=${encodeURIComponent(timezone)}`,
      );
    },
    onSuccess: (blob) => {
      downloadBlob(blob, "attendance.csv");
      enqueueSnackbar("Attendance downloaded.", { variant: "success" });
    },
    onError: (err: Error) =>
      enqueueSnackbar(
        err instanceof TypeError
          ? "Could not download the attendance CSV. Please try again."
          : getErrorMessage(err),
        { variant: "error" },
      ),
  });

  if (eventError || sessionsError || participantsError) {
    return (
      <Stack spacing={2}>
        {eventError && <ErrorState error={eventError} onRetry={refetchEvent} />}
        {sessionsError && (
          <ErrorState error={sessionsError} onRetry={refetchSessions} />
        )}
        {participantsError && (
          <ErrorState error={participantsError} onRetry={refetchParticipants} />
        )}
      </Stack>
    );
  }

  const loading =
    isEventLoading || isSessionsLoading || isParticipantsLoading || !event;

  const goBack = () =>
    navigate({
      to: "/admin/events/$eventId",
      params: { eventId },
      search: {},
    });

  const handleDelete = () => {
    deleteEvent(undefined, {
      onSuccess: () => navigate({ to: "/admin/events" }),
    });
  };

  const checkInCounts = countCheckIns(participants);

  return (
    <Stack spacing={2}>
      <PageHeader
        title="Event settings"
        subtitle={event?.name}
        subtitleLoading={!event?.name}
        onBack={goBack}
      />

      <SectionHeading icon={<InfoOutlinedIcon />}>
        Event information
      </SectionHeading>

      {event && !loading ? (
        <EventDetailsForm
          key={event.id}
          event={event}
          initialSessions={sessions}
          checkInCounts={checkInCounts}
          saving={isSavingEvent}
          onSave={async (payload) => {
            const saved = await saveEvent(payload);
            enqueueSnackbar("Event details saved.", { variant: "success" });
            return saved.sessions.sessions;
          }}
        />
      ) : (
        <EventDetailsFormSkeleton />
      )}

      <Divider />

      <Stack direction="column">
        <SectionHeading icon={<TuneOutlinedIcon />}>
          Additional settings
        </SectionHeading>
        <List dense disablePadding={true} sx={{ pt: 1 }}>
          <ListItemButton
            disableGutters={true}
            onClick={() =>
              navigate({
                to: "/admin/events/$eventId/ticketDelivery",
                params: { eventId },
              })
            }
          >
            <ListItemIcon>
              <EmailOutlinedIcon />
            </ListItemIcon>
            <ListItemText
              primary="Ticket delivery"
              secondary="Sender, subject, and the message sent with every ticket."
            />
          </ListItemButton>
          <ListItemButton
            disableGutters={true}
            onClick={() =>
              navigate({
                to: "/admin/events/$eventId/customizeKiosk",
                params: { eventId },
              })
            }
          >
            <ListItemIcon>
              <CropOriginalIcon />
            </ListItemIcon>
            <ListItemText
              primary="Kiosk customization"
              secondary={
                event
                  ? event.hasBoothImage
                    ? "Cover image, accent color, and guest message. A cover image is set."
                    : "Cover image, accent color, and guest message. No cover image is set."
                  : "Cover image, accent color, and guest message."
              }
            />
          </ListItemButton>
          <ListItemButton
            disableGutters={true}
            onClick={() =>
              navigate({
                to: "/admin/events/$eventId/walkIn",
                params: { eventId },
              })
            }
          >
            <ListItemIcon>
              <RoomPreferencesOutlinedIcon />
            </ListItemIcon>
            <ListItemText
              primary="Walk-in guests"
              secondary="Configure whether the event accepts walk-in guests."
            />
          </ListItemButton>
          <ListItemButton
            disableGutters={true}
            onClick={() =>
              navigate({
                to: "/admin/events/$eventId/attributes",
                params: { eventId },
              })
            }
          >
            <ListItemIcon>
              <LocalOfferOutlinedIcon />
            </ListItemIcon>
            <ListItemText
              primary="Additional attributes"
              secondary="Saved with each guest. Optionally shown on the ticket or at check-in."
            />
          </ListItemButton>
          <ListItemButton
            disableGutters={true}
            onClick={() =>
              navigate({
                to: "/admin/events/$eventId/dataSources",
                params: { eventId },
              })
            }
          >
            <ListItemIcon>
              <DatasetLinkedIcon />
            </ListItemIcon>
            <ListItemText
              primary="Data sources"
              secondary="Spreadsheets that keep the guest list up to date."
            />
          </ListItemButton>
          <ListItemButton
            disableGutters={true}
            disabled={exportTicketsMutation.isPending}
            onClick={() => exportTicketsMutation.mutate()}
          >
            <ListItemIcon>
              <DownloadIcon />
            </ListItemIcon>
            <ListItemText
              primary="Export ticket images"
              secondary="Download ticket images for existing participants in a ZIP file."
            />
            {exportTicketsMutation.isPending && <DelayedSpinner />}
          </ListItemButton>
          <ListItemButton
            disableGutters={true}
            disabled={exportAttendanceMutation.isPending}
            onClick={() => exportAttendanceMutation.mutate()}
          >
            <ListItemIcon>
              <DownloadIcon />
            </ListItemIcon>
            <ListItemText
              primary="Export attendance"
              secondary="Download a CSV that contains every participant, with a check-in time for each session."
            />
            {exportAttendanceMutation.isPending && <DelayedSpinner />}
          </ListItemButton>
          <ListItemButton
            disableGutters={true}
            onClick={() => setDeleteOpen(true)}
          >
            <ListItemIcon>
              <DeleteIcon color="error" />
            </ListItemIcon>
            <ListItemText
              primary="Delete event"
              secondary="Removes the event, its people, and its check-in history."
              slotProps={{
                primary: { sx: { color: "error.main" } },
                secondary: { sx: { color: "error.main" } },
              }}
            />
          </ListItemButton>
        </List>
      </Stack>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)}>
        <DialogTitle>Delete this event?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            &ldquo;{event?.name}&rdquo; and everyone on its guest list will be
            removed for good. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteOpen(false)} disabled={isDeleting}>
            Keep
          </Button>
          <Button onClick={handleDelete} color="error" loading={isDeleting}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

// Static chrome (headings, the settings list) renders for real while loading;
// only the server-populated form is skeletonised.
function EventDetailsFormSkeleton() {
  return (
    <Stack
      spacing={2}
      role="status"
      aria-label="Loading event settings"
      aria-busy="true"
    >
      <SkeletonField label="Event name" height={56} />
      <SkeletonField label="Description" height={104} multiline />
      <SectionHeading icon={<AccessTimeOutlinedIcon />}>
        Sessions
      </SectionHeading>
      <Stack>
        {[0, 1].map((row) => (
          <Stack
            key={row}
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{
              pt: row === 0 ? 0 : 1,
              pb: 1,
              borderBottom: 1,
              borderColor: "divider",
              alignItems: { sm: "center" },
            }}
          >
            <Skeleton
              variant="rounded"
              height={40}
              sx={{ width: "100%", flex: { sm: 1 } }}
            />
            <Skeleton
              variant="rounded"
              height={40}
              sx={{ width: { xs: "100%", sm: 170 } }}
            />
            <Stack
              direction="row"
              spacing={0.5}
              sx={{
                alignSelf: { xs: "flex-end", sm: "auto" },
                ml: { sm: "auto" },
              }}
            >
              <Skeleton variant="circular" width={28} height={28} />
              <Skeleton variant="circular" width={28} height={28} />
            </Stack>
          </Stack>
        ))}
        <Skeleton variant="text" sx={{ fontSize: "2.25rem", width: "100%" }} />
      </Stack>
      <Skeleton
        variant="rounded"
        width={110}
        height={36}
        sx={{ alignSelf: "flex-start" }}
      />
    </Stack>
  );
}

/** Outlined TextField shape with its floating label, value shimmering. */
function SkeletonField({
  label,
  height,
  multiline = false,
}: {
  label: string;
  height: number;
  multiline?: boolean;
}) {
  return (
    <Box
      sx={{
        position: "relative",
        height,
        border: 1,
        borderColor: "rgba(0, 0, 0, 0.23)",
        borderRadius: 1,
        px: 1.75,
        display: "flex",
        // Multiline fields start their text at the top padding, not centered.
        alignItems: multiline ? "flex-start" : "center",
        pt: multiline ? "16.5px" : 0,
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
      <Skeleton variant="text" width="60%" />
    </Box>
  );
}

/** Action feedback that stays invisible for fast work (NN/g: no spinner under 1 s). */
function DelayedSpinner() {
  return (
    <Box
      sx={{
        ml: "auto",
        display: "flex",
        opacity: 0,
        animation: "delayedSpin 0s linear 1s forwards",
        "@keyframes delayedSpin": { to: { opacity: 1 } },
      }}
    >
      <CircularProgress size={20} />
    </Box>
  );
}

interface SessionRow {
  key: string;
  id: string | null;
  name: string;
  date: dayjs.Dayjs | null;
}

function toRows(sessions: EventSession[]): SessionRow[] {
  return sessions.map((session) => ({
    key: session.id,
    id: session.id,
    name: session.name,
    date: dayjs(session.date),
  }));
}

function countCheckIns(
  participants: ParticipantItem[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const participant of participants) {
    for (const session of participant.sessions) {
      if (session.checkedInAt == null) continue;
      counts[session.id] = (counts[session.id] ?? 0) + 1;
    }
  }
  return counts;
}

function EventDetailsForm({
  event,
  initialSessions,
  checkInCounts,
  saving,
  onSave,
}: {
  event: EventItem;
  initialSessions: EventSession[];
  checkInCounts: Record<string, number>;
  saving: boolean;
  onSave: (payload: EventPutPayload) => Promise<EventSession[]>;
}) {
  const [name, setName] = useState(event.name);
  const [description, setDescription] = useState(event.description);
  const [rows, setRows] = useState<SessionRow[]>(() => toRows(initialSessions));
  const [submitted, setSubmitted] = useState(false);
  const [menu, setMenu] = useState<{
    anchor: HTMLElement;
    key: string;
  } | null>(null);
  const [live, setLive] = useState("");
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [focusTicket, setFocusTicket] = useState(0);
  const pendingFocusRef = useRef<string | "add" | null>(null);
  const actionsRefs = useRef(new Map<string, HTMLButtonElement>());
  const fieldRefs = useRef(new Map<string, HTMLInputElement>());
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const eventNameRef = useRef<HTMLInputElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );
  const nameError = submitted && !name.trim();

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    pendingFocusRef.current = null;
    const node =
      target === "add"
        ? addButtonRef.current
        : target === "event-name"
          ? eventNameRef.current
          : (fieldRefs.current.get(target) ?? actionsRefs.current.get(target));
    node?.focus();
  }, [focusTicket]);

  const renameRow = (key: string, nextName: string) =>
    setRows((previous) =>
      previous.map((row) =>
        row.key === key ? { ...row, name: nextName } : row,
      ),
    );

  const setRowDate = (key: string, date: dayjs.Dayjs | null) =>
    setRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, date } : row)),
    );

  const moveRow = (key: string, delta: number) => {
    setRows((previous) => {
      const index = previous.findIndex((row) => row.key === key);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= previous.length) {
        return previous;
      }
      return arrayMove(previous, index, target);
    });
    const index = rows.findIndex((row) => row.key === key);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= rows.length) return;
    const label = rows[index]?.name.trim() || "Session";
    setLive(`${label} moved to position ${target + 1} of ${rows.length}.`);
  };

  const addRow = () => {
    const key = crypto.randomUUID();
    setFocusKey(key);
    setRows((previous) => [
      ...previous,
      {
        key,
        id: null,
        name: "",
        date: dayjs(),
      },
    ]);
  };

  const removeRow = (key: string) => {
    const index = rows.findIndex((row) => row.key === key);
    if (index < 0) return;
    const remaining = rows.filter((row) => row.key !== key);
    const target = remaining[index]?.key ?? remaining[index - 1]?.key ?? "add";
    pendingFocusRef.current = target;
    setFocusTicket((count) => count + 1);
    setRows((previous) => previous.filter((row) => row.key !== key));
  };

  const removeReason = (row: SessionRow): string | null => {
    if (rows.length === 1) return "(At least 1 required)";
    const count = row.id ? (checkInCounts[row.id] ?? 0) : 0;
    if (count > 0) return `(${count} already checked in)`;
    return null;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setRows((previous) => {
      const from = previous.findIndex((row) => row.key === active.id);
      const to = previous.findIndex((row) => row.key === over.id);
      if (from < 0 || to < 0) return previous;
      return arrayMove(previous, from, to);
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    const trimmedRows = rows.map((row) => ({ ...row, name: row.name.trim() }));
    setRows(trimmedRows);
    const missingName = trimmedRows.find((row) => !row.name);
    const missingDate = trimmedRows.find((row) => !row.date);
    if (!name.trim() || missingName || missingDate) {
      pendingFocusRef.current = !name.trim()
        ? "event-name"
        : missingName
          ? `${missingName.key}:name`
          : `${missingDate!.key}:date`;
      setFocusTicket((count) => count + 1);
      return;
    }
    try {
      const saved = await onSave({
        name: name.trim(),
        description: description.trim(),
        sessions: trimmedRows.map((row) => ({
          id: row.id,
          name: row.name,
          date: row.date ? row.date.format("YYYY-MM-DD") : "",
        })),
      });
      setRows(toRows(saved));
      setSubmitted(false);
    } catch {
      // The mutation shows the error message.
    }
  };

  const menuRow = menu ? rows.find((row) => row.key === menu.key) : undefined;
  const menuIndex = menuRow ? rows.indexOf(menuRow) : -1;
  const menuRemoveReason = menuRow ? removeReason(menuRow) : null;

  const sessionRows = rows.map((row, index) => (
    <SortableSessionRow
      key={row.key}
      row={row}
      index={index}
      disabled={saving}
      nameError={submitted && !row.name.trim()}
      dateError={submitted && !row.date}
      autoFocus={row.key === focusKey}
      first={index === 0}
      last={index === rows.length - 1}
      onRename={renameRow}
      onDateChange={setRowDate}
      onMove={moveRow}
      onOpenMenu={(anchor) => setMenu({ anchor, key: row.key })}
      setActionsRef={(node) => {
        if (node) actionsRefs.current.set(row.key, node);
        else actionsRefs.current.delete(row.key);
      }}
      registerField={(key, field, node) => {
        const id = `${key}:${field}`;
        if (node) fieldRefs.current.set(id, node);
        else fieldRefs.current.delete(id);
      }}
    />
  ));

  return (
    <Stack component="form" spacing={2} onSubmit={handleSubmit} noValidate>
      <TextField
        label="Event name"
        inputRef={eventNameRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        error={nameError}
        helperText={nameError ? "Enter a name for the event." : undefined}
      />
      <TextField
        label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        multiline
        rows={3}
      />
      <Stack spacing={0.5}>
        <SectionHeading icon={<AccessTimeOutlinedIcon />}>
          Sessions
        </SectionHeading>
        <Typography variant="body2" aria-live="polite" sx={visuallyHidden}>
          {live}
        </Typography>
      </Stack>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[verticalOnly]}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              "To move a session, focus its reorder button and press the up or down arrow.",
          },
        }}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={rows.map((row) => row.key)}
          strategy={verticalListSortingStrategy}
        >
          <Stack>
            {sessionRows}
            <Button
              ref={addButtonRef}
              type="button"
              startIcon={<AddIcon />}
              onClick={addRow}
              disabled={saving}
              fullWidth
              sx={{
                justifyContent: "flex-start",
                borderBottom: 1,
                borderColor: "divider",
              }}
            >
              Add session
            </Button>
          </Stack>
        </SortableContext>
      </DndContext>
      <Button
        type="submit"
        variant="contained"
        startIcon={<SaveIcon />}
        loading={saving}
        sx={{ alignSelf: "flex-start" }}
      >
        Save
      </Button>
      <Menu
        anchorEl={menu?.anchor}
        open={menu != null}
        onClose={() => setMenu(null)}
        disableScrollLock
      >
        <MenuItem
          disabled={saving || menuIndex <= 0}
          onClick={() => {
            if (menuRow) moveRow(menuRow.key, -1);
            setMenu(null);
          }}
        >
          Move up
        </MenuItem>
        <MenuItem
          disabled={saving || menuIndex < 0 || menuIndex >= rows.length - 1}
          onClick={() => {
            if (menuRow) moveRow(menuRow.key, 1);
            setMenu(null);
          }}
        >
          Move down
        </MenuItem>
        <MenuItem
          disabled={saving || !menuRow || menuRemoveReason != null}
          onClick={() => {
            if (menuRow) removeRow(menuRow.key);
            setMenu(null);
          }}
        >
          <ListItemText
            primary="Remove session"
            secondary={menuRemoveReason ?? undefined}
          />
        </MenuItem>
      </Menu>
    </Stack>
  );
}

function SortableSessionRow({
  row,
  index,
  disabled,
  nameError,
  dateError,
  autoFocus,
  first,
  last,
  onRename,
  onDateChange,
  onMove,
  onOpenMenu,
  setActionsRef,
  registerField,
}: {
  row: SessionRow;
  index: number;
  disabled: boolean;
  nameError: boolean;
  dateError: boolean;
  autoFocus: boolean;
  first: boolean;
  last: boolean;
  onRename: (key: string, nextName: string) => void;
  onDateChange: (key: string, date: dayjs.Dayjs | null) => void;
  onMove: (key: string, delta: number) => void;
  onOpenMenu: (anchor: HTMLElement) => void;
  setActionsRef: (node: HTMLButtonElement | null) => void;
  registerField: (
    key: string,
    field: "name" | "date",
    node: HTMLInputElement | null,
  ) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: row.key });
  const label = row.name.trim() || "session";
  const dragStyle = {
    transform: transform
      ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
      : undefined,
    transition,
  };
  const draggingSx = isDragging
    ? { bgcolor: "background.paper", position: "relative", zIndex: 1 }
    : undefined;

  return (
    <Stack
      ref={setNodeRef}
      style={dragStyle}
      direction={{ xs: "column", sm: "row" }}
      spacing={1}
      sx={{
        pt: first ? 0 : 1,
        pb: 1,
        borderBottom: 1,
        borderColor: "divider",
        alignItems: { sm: "flex-start" },
        ...draggingSx,
      }}
    >
      <TextField
        value={row.name}
        placeholder="Session name"
        size="small"
        autoFocus={autoFocus}
        disabled={disabled}
        error={nameError}
        helperText={nameError ? "Enter a session name." : undefined}
        inputRef={(node) => registerField(row.key, "name", node)}
        onChange={(e) => onRename(row.key, e.target.value)}
        sx={{ width: "100%", flex: { sm: 1 } }}
        slotProps={{
          htmlInput: {
            maxLength: 60,
            "aria-label": `Session name, row ${index + 1}`,
          },
        }}
      />
      <DatePicker
        label="Date"
        value={row.date}
        onChange={(date) => onDateChange(row.key, date)}
        format="YYYY-MM-DD"
        disabled={disabled}
        sx={{ width: { xs: "100%", sm: 170 } }}
        slotProps={{
          textField: {
            size: "small",
            required: true,
            error: dateError,
            helperText: dateError ? "Pick a date." : undefined,
            inputRef: (node) => registerField(row.key, "date", node),
            slotProps: {
              htmlInput: { "aria-label": `Date, row ${index + 1}` },
            },
          },
        }}
      />
      <Stack
        direction="row"
        spacing={0.5}
        sx={{ alignSelf: { xs: "flex-end", sm: "auto" }, ml: { sm: "auto" } }}
      >
        <IconButton
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          size="small"
          disabled={disabled}
          aria-label={`Reorder ${label}`}
          sx={{ touchAction: "none" }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            if (event.key === "ArrowUp" && !first) onMove(row.key, -1);
            if (event.key === "ArrowDown" && !last) onMove(row.key, 1);
          }}
        >
          <DragIndicatorIcon />
        </IconButton>
        <IconButton
          ref={setActionsRef}
          size="small"
          disabled={disabled}
          aria-label={`Actions for ${label}`}
          onClick={(event) => onOpenMenu(event.currentTarget)}
        >
          <MoreVertIcon />
        </IconButton>
      </Stack>
    </Stack>
  );
}
