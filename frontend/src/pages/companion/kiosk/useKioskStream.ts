import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";

import { ApiError, useCompanionApi } from "@/api";
import failSound from "@/assets/soundEffects/KioskCheckInFailed.aac";
import { useSseStream } from "@/hooks/useSseStream";
import { readSessionChange } from "../sessionChange";
import { playSound } from "../sounds";
import type { CheckinResponse, WalkInGuest } from "./types";

export interface Display {
  eventName: string;
  kioskMessage: string;
  mode: string;
  emailConfigured: boolean;
  walkInEnabled: boolean;
  sessionId: string;
  sessionName: string;
}

export type DialogKind = "phone" | "email" | null;

export type ResultPhase = "loading" | "success" | "error";
export type StreamStatus = "connecting" | "connected" | "lost";

export interface ScanResultState {
  key: number;
  phase: ResultPhase;
  result: CheckinResponse;
}

export interface NoticeState {
  key: number;
  result: CheckinResponse;
}

export interface PendingConfirm {
  participantId: string;
  title: string | null;
  name: string;
  countryCode: string | null;
  phone: string | null;
  email: string | null;
}

type MutableRef<T> = { current: T };

export interface KioskStreamOptions {
  eventId: string;
  api: ReturnType<typeof useCompanionApi>;
  unpaired: boolean;
  setStreamStatus: Dispatch<SetStateAction<StreamStatus>>;
  setUnpaired: Dispatch<SetStateAction<boolean>>;
  setDisplay: Dispatch<SetStateAction<Display | null>>;
  setDialog: Dispatch<SetStateAction<DialogKind>>;
  setScanResult: Dispatch<SetStateAction<ScanResultState | null>>;
  setNotice: Dispatch<SetStateAction<NoticeState | null>>;
  setPendingConfirm: Dispatch<SetStateAction<PendingConfirm | null>>;
  setConfirmSeq: Dispatch<SetStateAction<number>>;
  setWaitingGuest: Dispatch<SetStateAction<WalkInGuest | null>>;
  setWalkInOpen: Dispatch<SetStateAction<boolean>>;
  presentAttendance: (result: CheckinResponse) => void;
  clearWaitingGuest: () => void;
  onSessionChanged: (sessionId: string, sessionName: string) => void;
  closeSessionAlert: () => void;
  onRingForHelpDropped: () => void;
  refs: {
    dialogRef: MutableRef<DialogKind>;
    displayRef: MutableRef<Display | null>;
    pendingConfirmRef: MutableRef<PendingConfirm | null>;
    waitingGuestRef: MutableRef<WalkInGuest | null>;
    walkInOpenRef: MutableRef<boolean>;
    waitGenRef: MutableRef<number>;
    ownCheckinInflightRef: MutableRef<boolean>;
    heldAttendanceRef: MutableRef<CheckinResponse[]>;
    scanSeqRef: MutableRef<number>;
    noticeSeqRef: MutableRef<number>;
  };
}

/** Connects the companion stream (mode=kiosk) and applies its frames. */
export function useKioskStream(options: KioskStreamOptions): void {
  const {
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
    onSessionChanged,
    closeSessionAlert,
    onRingForHelpDropped,
    refs,
  } = options;
  const {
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
  } = refs;

  useEffect(
    () => () => {
      // A reconcile launched from onOpen must not touch state after unmount.
      waitGenRef.current += 1;
    },
    [waitGenRef],
  );

  const handleMessage = (raw: string) => {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return; // ignore malformed frames
    }
    try {
      if (
        parsed.eventType === "CHANGE_MODE" &&
        typeof parsed.data?.value === "string"
      ) {
        setDisplay((d) => (d ? { ...d, mode: parsed.data.value } : d));
        // Closing the booth drops whatever result is up, so reopening
        // cannot flash it.
        if (parsed.data.value === "disabled") {
          setScanResult(null);
          setNotice(null);
          clearWaitingGuest();
          setDialog(null);
          setPendingConfirm(null);
          closeSessionAlert();
        }
      }
      if (parsed.eventType === "CHANGE_SESSION") {
        const { fields, changed } = readSessionChange(
          displayRef.current,
          parsed.data,
        );
        // A confirm request belongs to the session it was raised in.
        if (changed) setPendingConfirm(null);
        if (changed && displayRef.current?.mode !== "disabled") {
          onSessionChanged(fields.sessionId, fields.sessionName);
        }
        setDisplay((d) => (d ? { ...d, ...fields } : d));
      }
      if (parsed.eventType === "ATTENDANCE" && parsed.type === "NOTIFICATION") {
        const data = parsed.data;
        if (
          !displayRef.current?.sessionId ||
          data.sessionId !== displayRef.current.sessionId
        ) {
          return;
        }
        // A walk-in attendance means the waiting guest was approved: drop
        // in-flight reconciles so a stale GET cannot resurrect the wait screen.
        if (data.checkInMethod === "walk-in") waitGenRef.current += 1;
        const waiting = waitingGuestRef.current;
        if (waiting && waiting.participantId === data.participantId) {
          clearWaitingGuest();
        }
        const result: CheckinResponse = {
          success: true,
          detail: {
            title: data.title ?? null,
            name: data.name,
            attributes: data.attributes ?? [],
            method: data.checkInMethod,
          },
        };
        if (ownCheckinInflightRef.current) {
          // Our own result lands with the HTTP response; holding the stream
          // copy keeps a busy-kiosk notice off that success screen.
          heldAttendanceRef.current.push(result);
          return;
        }
        presentAttendance(result);
      }
      if (
        parsed.eventType === "SCAN_REFUSAL" &&
        parsed.type === "NOTIFICATION"
      ) {
        // A closed booth leaves the verdict on the staff phone.
        if (displayRef.current?.mode === "disabled") return;
        const data = parsed.data;
        if (typeof data?.reason !== "string") return;
        const result: CheckinResponse = {
          success: false,
          detail: {
            reason: data.reason,
            title: data.title ?? null,
            name: data.name ?? null,
            attributes: data.attributes ?? [],
          },
        };
        const confirm = pendingConfirmRef.current;
        const sameGuest =
          !!confirm &&
          typeof data.name === "string" &&
          confirm.name === data.name;
        if (sameGuest) {
          setPendingConfirm(null);
          clearWaitingGuest();
          setNotice(null);
          setScanResult({
            key: ++scanSeqRef.current,
            phase: "error",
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
          playSound(failSound);
          setNotice({ key: ++noticeSeqRef.current, result });
          return;
        }
        setNotice(null);
        setScanResult({
          key: ++scanSeqRef.current,
          phase: "error",
          result,
        });
      }
      if (parsed.eventType === "CONTROL") {
        if (parsed.data?.command === "SHOW_CONFIRMATION") {
          const p = parsed.data.params || {};
          // A confirm request takes over the screen; drop whatever the guest
          // was doing so it cannot re-appear behind the result.
          setDialog(null);
          clearWaitingGuest();
          setScanResult(null);
          setNotice(null);
          setConfirmSeq((n) => n + 1);
          setPendingConfirm({
            participantId: String(p.participantId ?? ""),
            title: p.title ?? null,
            name: p.name ?? "",
            countryCode: p.countryCode ?? null,
            phone: p.phone ?? null,
            email: p.email ?? null,
          });
        }
        if (parsed.data?.command === "CLEAR_WALK_IN") {
          // Admin dismissed or removed this guest: drop the wait screen and
          // return to the kiosk main screen, not the code input pad.
          waitGenRef.current += 1;
          const waiting = waitingGuestRef.current;
          if (
            waiting &&
            String(parsed.data.params?.participantId ?? "") ===
              waiting.participantId
          ) {
            clearWaitingGuest();
          }
        }
        if (parsed.data?.command === "DROP_RING") {
          onRingForHelpDropped();
        }
        if (
          parsed.data?.command === "CLOSE" ||
          parsed.data?.command === "REFRESH"
        ) {
          window.location.reload();
        }
      }
    } catch (err) {
      console.error("[SSE] handler error:", err);
    }
  };

  useSseStream({
    url: `${import.meta.env.VITE_BACKEND_API_URL ?? ""}/api/events/${eventId}/companion/streams?mode=kiosk`,
    enabled: Boolean(eventId) && !unpaired,
    onOpen: () => {
      setStreamStatus("connected");
      // Reconcile against the server: a refresh or reconnect mid-wait restores
      // the wait screen instead of orphaning the guest's waiting flag.
      const gen = ++waitGenRef.current;
      void api
        .get<{ guest: WalkInGuest | null }>(
          `/api/events/${eventId}/companion/walkIn/waiting`,
        )
        .then((res) => {
          if (gen !== waitGenRef.current) return;
          if (!res.guest) {
            // Approved or dismissed while offline: drop the wait screen, but
            // never close an open code pad (no guest was being shown).
            if (waitingGuestRef.current) clearWaitingGuest();
            return;
          }
          setDialog(null);
          waitingGuestRef.current = res.guest;
          setWaitingGuest(res.guest);
          walkInOpenRef.current = true;
          setWalkInOpen(true);
        })
        .catch((e: unknown) => {
          console.warn("Walk-in reconcile failed", e);
        });
    },
    onError: () => {
      setStreamStatus("lost");
    },
    onMessage: handleMessage,
    // Rotate closes the stream. The browser hides the status code, so
    // confirm with the display endpoint before calling the device unpaired.
    isUnauthorized: async () => {
      try {
        await api.get<Display>(`/api/events/${eventId}/companion/display`);
        return false;
      } catch (e: unknown) {
        return e instanceof ApiError && e.status === 401;
      }
    },
    onUnauthorized: () => {
      setUnpaired(true);
    },
  });
}
