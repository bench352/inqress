import type { PropsWithChildren } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppBar,
  Box,
  Container,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
} from "@mui/material";
import {
  Event as EventIcon,
  Logout as LogoutIcon,
  Menu as MenuIcon,
  Settings as SettingsIcon,
} from "@mui/icons-material";
import {
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
} from "@tanstack/react-router";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { useSnackbar } from "notistack";
import { useAuth } from "../providers/useAuth";
import { redirectToLogin } from "../providers/redirectToLogin";
import QueryClientProvider from "../providers/QueryClientProvider";
import AppInfoProvider from "../providers/AppInfoProvider";
import { useThemeColor } from "../hooks/useThemeColor";
import { themeColor } from "../themeColor";
import InstallPrompt from "../components/InstallPrompt";
import { ShellScrollContext } from "../providers/useShellScroll";

const DRAWER_WIDTH = 240;

/** Admin-only app context. Lives here so companion pages never download it. */
function AdminProviders({ children }: PropsWithChildren) {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <QueryClientProvider>
        <AppInfoProvider>{children}</AppInfoProvider>
      </QueryClientProvider>
    </LocalizationProvider>
  );
}

function DrawerContent({
  clearAppBar = false,
  onNavigated,
}: {
  clearAppBar?: boolean;
  onNavigated?: () => void;
}) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const pathname = useLocation({ select: (l) => l.pathname });

  const handleLogout = async () => {
    const signedOut = await logout();
    if (!signedOut) {
      enqueueSnackbar(
        "Could not sign out — the server did not confirm. Try again.",
        { variant: "error" },
      );
    }
  };

  return (
    <Box>
      {clearAppBar && <Toolbar />}
      <List>
        <ListItemButton
          selected={
            pathname === "/admin" || pathname.startsWith("/admin/events")
          }
          onClick={() => {
            navigate({ to: "/admin" });
            onNavigated?.();
          }}
        >
          <ListItemIcon>
            <EventIcon />
          </ListItemIcon>
          <ListItemText primary="Events" />
        </ListItemButton>
      </List>
      <Divider />

      <List>
        <ListItemButton
          selected={pathname.startsWith("/admin/settings")}
          onClick={() => {
            navigate({ to: "/admin/settings" });
            onNavigated?.();
          }}
        >
          <ListItemIcon>
            <SettingsIcon />
          </ListItemIcon>
          <ListItemText primary="Settings" />
        </ListItemButton>
        <ListItemButton onClick={handleLogout}>
          <ListItemIcon>
            <LogoutIcon />
          </ListItemIcon>
          <ListItemText primary="Logout" />
        </ListItemButton>
      </List>
    </Box>
  );
}

export default function AppShell() {
  useThemeColor(themeColor.admin);
  const { isAuthenticated } = useAuth();
  const matches = useMatches();
  const pathname = useLocation({ select: (l) => l.pathname });
  const mainRef = useRef<HTMLElement | null>(null);
  const [mainMounted, setMainMounted] = useState(false);
  const setMainRef = useCallback((el: HTMLElement | null) => {
    mainRef.current = el;
    setMainMounted(el !== null);
  }, []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const fullWidth = useMemo(
    () => matches.some((m) => m.staticData?.fullWidth),
    [matches],
  );

  useEffect(() => {
    if (!isAuthenticated) {
      redirectToLogin(`${window.location.pathname}${window.location.search}`);
    }
  }, [isAuthenticated]);

  // Dialogs and the temporary drawer lock body scroll; mirror that onto main.
  // Keyed on mainMounted: main mounts after the auth check once AppInfoProvider's
  // loading gate clears, so an isAuthenticated-keyed effect would run too early.
  useEffect(() => {
    const main = mainRef.current;
    if (!mainMounted || !main) return;
    const sync = () => {
      if (document.body.style.overflow === "hidden") {
        main.style.overflow = "hidden";
      } else {
        main.style.removeProperty("overflow");
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["style"],
    });
    return () => {
      observer.disconnect();
      main.style.removeProperty("overflow");
    };
  }, [mainMounted]);

  useLayoutEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname, mainMounted]);

  if (!isAuthenticated) {
    return null;
  }

  return (
    <ShellScrollContext.Provider value={mainRef}>
      <AdminProviders>
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            height: "100dvh",
            overflow: "hidden",
          }}
        >
          <AppBar
            position="fixed"
            sx={{ zIndex: (theme) => theme.zIndex.drawer + 1 }}
          >
            <Toolbar>
              <IconButton
                color="inherit"
                edge="start"
                aria-label="Open navigation"
                onClick={() => setMobileOpen(!mobileOpen)}
                sx={{ mr: 2, display: { md: "none" } }}
              >
                <MenuIcon />
              </IconButton>
              <Typography
                variant="h6"
                noWrap
                component="div"
                sx={{ flexGrow: 1, minWidth: 0 }}
              >
                InQRess
              </Typography>
              <InstallPrompt variant="text" color="inherit" />
            </Toolbar>
          </AppBar>
          <Toolbar />
          <Box sx={{ display: "flex", flex: 1, minHeight: 0 }}>
            <Drawer
              variant="permanent"
              sx={{
                width: DRAWER_WIDTH,
                flexShrink: 0,
                display: { xs: "none", md: "block" },
                "& .MuiDrawer-paper": {
                  position: "relative",
                  width: DRAWER_WIDTH,
                  height: "100%",
                  boxSizing: "border-box",
                },
              }}
            >
              <DrawerContent />
            </Drawer>
            <Drawer
              variant="temporary"
              open={mobileOpen}
              onClose={() => setMobileOpen(false)}
              ModalProps={{ keepMounted: true }}
              sx={{
                display: { xs: "block", md: "none" },
                "& .MuiDrawer-paper": {
                  width: DRAWER_WIDTH,
                  boxSizing: "border-box",
                },
              }}
            >
              <DrawerContent
                clearAppBar
                onNavigated={() => setMobileOpen(false)}
              />
            </Drawer>
            <Box
              component="main"
              ref={setMainRef}
              tabIndex={-1}
              sx={{
                flexGrow: 1,
                minWidth: 0,
                minHeight: 0,
                overflow: "auto",
                scrollbarGutter: "stable",
                // Focused programmatically for keyboard scrolling; it is not a
                // tab stop, so the focus ring is noise.
                outline: "none",
                pt: fullWidth ? 0 : { xs: 2, sm: 3 },
                px: fullWidth ? 0 : { xs: 2, sm: 3 },
                pb: fullWidth
                  ? "env(safe-area-inset-bottom, 0px)"
                  : {
                      xs: "calc(16px + env(safe-area-inset-bottom, 0px))",
                      sm: "calc(24px + env(safe-area-inset-bottom, 0px))",
                    },
                width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
              }}
            >
              {fullWidth ? (
                <Outlet />
              ) : (
                <Container maxWidth="md" disableGutters>
                  <Outlet />
                </Container>
              )}
            </Box>
          </Box>
        </Box>
      </AdminProviders>
    </ShellScrollContext.Provider>
  );
}
