import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createTheme, CssBaseline, ThemeProvider } from "@mui/material";
import { RouterProvider } from "@tanstack/react-router";
import "@fontsource/roboto/300.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";
import "./assets/fonts/Reglo/reglo.css";
import { isInstalled } from "./installEvent";
import { appPath } from "./appPath";
import { SnackbarProvider } from "notistack";
import { registerSW } from "virtual:pwa-register";
import SessionAuthProvider from "./providers/SessionAuthProvider";
import SystemClockProvider from "./providers/SystemClockProvider";
import BootHost from "./components/boot";
import SnackbarAlert from "./components/SnackbarAlert";
import UpdatePrompt, {
  dismissUpdating,
  showUpdatePrompt,
  showUpdating,
} from "./components/UpdatePrompt";
import { applyUpdateWhenIdle } from "./utils/updateGate";
import { router } from "./router";

const COMPANION_DEVICE_PATH = /^\/companion\/events\/[^/]+\/(kiosk|scanner)$/;
const UPDATE_CHECK_MS = 15 * 60_000;
const PRELOAD_RELOAD_KEY = "inqress-preload-reload";
const PRELOAD_RELOAD_WINDOW_MS = 10_000;

// A missing chunk after a deploy: reload once, not in a loop while it stays missing.
window.addEventListener("vite:preloadError", () => {
  const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) ?? 0);
  if (Date.now() - last <= PRELOAD_RELOAD_WINDOW_MS) return;
  sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  window.location.reload();
});

const theme = createTheme({
  cssVariables: true,
  palette: {
    primary: {
      main: "#01579b",
    },
    secondary: {
      main: "#fdd835",
    },
  },
  components: {
    MuiTextField: { defaultProps: { variant: "outlined" } },
    // The paper carries tabIndex={-1} so the focus trap can reach it. A press
    // focuses it, and the browser then paints its outline. Same declaration
    // MUI already puts on the dialog container.
    MuiDialog: {
      styleOverrides: {
        paper: {
          outline: 0,
          "&.MuiDialog-paperFullScreen": {
            paddingBottom: "env(safe-area-inset-bottom, 0px)",
          },
        },
      },
    },
  },
});

function watchForUpdates(
  getRegistration: () => ServiceWorkerRegistration | undefined,
) {
  const handleVisibility = () => {
    if (document.visibilityState !== "visible") return;
    if (isInstalled()) void getRegistration()?.update();
  };
  document.addEventListener("visibilitychange", handleVisibility);
}

function registerAppWorker() {
  if (window.location.pathname.startsWith("/walk-in/")) return;
  let swRegistration: ServiceWorkerRegistration | undefined;
  // Checked at decision time, not registration: SPA navigation changes the
  // page without re-registering, and a pending idle update may fire later.
  const onCompanionDevice = () =>
    COMPANION_DEVICE_PATH.test(window.location.pathname);
  const updateSW = registerSW({
    onNeedRefresh() {
      if (onCompanionDevice()) {
        showUpdating();
        applyUpdateWhenIdle(() => {
          if (onCompanionDevice()) {
            void updateSW(true);
          } else {
            dismissUpdating();
            showUpdatePrompt(updateSW);
          }
        });
      } else {
        showUpdatePrompt(updateSW);
      }
    },
    onRegisteredSW(_swScriptUrl, registration) {
      swRegistration = registration;
    },
  });
  watchForUpdates(() => swRegistration);
  // A kiosk display is never hidden, so the visibility check may never run.
  window.setInterval(() => {
    if (onCompanionDevice()) void swRegistration?.update();
  }, UPDATE_CHECK_MS);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <SnackbarProvider
        maxSnack={6}
        autoHideDuration={10000}
        Components={{
          default: SnackbarAlert,
          success: SnackbarAlert,
          error: SnackbarAlert,
          warning: SnackbarAlert,
          info: SnackbarAlert,
        }}
      >
        <UpdatePrompt />
        <BootHost>
          <SessionAuthProvider>
            <SystemClockProvider>
              <RouterProvider router={router} />
            </SystemClockProvider>
          </SessionAuthProvider>
        </BootHost>
      </SnackbarProvider>
    </ThemeProvider>
  </StrictMode>,
);

function handleWorkerMessage(event: MessageEvent) {
  const data = event.data as { type?: unknown; to?: unknown } | null;
  if (data?.type !== "inqress-navigate") return;
  const to = appPath(data.to);
  if (!to) return;
  router.history.push(to);
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", handleWorkerMessage);
}

registerAppWorker();
