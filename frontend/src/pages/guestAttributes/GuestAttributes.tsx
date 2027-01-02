import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import ConfirmationNumberOutlinedIcon from "@mui/icons-material/ConfirmationNumberOutlined";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PersonOutlinedIcon from "@mui/icons-material/PersonOutlined";
import SaveIcon from "@mui/icons-material/Save";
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { visuallyHidden } from "@mui/utils";
import { useSnackbar } from "notistack";
import { getErrorMessage, useApi } from "@/api";
import {
  listAttributes,
  saveAttributes,
  type AttributeDefinition,
} from "@/api/attributes";
import { getEvent, queryKeys } from "@/api/events";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import SectionHeading from "@/components/SectionHeading";

const MARK_CAP = 4;
const DUPLICATE_ERROR_PREFIX = "Duplicate attribute name:";
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

interface Row {
  key: string;
  id: string | null;
  name: string;
  showOnTicket: boolean;
  showAtCheckin: boolean;
  askOnWalkIn: boolean;
}

function toRow(item: AttributeDefinition): Row {
  return {
    key: item.id ?? crypto.randomUUID(),
    id: item.id,
    name: item.name,
    showOnTicket: item.showOnTicket,
    showAtCheckin: item.showAtCheckin,
    askOnWalkIn: item.askOnWalkIn,
  };
}

function toPayload(rows: Row[]): AttributeDefinition[] {
  return rows.map((row, position) => ({
    id: row.id,
    name: row.name.trim(),
    position,
    showOnTicket: row.showOnTicket,
    showAtCheckin: row.showAtCheckin,
    askOnWalkIn: row.askOnWalkIn,
  }));
}

export default function GuestAttributes() {
  const { eventId } = useParams({
    from: "/app-shell/admin/events/$eventId/attributes",
  });
  const navigate = useNavigate();
  const api = useApi();
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down("sm"));
  const eventQuery = useQuery({
    queryKey: queryKeys.event(eventId),
    queryFn: () => getEvent(api, eventId),
    enabled: !!eventId,
  });
  const attributesQuery = useQuery({
    queryKey: queryKeys.attributes(eventId),
    queryFn: () => listAttributes(api, eventId),
    enabled: !!eventId,
  });

  const back = () =>
    navigate({ to: "/admin/events/$eventId/settings", params: { eventId } });

  if (attributesQuery.isError) {
    return (
      <Stack spacing={2}>
        <PageHeader title="Additional attributes" onBack={back} />
        <ErrorState
          error={attributesQuery.error}
          onRetry={() => attributesQuery.refetch()}
        />
      </Stack>
    );
  }

  if (!attributesQuery.data) {
    return (
      <Stack spacing={2}>
        {eventQuery.data ? (
          <PageHeader
            title="Additional attributes"
            subtitle={eventQuery.data.name}
            onBack={back}
          />
        ) : (
          <Stack direction="row" spacing={0} sx={{ alignItems: "center" }}>
            <IconButton
              size="large"
              aria-label="Go back"
              onClick={back}
              sx={{ flexShrink: 0 }}
            >
              <ArrowBackIcon fontSize="inherit" />
            </IconButton>
            <Stack spacing={0} sx={{ minWidth: 0 }}>
              <Typography variant="h6" component="h1" noWrap>
                Additional attributes
              </Typography>
              <Skeleton variant="text" width={140} />
            </Stack>
          </Stack>
        )}
        <SectionHeading icon={<LocalOfferOutlinedIcon />}>
          Additional attributes
        </SectionHeading>
        <Typography variant="body2" color="textSecondary">
          Additional information to be saved alongside guest registration. Can
          be optionally asked on the walk-in form, presented on guest's ticket,
          or during check in.
        </Typography>
        <Stack
          spacing={2}
          role="status"
          aria-label="Loading attributes"
          aria-busy="true"
        >
          <Stack
            direction={compact ? "column" : "row"}
            spacing={compact ? 1 : 2}
            sx={{ color: "text.secondary", flexWrap: "wrap" }}
          >
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
              <AssignmentOutlinedIcon fontSize="small" />
              <Typography variant="body2">Ask on walk-in</Typography>
            </Stack>
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
              <ConfirmationNumberOutlinedIcon fontSize="small" />
              <Typography variant="body2">On the ticket</Typography>
            </Stack>
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
              <PersonOutlinedIcon fontSize="small" />
              <Typography variant="body2">At check-in</Typography>
            </Stack>
          </Stack>
          {compact ? (
            <Stack spacing={1}>
              {[0, 1].map((rowIndex) => (
                <Stack
                  key={rowIndex}
                  spacing={1}
                  sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}
                >
                  <AttributeNameSkeleton />
                  <Stack
                    direction="row"
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Stack direction="row" spacing={0.5}>
                      <Skeleton variant="rounded" width={34} height={34} />
                      <Skeleton variant="rounded" width={34} height={34} />
                      <Skeleton variant="rounded" width={34} height={34} />
                    </Stack>
                    <Stack direction="row" spacing={0.5}>
                      <Skeleton variant="circular" width={28} height={28} />
                      <Skeleton variant="circular" width={28} height={28} />
                    </Stack>
                  </Stack>
                </Stack>
              ))}
              <Button
                startIcon={<AddIcon />}
                disabled
                sx={{ justifyContent: "flex-start", width: "100%" }}
              >
                Add an attribute
              </Button>
            </Stack>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Attribute</TableCell>
                  <TableCell sx={markCellSx}>Walk-in</TableCell>
                  <TableCell sx={markCellSx}>Ticket</TableCell>
                  <TableCell sx={markCellSx}>Check-in</TableCell>
                  <TableCell sx={iconCellSx} />
                  <TableCell sx={iconCellSx} />
                </TableRow>
              </TableHead>
              <TableBody>
                {[0, 1].map((rowIndex) => (
                  <TableRow key={rowIndex}>
                    <TableCell sx={{ pl: 0.5, pr: 1.25 }}>
                      <AttributeNameSkeleton />
                    </TableCell>
                    <TableCell sx={markCellSx}>
                      <Skeleton variant="rounded" width={34} height={34} />
                    </TableCell>
                    <TableCell sx={markCellSx}>
                      <Skeleton variant="rounded" width={34} height={34} />
                    </TableCell>
                    <TableCell sx={markCellSx}>
                      <Skeleton variant="rounded" width={34} height={34} />
                    </TableCell>
                    <TableCell sx={iconCellSx}>
                      <Skeleton variant="circular" width={28} height={28} />
                    </TableCell>
                    <TableCell sx={iconCellSx}>
                      <Skeleton variant="circular" width={28} height={28} />
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={6} sx={{ px: 0 }}>
                    <Button
                      startIcon={<AddIcon />}
                      disabled
                      sx={{ justifyContent: "flex-start", width: "100%" }}
                    >
                      Add an attribute
                    </Button>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
          <Button
            variant="contained"
            startIcon={<SaveIcon />}
            disabled
            sx={{ alignSelf: "flex-start" }}
          >
            Save
          </Button>
        </Stack>
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      <PageHeader
        title="Additional attributes"
        subtitle={eventQuery.data?.name}
        onBack={back}
      />
      <SectionHeading icon={<LocalOfferOutlinedIcon />}>
        Additional attributes
      </SectionHeading>
      <Typography variant="body2" color="textSecondary">
        Additional information to be saved alongside guest registration. Can be
        optionally asked on the walk-in form, presented on guest's ticket, or
        during check in.
      </Typography>
      <AttributesForm
        eventId={eventId}
        initial={attributesQuery.data.map(toRow)}
      />
    </Stack>
  );
}

function AttributesForm({
  eventId,
  initial,
}: {
  eventId: string;
  initial: Row[];
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const [rows, setRows] = useState<Row[]>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [focusTicket, setFocusTicket] = useState(0);
  const pendingFocusRef = useRef<string | "add" | null>(null);
  const dialogFocusRef = useRef<string | "add" | null>(null);
  const focusedKeyRef = useRef<string | null>(null);
  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const actionsRefs = useRef(new Map<string, HTMLButtonElement>());
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{
    anchor: HTMLElement;
    key: string;
  } | null>(null);
  const [pendingRemove, setPendingRemove] = useState<Row | null>(null);
  const [live, setLive] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down("sm"));

  const saveMutation = useMutation({
    mutationFn: (payload: AttributeDefinition[]) =>
      saveAttributes(api, eventId, payload),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.attributes(eventId), saved);
      setErrors({});
      setRows(saved.map(toRow));
    },
    onError: (err) =>
      enqueueSnackbar(getErrorMessage(err), { variant: "error" }),
  });
  const saving = saveMutation.isPending;

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    pendingFocusRef.current = null;
    const node =
      target === "add" ? addButtonRef.current : actionsRefs.current.get(target);
    node?.focus();
  }, [focusTicket]);

  useEffect(() => {
    const key = focusedKeyRef.current;
    if (key) inputRefs.current.get(key)?.focus();
  }, [compact]);

  const handleNameFocusChange = (key: string, focused: boolean) => {
    if (focused) focusedKeyRef.current = key;
    else if (focusedKeyRef.current === key) focusedKeyRef.current = null;
  };

  const focusAfter = (target: string | "add") => {
    pendingFocusRef.current = target;
    setFocusTicket((count) => count + 1);
  };

  const clearNameErrors = (key: string) =>
    setErrors((previous) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [rowKey, message] of Object.entries(previous)) {
        if (rowKey === key || message.startsWith(DUPLICATE_ERROR_PREFIX)) {
          changed = true;
          continue;
        }
        next[rowKey] = message;
      }
      return changed ? next : previous;
    });

  const ticketCount = rows.filter((row) => row.showOnTicket).length;
  const checkinCount = rows.filter((row) => row.showAtCheckin).length;
  const menuRow = menu ? rows.find((row) => row.key === menu.key) : undefined;
  const menuIndex = menuRow ? rows.indexOf(menuRow) : -1;

  const rename = (key: string, name: string) => {
    clearNameErrors(key);
    setRows((rows) =>
      rows.map((row) => (row.key === key ? { ...row, name } : row)),
    );
  };

  const trimName = (key: string) =>
    setRows((rows) =>
      rows.map((row) =>
        row.key === key ? { ...row, name: row.name.trim() } : row,
      ),
    );

  const toggle = (
    key: string,
    field: "showOnTicket" | "showAtCheckin" | "askOnWalkIn",
  ) => {
    setRows((previous) => {
      const row = previous.find((item) => item.key === key);
      if (!row) return previous;
      if (
        field !== "askOnWalkIn" &&
        !row[field] &&
        previous.filter((item) => item[field]).length >= MARK_CAP
      ) {
        return previous;
      }
      return previous.map((item) =>
        item.key === key ? { ...item, [field]: !item[field] } : item,
      );
    });
  };

  const move = (key: string, delta: number) => {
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
    const name = rows[index]?.name.trim() || "Attribute";
    setLive(`${name} moved to position ${target + 1} of ${rows.length}.`);
  };

  const add = () => {
    const key = crypto.randomUUID();
    setFocusKey(key);
    setRows((previous) => [
      ...previous,
      {
        key,
        id: null,
        name: "",
        showOnTicket: false,
        showAtCheckin: false,
        askOnWalkIn: false,
      },
    ]);
  };

  const removeRow = (key: string, deferFocus: boolean) => {
    const index = rows.findIndex((row) => row.key === key);
    if (index < 0) return;
    const remaining = rows.filter((row) => row.key !== key);
    const target = remaining[index]?.key ?? remaining[index - 1]?.key ?? "add";
    if (deferFocus) dialogFocusRef.current = target;
    else focusAfter(target);
    setRows((previous) => previous.filter((row) => row.key !== key));
    clearNameErrors(key);
  };

  const requestRemove = (row: Row) => {
    if (row.id) setPendingRemove(row);
    else removeRow(row.key, false);
  };

  const confirmRemove = () => {
    if (!pendingRemove) return;
    removeRow(pendingRemove.key, true);
    setPendingRemove(null);
  };

  const closeRemoveDialog = () => {
    if (pendingRemove) dialogFocusRef.current = pendingRemove.key;
    setPendingRemove(null);
  };

  const handleRemoveDialogExited = () => {
    const target = dialogFocusRef.current;
    dialogFocusRef.current = null;
    if (target) focusAfter(target);
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setRows((previous) => {
      const from = previous.findIndex((row) => row.key === active.id);
      const to = previous.findIndex((row) => row.key === over.id);
      if (from < 0 || to < 0) return previous;
      return arrayMove(previous, from, to);
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = rows.map((row) => ({ ...row, name: row.name.trim() }));
    const nextErrors: Record<string, string> = {};
    const seen = new Set<string>();
    for (const row of trimmed) {
      if (!row.name) {
        nextErrors[row.key] = "Enter a name.";
        continue;
      }
      const folded = row.name.toLowerCase();
      if (seen.has(folded)) {
        nextErrors[row.key] = `${DUPLICATE_ERROR_PREFIX} ${row.name}`;
      } else {
        seen.add(folded);
      }
    }
    setRows(trimmed);
    setErrors(nextErrors);
    const firstInvalid = trimmed.find((row) => nextErrors[row.key]);
    if (firstInvalid) {
      inputRefs.current.get(firstInvalid.key)?.focus();
      return;
    }
    saveMutation.mutate(toPayload(trimmed));
  };

  const attributeRows = rows.map((row, index) => (
    <AttributeRow
      key={row.key}
      row={row}
      compact={compact}
      disabled={saving}
      error={errors[row.key]}
      autoFocus={row.key === focusKey}
      ticketLocked={!row.showOnTicket && ticketCount >= MARK_CAP}
      checkinLocked={!row.showAtCheckin && checkinCount >= MARK_CAP}
      onRename={rename}
      onTrimName={trimName}
      onNameFocusChange={handleNameFocusChange}
      onToggle={toggle}
      onMove={move}
      onOpenMenu={(anchor) => setMenu({ anchor, key: row.key })}
      setInputRef={(node) => {
        if (node) inputRefs.current.set(row.key, node);
        else inputRefs.current.delete(row.key);
      }}
      setActionsRef={(node) => {
        if (node) actionsRefs.current.set(row.key, node);
        else actionsRefs.current.delete(row.key);
      }}
      first={index === 0}
      last={index === rows.length - 1}
    />
  ));
  const addButton = (
    <Button
      ref={addButtonRef}
      startIcon={<AddIcon />}
      onClick={add}
      disabled={saving}
      sx={{ justifyContent: "flex-start", width: "100%" }}
    >
      Add an attribute
    </Button>
  );

  return (
    <Stack component="form" spacing={2} onSubmit={handleSubmit} noValidate>
      <Stack
        direction={compact ? "column" : "row"}
        spacing={compact ? 1 : 2}
        sx={{ color: "text.secondary", flexWrap: "wrap" }}
      >
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          <AssignmentOutlinedIcon fontSize="small" />
          <Typography variant="body2">Ask on walk-in</Typography>
        </Stack>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          <ConfirmationNumberOutlinedIcon fontSize="small" />
          <Typography variant="body2">
            On the ticket ({ticketCount}/{MARK_CAP})
          </Typography>
        </Stack>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          <PersonOutlinedIcon fontSize="small" />
          <Typography variant="body2">
            At check-in ({checkinCount}/{MARK_CAP})
          </Typography>
        </Stack>
      </Stack>
      <Typography variant="body2" aria-live="polite" sx={visuallyHidden}>
        {live}
      </Typography>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[verticalOnly]}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              "To move an attribute, focus its reorder button and press the up or down arrow.",
          },
        }}
        onDragEnd={onDragEnd}
      >
        {compact ? (
          <Stack spacing={1}>
            <SortableContext
              items={rows.map((row) => row.key)}
              strategy={verticalListSortingStrategy}
            >
              {attributeRows}
            </SortableContext>
            {addButton}
          </Stack>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Attribute</TableCell>
                <TableCell sx={markCellSx}>Walk-in</TableCell>
                <TableCell sx={markCellSx}>Ticket</TableCell>
                <TableCell sx={markCellSx}>Check-in</TableCell>
                <TableCell sx={iconCellSx} />
                <TableCell sx={iconCellSx} />
              </TableRow>
            </TableHead>
            <TableBody>
              <SortableContext
                items={rows.map((row) => row.key)}
                strategy={verticalListSortingStrategy}
              >
                {attributeRows}
              </SortableContext>
              <TableRow>
                <TableCell colSpan={6} sx={{ px: 0 }}>
                  {addButton}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        )}
      </DndContext>
      <Button
        type="submit"
        variant="contained"
        startIcon={<SaveIcon />}
        loading={saveMutation.isPending}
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
          disabled={menuIndex <= 0}
          onClick={() => {
            if (menuRow) move(menuRow.key, -1);
            setMenu(null);
          }}
        >
          Move up
        </MenuItem>
        <MenuItem
          disabled={menuIndex < 0 || menuIndex >= rows.length - 1}
          onClick={() => {
            if (menuRow) move(menuRow.key, 1);
            setMenu(null);
          }}
        >
          Move down
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (menuRow) requestRemove(menuRow);
            setMenu(null);
          }}
        >
          Remove
        </MenuItem>
      </Menu>
      <Dialog
        open={pendingRemove != null}
        onClose={closeRemoveDialog}
        onTransitionExited={handleRemoveDialogExited}
        disableRestoreFocus
      >
        <DialogTitle>Remove this attribute?</DialogTitle>
        <DialogContent>
          <Typography>
            {pendingRemove?.name} is removed when you save, and the values
            stored for every guest are deleted.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRemoveDialog}>Cancel</Button>
          <Button color="error" onClick={confirmRemove}>
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

/** Outlined small-field shape with its label, value shimmering. */
function AttributeNameSkeleton() {
  return (
    <Box
      sx={{
        position: "relative",
        height: 40,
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
        Name
      </Typography>
      <Skeleton variant="text" sx={{ width: "55%" }} />
    </Box>
  );
}

const markCellSx = {
  width: "1%",
  minWidth: 60,
  whiteSpace: "nowrap",
  px: 0.5,
  textAlign: "center",
} as const;
const iconCellSx = { width: "1%", whiteSpace: "nowrap", px: 0.5 } as const;

function AttributeRow({
  row,
  compact,
  disabled,
  error,
  autoFocus,
  ticketLocked,
  checkinLocked,
  onRename,
  onTrimName,
  onNameFocusChange,
  onToggle,
  onMove,
  onOpenMenu,
  setInputRef,
  setActionsRef,
  first,
  last,
}: {
  row: Row;
  compact: boolean;
  disabled: boolean;
  error?: string;
  autoFocus: boolean;
  ticketLocked: boolean;
  checkinLocked: boolean;
  onRename: (key: string, name: string) => void;
  onTrimName: (key: string) => void;
  onNameFocusChange: (key: string, focused: boolean) => void;
  onToggle: (
    key: string,
    field: "showOnTicket" | "showAtCheckin" | "askOnWalkIn",
  ) => void;
  onMove: (key: string, delta: number) => void;
  onOpenMenu: (anchor: HTMLElement) => void;
  setInputRef: (node: HTMLInputElement | null) => void;
  setActionsRef: (node: HTMLButtonElement | null) => void;
  first: boolean;
  last: boolean;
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
  const name = row.name.trim() || "attribute";
  const dragStyle = {
    transform: transform
      ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
      : undefined,
    transition,
  };
  const draggingSx = isDragging
    ? { bgcolor: "background.paper", position: "relative", zIndex: 1 }
    : undefined;
  const nameField = (
    <TextField
      value={row.name}
      placeholder="Name"
      size="small"
      fullWidth
      autoFocus={autoFocus}
      disabled={disabled}
      error={Boolean(error)}
      helperText={error}
      inputRef={setInputRef}
      onChange={(event) => onRename(row.key, event.target.value)}
      onFocus={() => onNameFocusChange(row.key, true)}
      onBlur={() => {
        onNameFocusChange(row.key, false);
        onTrimName(row.key);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
      slotProps={{
        htmlInput: { maxLength: 40, "aria-label": "Attribute name" },
      }}
    />
  );
  const walkinToggle = (
    <ToggleButton
      value="walkin"
      size="small"
      selected={row.askOnWalkIn}
      color="primary"
      disabled={disabled}
      aria-label={`${name} ${row.askOnWalkIn ? "asked" : "not asked"} on the walk-in form`}
      onChange={() => onToggle(row.key, "askOnWalkIn")}
      sx={toggleSx}
    >
      <AssignmentOutlinedIcon />
    </ToggleButton>
  );
  const ticketToggle = (
    <ToggleButton
      value="ticket"
      size="small"
      selected={row.showOnTicket}
      color="primary"
      disabled={disabled || ticketLocked}
      aria-label={
        ticketLocked
          ? `${name} cannot show on the ticket; ${MARK_CAP} already do`
          : `${name} ${row.showOnTicket ? "shown" : "hidden"} on the ticket`
      }
      onChange={() => onToggle(row.key, "showOnTicket")}
      sx={toggleSx}
    >
      <ConfirmationNumberOutlinedIcon />
    </ToggleButton>
  );
  const checkinToggle = (
    <ToggleButton
      value="checkin"
      size="small"
      selected={row.showAtCheckin}
      color="primary"
      disabled={disabled || checkinLocked}
      aria-label={
        checkinLocked
          ? `${name} cannot show at check-in; ${MARK_CAP} already do`
          : `${name} ${row.showAtCheckin ? "shown" : "hidden"} at check-in`
      }
      onChange={() => onToggle(row.key, "showAtCheckin")}
      sx={toggleSx}
    >
      <PersonOutlinedIcon />
    </ToggleButton>
  );
  const dragHandle = (
    <IconButton
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      size="small"
      disabled={disabled}
      aria-label={`Reorder ${name}`}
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
  );
  const menuButton = (
    <IconButton
      ref={setActionsRef}
      size="small"
      disabled={disabled}
      aria-label={`Actions for ${name}`}
      onClick={(event) => onOpenMenu(event.currentTarget)}
    >
      <MoreVertIcon />
    </IconButton>
  );

  if (compact) {
    return (
      <Stack
        ref={setNodeRef}
        style={dragStyle}
        spacing={1}
        sx={{
          py: 1,
          borderBottom: 1,
          borderColor: "divider",
          ...draggingSx,
        }}
      >
        {nameField}
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between" }}
        >
          <Stack direction="row" spacing={0.5}>
            {walkinToggle}
            {ticketToggle}
            {checkinToggle}
          </Stack>
          <Stack direction="row" spacing={0.5}>
            {dragHandle}
            {menuButton}
          </Stack>
        </Stack>
      </Stack>
    );
  }

  return (
    <TableRow ref={setNodeRef} style={dragStyle} sx={draggingSx}>
      <TableCell sx={{ pl: 0.5, pr: 1.25 }}>{nameField}</TableCell>
      <TableCell sx={markCellSx}>{walkinToggle}</TableCell>
      <TableCell sx={markCellSx}>{ticketToggle}</TableCell>
      <TableCell sx={markCellSx}>{checkinToggle}</TableCell>
      <TableCell sx={iconCellSx}>{dragHandle}</TableCell>
      <TableCell sx={iconCellSx}>{menuButton}</TableCell>
    </TableRow>
  );
}

const toggleSx = {
  "&.Mui-selected": {
    bgcolor: "primary.main",
    color: "primary.contrastText",
    "&:hover": { bgcolor: "primary.dark" },
  },
} as const;
