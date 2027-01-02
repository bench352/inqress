import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Dialog, ThemeProvider, Typography } from "@mui/material";
import { useThemeColor } from "@/hooks/useThemeColor";
import { themeColor } from "@/themeColor";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { setUpdateBusy } from "@/utils/updateGate";
import EmptyState from "@/components/EmptyState";

import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useParams } from "@tanstack/react-router";
import { useCompanionApi } from "@/api";
import { useBootHold } from "@/components/bootHold";
import successSound from "@/assets/soundEffects/KioskCheckInSuccess.aac";
import failSound from "@/assets/soundEffects/KioskCheckInFailed.aac";
import confirmSound from "@/assets/soundEffects/KioskNeedConfirmation.aac";
import lowBatterySound from "@/assets/soundEffects/CompanionBatteryLow.aac";
import sessionSwitchedSound from "@/assets/soundEffects/CompanionSessionSwitched.aac";
import ringForHelpSound from "@/assets/soundEffects/KioskRingForHelp.aac";
import CoverScreen from "./kiosk/CoverScreen";
import ScanNotice from "./kiosk/ScanNotice";
import {
  RingForHelpButton,
  RingForHelpNotice,
  RingForHelpScreen,
} from "./kiosk/RingForHelp";
import { playSound, stopSound, useSounds } from "./sounds";
import KioskPhoneDialog from "./kiosk/KioskPhoneDialog";
import KioskEmailDialog from "./kiosk/KioskEmailDialog";
import AssistedConfirmationDialog from "./kiosk/AssistedConfirmationDialog";
import CheckinResultDisplay from "./kiosk/CheckinResultDisplay";
import WalkInPanel from "./kiosk/WalkInPanel";
import WalkInWait from "./kiosk/WalkInWait";
import {
  isSuccessDetail,
  type CheckinResponse,
  type WalkInGuest,
} from "./kiosk/types";
import useClearAdminSession from "./useClearAdminSession";
import { LowBatteryAlert } from "./BatteryIndicator";
import SessionChangeAlert from "./SessionChangeAlert";
import useBattery, { batteryAlertOpen } from "./useBattery";
import { KIOSK_DISABLED_SX, useKioskTheme } from "./kiosk/kioskStyles";
import KioskDisabledScreen from "./kiosk/KioskDisabledScreen";
import KioskStatusLine from "./kiosk/KioskStatusLine";
import {
  FADE_OUT_MS,
  KioskScreenTransition,
  SLIDE_OUT_MS,
} from "./kiosk/KioskScreenTransition";
import { useKioskResources } from "./kiosk/useKioskResources";
import FullscreenPrompt from "./FullscreenPrompt";
import useWakeLock from "./useWakeLock";
import {
  useKioskStream,
  type DialogKind,
  type Display,
  type NoticeState,
  type PendingConfirm,
  type ScanResultState,
  type StreamStatus,
} from "./kiosk/useKioskStream";

const KIOSK_SOUNDS = [
  successSound,
  failSound,
  confirmSound,
  lowBatterySound,
  sessionSwitchedSound,
  ringForHelpSound,
];
const RING_SCREEN_MS = 30_000;
const RING_QUIET_MS = 15_000;
const RING_START_TIMEOUT_MS = 10_000;
// Weights must match the @font-face rules imported by the app, or the face is
// not loaded.
const KIOSK_FONTS = [
  '400 16px "Roboto Condensed"',
  '700 16px "Roboto Condensed"',
  '500 16px "Roboto"',
  '700 16px "Roboto"',
] as const;

export default function CompanionKiosk() {
  useThemeColor(themeColor.light);
  useDocumentTitle("Kiosk");
  useWakeLock();
  const { eventId } = useParams({ strict: false }) as { eventId: string };
  const api = useCompanionApi();
  const [unpaired, setUnpaired] = useState(false);
  const [dialog, setDialog] = useState<DialogKind>(null);
  // Kept mounted while the option's slide-out plays.
  const [dialogShown, setDialogShown] = useState<DialogKind>(null);
  if (dialog !== null && dialogShown !== dialog) setDialogShown(dialog);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [waitingGuest, setWaitingGuest] = useState<WalkInGuest | null>(null);
  const [scanResult, setScanResult] = useState<ScanResultState | null>(null);
  // A scan result shown beside an open dialog instead of over it.
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>("connecting");
  const [fontsReady, setFontsReady] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null,
  );
  // Remounts the confirm dialog so its clock, screen, and chime start over for
  // each request, even for the same guest.
  const [confirmSeq, setConfirmSeq] = useState(0);
  const [sessionAlert, setSessionAlert] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [sessionAlertOpen, setSessionAlertOpen] = useState(false);
  const [ringForHelpOpen, setRingForHelpOpen] = useState(false);
  const [ringForHelpPending, setRingForHelpPending] = useState(false);
  const [ringForHelpCancelling, setRingForHelpCancelling] = useState(false);
  const [ringNotice, setRingNotice] = useState<{
    seq: number;
    kind: "quiet" | "failed";
  } | null>(null);
  const handleUnpaired = useCallback(() => {
    setUnpaired(true);
  }, []);
  const handleSessionChanged = useCallback((id: string, name: string) => {
    setSessionAlert({ id, name });
    setSessionAlertOpen(true);
  }, []);
  const closeSessionAlert = useCallback(() => setSessionAlertOpen(false), []);
  const {
    display,
    setDisplay,
    displayReady,
    accentColor,
    accentReady,
    coverUrl,
    coverReady,
    waitingImageUrl,
    waitingImageReady,
    phoneCountryCodes,
    phoneCountryDefaultCode,
    codesReady,
    refreshCodes,
  } = useKioskResources(eventId, handleUnpaired);

  const kioskTheme = useKioskTheme();

  // Casual selection lock while kiosk is mounted (polish only; kiosk mode + staff are the real boundary)
  useEffect(() => {
    const style = document.body.style as CSSStyleDeclaration & {
      WebkitUserSelect?: string;
    };
    const prev = style.userSelect;
    const prevWebkit = style.WebkitUserSelect;
    style.userSelect = "none";
    style.WebkitUserSelect = "none";
    // Chrome won't paint a ::before resolving to user-select: none, and MUI
    // draws the standard input underline with ::before.
    const underline = document.createElement("style");
    underline.textContent =
      ".MuiInputBase-root::before { -webkit-user-select: text; user-select: text; }";
    document.head.appendChild(underline);
    return () => {
      style.userSelect = prev;
      style.WebkitUserSelect = prevWebkit;
      underline.remove();
    };
  }, []);
  const dialogRef = useRef<DialogKind>(null);
  const displayRef = useRef<Display | null>(null);
  const pendingConfirmRef = useRef<typeof pendingConfirm>(null);
  const waitingGuestRef = useRef<WalkInGuest | null>(null);
  const walkInOpenRef = useRef(false);
  const waitGenRef = useRef(0);
  const ownCheckinRef = useRef<{ name: string; ts: number } | null>(null);
  // A phone/email request is out, so the stream's copy of its attendance is
  // not yet known to be ours.
  const ownCheckinInflightRef = useRef(false);
  const heldAttendanceRef = useRef<CheckinResponse[]>([]);
  const scanSeqRef = useRef(0);
  const noticeSeqRef = useRef(0);
  const ringForHelpOpenRef = useRef(false);
  const ringForHelpStartingRef = useRef(false);
  const ringForHelpTimerRef = useRef<number | null>(null);
  const ringForHelpQuietUntilRef = useRef(0);
  // Set only when this kiosk started the ring; null means another device owns it.
  const ringForHelpTokenRef = useRef<string | null>(null);

  const dismissRingNotice = useCallback(() => {
    setRingNotice(null);
  }, []);

  const showRingNotice = useCallback((kind: "quiet" | "failed") => {
    setRingNotice((n) => ({ seq: n === null ? 1 : n.seq + 1, kind }));
  }, []);

  const notifyRingForHelpEnded = useCallback(
    (token: string, cutSound: boolean) => {
      void api
        .post(`/api/events/${eventId}/companion/ringForHelp/end`, {
          cutSound,
          token,
        })
        .catch((e: unknown) => {
          console.warn("Ring for help end failed", e);
        });
    },
    [api, eventId],
  );

  const closeRingForHelp = useCallback(() => {
    if (ringForHelpTimerRef.current !== null) {
      window.clearTimeout(ringForHelpTimerRef.current);
      ringForHelpTimerRef.current = null;
    }
    ringForHelpOpenRef.current = false;
    ringForHelpTokenRef.current = null;
    setRingForHelpOpen(false);
    setRingForHelpPending(false);
    setRingForHelpCancelling(false);
  }, []);

  const clearRingForHelp = useCallback(
    (cutSound: boolean) => {
      closeRingForHelp();
      if (cutSound) stopSound(ringForHelpSound);
    },
    [closeRingForHelp],
  );

  const hideRingForHelp = useCallback(
    (cutSound: boolean) => {
      clearRingForHelp(cutSound);
      ringForHelpQuietUntilRef.current = Date.now() + RING_QUIET_MS;
    },
    [clearRingForHelp],
  );

  const showRingForHelp = useCallback(
    (token: string | null) => {
      ringForHelpTokenRef.current = token;
      ringForHelpOpenRef.current = true;
      setRingForHelpOpen(true);
      setRingForHelpPending(false);
      setRingForHelpCancelling(false);
      playSound(ringForHelpSound);
      if (ringForHelpTimerRef.current !== null) {
        window.clearTimeout(ringForHelpTimerRef.current);
      }
      ringForHelpTimerRef.current = window.setTimeout(() => {
        ringForHelpTimerRef.current = null;
        const owner = ringForHelpTokenRef.current;
        if (owner === null) {
          clearRingForHelp(false);
          return;
        }
        hideRingForHelp(false);
        notifyRingForHelpEnded(owner, false);
      }, RING_SCREEN_MS);
    },
    [clearRingForHelp, hideRingForHelp, notifyRingForHelpEnded],
  );

  const startRingForHelp = useCallback(() => {
    if (ringForHelpOpenRef.current || ringForHelpStartingRef.current) return;
    if (Date.now() < ringForHelpQuietUntilRef.current) {
      showRingNotice("quiet");
      return;
    }
    ringForHelpStartingRef.current = true;
    ringForHelpOpenRef.current = true;
    setRingForHelpOpen(true);
    setRingForHelpPending(true);
    let timeoutId: number | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(
        () => reject(new Error("Ring for help request timed out")),
        RING_START_TIMEOUT_MS,
      );
    });
    void Promise.race([
      api.post<{
        result: "started" | "active" | "quiet";
        token?: string | null;
      }>(`/api/events/${eventId}/companion/ringForHelp`),
      timeout,
    ])
      .then((res) => {
        if (!ringForHelpOpenRef.current) return;
        if (res.result === "quiet") {
          closeRingForHelp();
          showRingNotice("quiet");
        } else {
          showRingForHelp(
            res.result === "started" ? (res.token ?? null) : null,
          );
        }
      })
      .catch((e: unknown) => {
        console.warn("Ring for help request failed", e);
        if (!ringForHelpOpenRef.current) return;
        closeRingForHelp();
        showRingNotice("failed");
      })
      .finally(() => {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        ringForHelpStartingRef.current = false;
      });
  }, [api, closeRingForHelp, eventId, showRingForHelp, showRingNotice]);

  const cancelRingForHelp = useCallback(() => {
    if (ringForHelpTimerRef.current !== null) {
      window.clearTimeout(ringForHelpTimerRef.current);
      ringForHelpTimerRef.current = null;
    }
    const token = ringForHelpTokenRef.current;
    if (token === null) {
      // Another device owns this ring; this kiosk cannot end it.
      clearRingForHelp(true);
      return;
    }
    setRingForHelpCancelling(true);
    void api
      .post(`/api/events/${eventId}/companion/ringForHelp/end`, {
        cutSound: true,
        token,
      })
      .then(() => {
        hideRingForHelp(true);
      })
      .catch((e: unknown) => {
        console.warn("Ring for help cancel failed", e);
        if (!ringForHelpOpenRef.current) return;
        setRingForHelpCancelling(false);
      });
  }, [api, clearRingForHelp, eventId, hideRingForHelp]);

  const handleRingForHelpDropped = useCallback(() => {
    hideRingForHelp(true);
  }, [hideRingForHelp]);

  useEffect(() => {
    if (!unpaired || !ringForHelpOpenRef.current) return;
    hideRingForHelp(true);
  }, [unpaired, hideRingForHelp]);

  useEffect(
    () => () => {
      if (ringForHelpTimerRef.current !== null) {
        window.clearTimeout(ringForHelpTimerRef.current);
      }
    },
    [],
  );

  const closeDialog = useCallback(() => {
    setDialog(null);
  }, []);
  const closeConfirm = useCallback(() => {
    setPendingConfirm(null);
  }, []);
  const closeWalkIn = useCallback(() => {
    setWalkInOpen(false);
  }, []);
  const clearWaitingGuest = useCallback(() => {
    waitGenRef.current += 1;
    waitingGuestRef.current = null;
    setWaitingGuest(null);
    walkInOpenRef.current = false;
    setWalkInOpen(false);
  }, []);
  const markOwnCheckin = useCallback((name: string) => {
    ownCheckinRef.current = { name, ts: Date.now() };
  }, []);

  // Routes an attendance result: beside an open dialog, or over an idle booth.
  // Reads only refs, so the stream and a settling check-in share it.
  const presentAttendance = useCallback(
    (result: CheckinResponse) => {
      const name = isSuccessDetail(result.detail) ? result.detail.name : null;
      const own = ownCheckinRef.current;
      // Don't replay a success for a check-in this kiosk just performed itself
      // (the stream echo that races the HTTP response).
      if (own && name === own.name && Date.now() - own.ts < 5000) {
        return;
      }
      const confirm = pendingConfirmRef.current;
      if (confirm && confirm.name === name) {
        // Staff scanned the guest the confirm screen is holding: that screen is
        // superseded, so close it and take the whole booth.
        setPendingConfirm(null);
        clearWaitingGuest();
        setNotice(null);
        setScanResult({
          key: ++scanSeqRef.current,
          phase: "success",
          result,
        });
        return;
      }
      if (
        confirm ||
        dialogRef.current ||
        walkInOpenRef.current ||
        waitingGuestRef.current
      ) {
        // Beside the dialog, not over it: the guest keeps their screen,
        // and its clock keeps running.
        playSound(successSound);
        setNotice({ key: ++noticeSeqRef.current, result });
        return;
      }
      // Idle kiosk: full-screen check-in success, whose own sound plays.
      setNotice(null);
      setScanResult({
        key: ++scanSeqRef.current,
        phase: "success",
        result,
      });
    },
    [clearWaitingGuest],
  );

  const beginOwnCheckin = useCallback(() => {
    ownCheckinInflightRef.current = true;
  }, []);

  // null: the request failed or was ambiguous, so nothing held here is ours.
  const finishOwnCheckin = useCallback(
    (name: string | null) => {
      ownCheckinInflightRef.current = false;
      if (name !== null) ownCheckinRef.current = { name, ts: Date.now() };
      const held = heldAttendanceRef.current;
      heldAttendanceRef.current = [];
      // The own marker is set first, so the held echo of this check-in is
      // dropped by its guard rather than shown beside the full-screen success.
      held.forEach(presentAttendance);
    },
    [presentAttendance],
  );

  useEffect(() => {
    dialogRef.current = dialog;
    displayRef.current = display;
    pendingConfirmRef.current = pendingConfirm;
    waitingGuestRef.current = waitingGuest;
    walkInOpenRef.current = walkInOpen;
  }, [dialog, display, pendingConfirm, waitingGuest, walkInOpen]);

  // An update reload must not cut a walk-in wait, a result or an open dialog.
  const updateBusy =
    dialog !== null ||
    walkInOpen ||
    waitingGuest !== null ||
    scanResult !== null ||
    pendingConfirm !== null;
  useEffect(() => {
    setUpdateBusy(updateBusy);
  }, [updateBusy]);
  useEffect(() => () => setUpdateBusy(false), []);

  // A kiosk shares the browser with the admin pages; leaving the admin signed
  // in would expose the admin section to whoever walks up to the device.
  useClearAdminSession();

  const battery = useBattery();
  // The only thing that pauses the booth: the card is modal, the scan notice is not.
  const batteryOpen = batteryAlertOpen(battery);
  const soundsReady = useSounds(KIOSK_SOUNDS);

  // Reconnect replaces the guest object, so key on the id to chime once.
  const waitingParticipantId = waitingGuest?.participantId;
  useEffect(() => {
    if (!soundsReady || !waitingParticipantId) return;
    // The wait screen mounts when the fade-in starts, one fade-out later.
    const timer = window.setTimeout(() => playSound(confirmSound), FADE_OUT_MS);
    return () => window.clearTimeout(timer);
  }, [soundsReady, waitingParticipantId]);

  // Unmount the option once its slide-out has played.
  useEffect(() => {
    if (dialog !== null || dialogShown === null) return;
    const timer = window.setTimeout(() => setDialogShown(null), SLIDE_OUT_MS);
    return () => window.clearTimeout(timer);
  }, [dialog, dialogShown]);

  // Preload the faces the booth paints so the first frame cannot flash a
  // fallback font; finally (not then) so a failed face cannot pin the boot
  // screen forever.
  useEffect(() => {
    let cancelled = false;
    Promise.all(KIOSK_FONTS.map((f) => document.fonts.load(f))).finally(() => {
      if (!cancelled) setFontsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const boothReady =
    displayReady &&
    accentReady &&
    coverReady &&
    waitingImageReady &&
    soundsReady &&
    fontsReady &&
    codesReady;
  useBootHold(!unpaired && !boothReady, "Getting kiosk ready...");

  // Boot load only decides the button. Refresh on open so a code added after
  // the kiosk started is in the list. A failure keeps the list already shown.
  useEffect(() => {
    if (dialog !== "phone") return;
    void refreshCodes();
  }, [dialog, refreshCodes]);

  useKioskStream({
    eventId,
    api,
    unpaired,
    setStreamStatus,
    setUnpaired,
    setDisplay,
    setDialog,
    setScanResult,
    setNotice,
    setPendingConfirm,
    setConfirmSeq,
    setWaitingGuest,
    setWalkInOpen,
    presentAttendance,
    clearWaitingGuest,
    onSessionChanged: handleSessionChanged,
    closeSessionAlert,
    onRingForHelpDropped: handleRingForHelpDropped,
    refs: {
      dialogRef,
      displayRef,
      pendingConfirmRef,
      waitingGuestRef,
      walkInOpenRef,
      waitGenRef,
      ownCheckinInflightRef,
      heldAttendanceRef,
      scanSeqRef,
      noticeSeqRef,
    },
  });

  const renderScreen = (container: HTMLElement | null) => {
    if (unpaired) {
      return (
        <Box sx={KIOSK_DISABLED_SX}>
          {/* For a potentially unattended device, it's better to keep the error message
             stuck without a way to "escape" out of it */}
          <WarningAmberIcon sx={{ fontSize: 200, color: "error.main" }} />
          <Typography color="error" variant="kioskHeadline">
            Sorry, this kiosk is out of service
          </Typography>
          <Typography variant="kioskSubtitle">
            A technical issue has stopped the kiosk from working.
            <br />
            Please reach out to administrator for assistance.
          </Typography>
          <Typography variant="body1" color="textSecondary">
            (Detail: The pairing token was rotated or the event was removed)
          </Typography>
        </Box>
      );
    }

    if (display?.mode === "disabled") {
      return (
        <>
          <KioskDisabledScreen
            eventName={display.eventName}
            status={streamStatus}
            battery={battery}
          />
          {boothReady && <RingForHelpButton onClick={startRingForHelp} />}
        </>
      );
    }

    if (scanResult) {
      return (
        <Box sx={{ height: "100dvh", bgcolor: "background.paper" }}>
          {/* Full-screen wrapper mirrors the fullScreen Dialog the phone/email
             workflows render inside, so both success screens are identical. */}
          <CheckinResultDisplay
            key={scanResult.key}
            phase={scanResult.phase}
            result={scanResult.result}
            accentColor={accentColor ?? undefined}
            emailConfigured={display?.emailConfigured ?? false}
            onDismiss={() => setScanResult(null)}
          />
        </Box>
      );
    }

    if (pendingConfirm) {
      return (
        <AssistedConfirmationDialog
          key={confirmSeq}
          eventId={eventId}
          participantId={pendingConfirm.participantId}
          title={pendingConfirm.title}
          name={pendingConfirm.name}
          countryCode={pendingConfirm.countryCode}
          phone={pendingConfirm.phone}
          email={pendingConfirm.email}
          accentColor={accentColor ?? "#000000"}
          onOwnCheckin={markOwnCheckin}
          onClose={closeConfirm}
          paused={batteryOpen}
          container={container}
        />
      );
    }

    if (waitingGuest) {
      return (
        <>
          {/* Full-height frame: the wait screen fills whatever it is placed in. */}
          <Box sx={{ height: "100dvh" }}>
            <WalkInWait guest={waitingGuest} imageUrl={waitingImageUrl} />
          </Box>
        </>
      );
    }

    if (walkInOpen) {
      return (
        <>
          <WalkInPanel
            eventId={eventId}
            accentColor={accentColor ?? "#000000"}
            onAccepted={(guest) => {
              waitGenRef.current += 1;
              waitingGuestRef.current = guest;
              setWaitingGuest(guest);
            }}
            onClose={closeWalkIn}
            onUnpaired={handleUnpaired}
            paused={batteryOpen}
          />
        </>
      );
    }

    return (
      <Box sx={{ display: "flex", height: "100dvh" }}>
        <CoverScreen
          eventName={display?.eventName}
          sessionName={display?.sessionName}
          message={display?.kioskMessage}
          accentColor={accentColor}
          coverUrl={coverUrl}
          onPhone={
            phoneCountryCodes.length > 0 ? () => setDialog("phone") : undefined
          }
          onEmail={() => setDialog("email")}
          onWalkIn={
            display?.walkInEnabled && display.mode === "live"
              ? () => setWalkInOpen(true)
              : undefined
          }
          footer={
            <KioskStatusLine
              status={streamStatus}
              mode={display?.mode}
              battery={battery}
            />
          }
        />

        {boothReady && <RingForHelpButton onClick={startRingForHelp} />}
        {dialogShown === "phone" &&
          (phoneCountryCodes.length > 0 ? (
            <KioskPhoneDialog
              open={dialog === "phone"}
              eventId={eventId}
              accentColor={accentColor ?? "#000000"}
              countryCodes={phoneCountryCodes}
              defaultCountryCode={phoneCountryDefaultCode}
              onClose={closeDialog}
              onCheckinStart={beginOwnCheckin}
              onCheckinSettled={finishOwnCheckin}
              onUnpaired={handleUnpaired}
              paused={batteryOpen}
              container={container}
            />
          ) : (
            <Dialog
              open={dialog === "phone"}
              fullScreen
              transitionDuration={0}
              container={container ?? undefined}
            >
              <Box sx={KIOSK_DISABLED_SX}>
                <EmptyState
                  icon={<WarningAmberIcon />}
                  actions={
                    <Button
                      variant="outlined"
                      size="large"
                      onClick={closeDialog}
                    >
                      Close
                    </Button>
                  }
                >
                  Phone check-in is not available for this event.
                </EmptyState>
              </Box>
            </Dialog>
          ))}
        {dialogShown === "email" && (
          <KioskEmailDialog
            open={dialog === "email"}
            eventId={eventId}
            accentColor={accentColor ?? "#000000"}
            onClose={closeDialog}
            onCheckinStart={beginOwnCheckin}
            onCheckinSettled={finishOwnCheckin}
            onUnpaired={handleUnpaired}
            paused={batteryOpen}
            container={container}
          />
        )}
      </Box>
    );
  };

  let screenKey: string;
  if (unpaired) screenKey = "unpaired";
  else if (display?.mode === "disabled") screenKey = "disabled";
  else if (scanResult) screenKey = `result:${scanResult.key}`;
  else if (pendingConfirm) screenKey = `confirm:${confirmSeq}`;
  else if (waitingGuest) screenKey = "wait";
  else if (walkInOpen) screenKey = "walkin";
  else screenKey = "home";
  const booted = unpaired || boothReady;

  return (
    <>
      <ThemeProvider theme={kioskTheme}>
        <KioskScreenTransition screenKey={screenKey} booted={booted}>
          {(container) => renderScreen(container)}
        </KioskScreenTransition>
        {ringForHelpOpen && (
          <RingForHelpScreen
            pending={ringForHelpPending}
            cancelPending={ringForHelpCancelling}
            onCancel={cancelRingForHelp}
          />
        )}
        {ringNotice !== null && (
          <RingForHelpNotice
            key={ringNotice.seq}
            kind={ringNotice.kind}
            onDismiss={dismissRingNotice}
          />
        )}
        {/* Above every screen, because the screens it sits over unmount. */}
        {battery && (
          <LowBatteryAlert open={batteryOpen} onClose={battery.dismiss} />
        )}
        <SessionChangeAlert
          open={sessionAlertOpen}
          sessionId={sessionAlert?.id ?? null}
          sessionName={sessionAlert?.name ?? ""}
          onClose={closeSessionAlert}
        />
        {notice && (
          <ScanNotice
            key={notice.key}
            notice={notice}
            paused={batteryOpen}
            onDismiss={() => setNotice(null)}
          />
        )}
      </ThemeProvider>
      <FullscreenPrompt />
    </>
  );
}
