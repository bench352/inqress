import { List, ListItemButton, ListItemText } from "@mui/material";
import AppDialog from "@/components/AppDialog";
import type { EventSession } from "@/api/events";

interface Props {
  open: boolean;
  sessions: EventSession[];
  activeSessionId: string | null;
  onClose: () => void;
  onSelect: (sessionId: string) => void;
}

export default function SessionPickerDialog({
  open,
  sessions,
  activeSessionId,
  onClose,
  onSelect,
}: Props) {
  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="Switch active session"
      maxWidth="xs"
      contentSx={{ p: 0 }}
    >
      <List disablePadding>
        {sessions.map((session) => (
          <ListItemButton
            key={session.id}
            selected={session.id === activeSessionId}
            aria-current={session.id === activeSessionId ? "true" : undefined}
            onClick={() => onSelect(session.id)}
          >
            <ListItemText primary={session.name} secondary={session.date} />
          </ListItemButton>
        ))}
      </List>
    </AppDialog>
  );
}
