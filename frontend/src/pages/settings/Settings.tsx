import { useEffect, useRef, useState } from "react";
import {
  Alert,
  AlertTitle,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Switch,
  Typography,
} from "@mui/material";
import BusinessIcon from "@mui/icons-material/Business";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import LabelIcon from "@mui/icons-material/Label";
import DriveFileRenameOutlineIcon from "@mui/icons-material/DriveFileRenameOutline";
import EmailIcon from "@mui/icons-material/Email";
import GitHubIcon from "@mui/icons-material/GitHub";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import NotificationsOutlinedIcon from "@mui/icons-material/NotificationsOutlined";
import { getErrorMessage, useApi } from "@/api";
import { subscribePush, unsubscribePush } from "@/api/push";
import { useAppInfo } from "@/providers/useAppInfo";
import { isInstalled, isIos } from "@/installEvent";
import { applicationServerKey } from "@/pushKey";
import SectionHeading from "@/components/SectionHeading";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import CallToActionOutlinedIcon from "@mui/icons-material/CallToActionOutlined";
import LicenseDialog from "./components/LicenseDialog";
import { useSnackbar } from "notistack";

export default function Settings() {
  useDocumentTitle("Settings");
  const {
    orgName,
    fromHeader,
    fromError,
    emailFooterEnabled,
    emailConfigured,
    appVersion,
    pushPublicKey,
  } = useAppInfo();
  const api = useApi();
  const { enqueueSnackbar } = useSnackbar();
  const [licenseDialogOpen, setLicenseDialogOpen] = useState(false);
  const [pushChecked, setPushChecked] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const touchedPush = useRef(false);

  const pushSupported =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  const pushNeedsInstall = isIos() && !isInstalled();
  const pushInstallNote = " (May require installing InQRess as an app)";
  let pushDescription =
    "Receive notification for anything that needs your attention.";
  if (pushNeedsInstall) {
    pushDescription += pushInstallNote;
  } else if (!pushSupported) {
    pushDescription = "Unsupported on this browser.";
  } else if (!pushPublicKey) {
    pushDescription =
      "Push is temporarily unavailable. Reload the page to try again.";
  } else if (Notification.permission === "denied") {
    pushDescription =
      "Notifications are blocked for this site. Allow them in the browser settings, then reload.";
  }
  const pushBlocked =
    pushNeedsInstall ||
    !pushSupported ||
    !pushPublicKey ||
    Notification.permission === "denied";

  useEffect(() => {
    if (!pushSupported) return;
    let cancelled = false;
    void navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        if (!cancelled && !touchedPush.current) {
          setPushChecked(subscription !== null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pushSupported]);

  const onPushChange = async (checked: boolean) => {
    touchedPush.current = true;
    setPushBusy(true);
    try {
      if (checked) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setPushChecked(false);
          return;
        }
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey(pushPublicKey),
        });
        try {
          const { endpoint, keys } = subscription.toJSON();
          if (!endpoint || !keys?.p256dh || !keys.auth) {
            throw new Error("Push subscription is missing its keys");
          }
          await subscribePush(api, {
            endpoint,
            keys: { p256dh: keys.p256dh, auth: keys.auth },
          });
        } catch (err) {
          await subscription.unsubscribe().catch(() => {});
          throw err;
        }
        setPushChecked(true);
      } else {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          setPushChecked(false);
          return;
        }
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await unsubscribePush(api, endpoint);
        setPushChecked(false);
      }
    } catch (err) {
      enqueueSnackbar(getErrorMessage(err), { variant: "error" });
      if (!checked) setPushChecked(false);
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <>
      <Typography variant="h4" component="h1" sx={{ mb: 2 }}>
        Settings
      </Typography>

      <SectionHeading icon={<BusinessIcon />}>Organization</SectionHeading>
      <Typography variant="body1" color="textSecondary">
        Ask your system administrator to change these details.
      </Typography>
      <List dense disablePadding sx={{ pt: 1, mb: 2 }}>
        <ListItem disableGutters>
          <ListItemIcon>
            <DriveFileRenameOutlineIcon />
          </ListItemIcon>
          <ListItemText primary="Name" secondary={orgName} />
        </ListItem>
        <ListItem disableGutters>
          <ListItemIcon>
            <EmailIcon />
          </ListItemIcon>
          <ListItemText
            primary="Email sender"
            secondary={fromError ?? fromHeader}
            slotProps={{
              secondary: { color: fromError ? "error" : "textSecondary" },
            }}
          />
        </ListItem>
        <ListItem disableGutters>
          <ListItemIcon>
            <CallToActionOutlinedIcon />
          </ListItemIcon>
          <ListItemText
            primary="InQRess email footer"
            secondary={
              emailFooterEnabled
                ? 'Enabled. Email sent would show "This email was sent automatically by InQRess, an open-source QR ticketing system."'
                : "Disabled. Only message template content is sent."
            }
          />
        </ListItem>
      </List>

      {!emailConfigured && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <AlertTitle>Email account is not configured</AlertTitle>
          Email ticket delivery will not be available
        </Alert>
      )}

      <SectionHeading icon={<NotificationsOutlinedIcon />}>
        Notifications
      </SectionHeading>
      <List dense disablePadding sx={{ pt: 1, mb: 2 }}>
        <ListItem disableGutters>
          <ListItemIcon>
            <NotificationsOutlinedIcon />
          </ListItemIcon>
          <ListItemText
            primary="Push notifications on this device"
            secondary={pushDescription}
            slotProps={{ primary: { id: "push-switch-label" } }}
          />
          <Switch
            checked={pushChecked}
            disabled={pushBusy || pushBlocked}
            onChange={(event) => void onPushChange(event.target.checked)}
            slotProps={{
              input: { "aria-labelledby": "push-switch-label" },
            }}
          />
        </ListItem>
      </List>

      <SectionHeading icon={<InfoOutlinedIcon />}>About InQRess</SectionHeading>
      <List dense disablePadding sx={{ pt: 1 }}>
        <ListItem disableGutters>
          <ListItemIcon>
            <LabelIcon />
          </ListItemIcon>
          <ListItemText primary="Version" secondary={appVersion} />
        </ListItem>
        <ListItemButton
          disableGutters
          onClick={() => setLicenseDialogOpen(true)}
        >
          <ListItemIcon>
            <DescriptionOutlinedIcon />
          </ListItemIcon>
          <ListItemText primary="License" secondary="MIT License" />
        </ListItemButton>
        <ListItemButton
          disableGutters
          onClick={() =>
            window.open(
              "https://github.com/bench352/inqress",
              "_blank",
              "noopener,noreferrer",
            )
          }
        >
          <ListItemIcon>
            <GitHubIcon />
          </ListItemIcon>
          <ListItemText
            primary="GitHub repository"
            secondary="Star it or report an issue"
          />
        </ListItemButton>
      </List>

      <LicenseDialog
        open={licenseDialogOpen}
        onClose={() => setLicenseDialogOpen(false)}
      />
    </>
  );
}
