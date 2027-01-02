import { useEffect } from "react";
import {
  Button,
  CircularProgress,
  type SxProps,
  type Theme,
} from "@mui/material";
import BrowserUpdatedIcon from "@mui/icons-material/BrowserUpdated";
import { useSnackbar, type SnackbarKey } from "notistack";

type EnqueueSnackbar = ReturnType<typeof useSnackbar>["enqueueSnackbar"];
type UpdateSW = (reloadPage?: boolean) => Promise<void>;
type DismissSnackbar = (key: SnackbarKey) => void;

let enqueue: EnqueueSnackbar | null = null;
let dismissSnackbar: DismissSnackbar | null = null;
let pendingUpdate: UpdateSW | null = null;
let updatingKey: SnackbarKey | null = null;

const snackbarSx: SxProps<Theme> = {
  "&&": {
    backgroundColor: (theme) => theme.vars?.palette.SnackbarContent.bg,
    color: (theme) => theme.vars?.palette.SnackbarContent.color,
  },
};

// Companion devices auto-apply: a spinner instead of the Update/later prompt.
// eslint-disable-next-line react-refresh/only-export-components
export function showUpdating() {
  if (!enqueue) return;
  const options = {
    persist: true,
    preventDuplicate: true,
    icon: <CircularProgress size={20} color="inherit" />,
    sx: snackbarSx,
  };
  updatingKey = enqueue("Updating…", options);
}

// eslint-disable-next-line react-refresh/only-export-components
export function dismissUpdating() {
  if (updatingKey !== null) dismissSnackbar?.(updatingKey);
  updatingKey = null;
}

function enqueueUpdatePrompt(
  updateSW: UpdateSW,
  notify: EnqueueSnackbar,
  dismiss: DismissSnackbar,
) {
  const sx: SxProps<Theme> = {
    ...snackbarSx,
    flexWrap: "wrap",
    alignItems: "center",
    "& .MuiAlert-action": {
      flexBasis: "100%",
      justifyContent: "flex-end",
      marginLeft: 0,
      paddingLeft: 0,
      paddingTop: 0,
    },
  };
  const options = {
    persist: true,
    preventDuplicate: true,
    icon: <BrowserUpdatedIcon fontSize="inherit" />,
    sx,
    action: (id: SnackbarKey) => (
      <>
        <Button
          color="inherit"
          size="small"
          sx={{ textTransform: "none" }}
          onClick={() => void updateSW(true)}
        >
          Update
        </Button>
        <Button
          color="inherit"
          size="small"
          sx={{ textTransform: "none" }}
          onClick={() => dismiss(id)}
        >
          I'll do it later
        </Button>
      </>
    ),
  };
  notify("New version available", options);
}

// eslint-disable-next-line react-refresh/only-export-components
export function showUpdatePrompt(updateSW: UpdateSW) {
  if (!enqueue || !dismissSnackbar) {
    pendingUpdate = updateSW;
    return;
  }
  enqueueUpdatePrompt(updateSW, enqueue, dismissSnackbar);
}

export default function UpdatePrompt() {
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();

  useEffect(() => {
    enqueue = enqueueSnackbar;
    dismissSnackbar = closeSnackbar;
    if (pendingUpdate) {
      const updateSW = pendingUpdate;
      pendingUpdate = null;
      enqueueUpdatePrompt(updateSW, enqueueSnackbar, closeSnackbar);
    }
    return () => {
      enqueue = null;
      dismissSnackbar = null;
    };
  }, [enqueueSnackbar, closeSnackbar]);

  return null;
}
