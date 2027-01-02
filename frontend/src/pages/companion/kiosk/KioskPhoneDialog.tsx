import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "@mui/material";
import { ApiError, getErrorMessage, useCompanionApi } from "@/api";
import PhoneCheckinPanel from "./PhoneCheckinPanel";
import CheckinResultDisplay from "./CheckinResultDisplay";
import ConflictPickerDialog from "./ConflictPickerDialog";
import {
  FADE_OUT_MS,
  KioskPhaseFade,
  SlideUpTransition,
} from "./KioskScreenTransition";
import useIdleDismiss from "./useIdleDismiss";
import {
  type CheckinPhase,
  type CheckinResponse,
  type ConflictParticipant,
  isConflictDetail,
  isSuccessDetail,
} from "./types";

interface Props {
  open: boolean;
  eventId: string;
  accentColor: string;
  countryCodes: string[];
  /** The server's default country code for the event. */
  defaultCountryCode: string;
  onClose: (motion?: "slide" | "fade") => void;
  /** A request is going out: hold the stream's copy of it. */
  onCheckinStart?: () => void;
  /** The request settled. The name is the guest's, or null when it did not check in. */
  onCheckinSettled?: (name: string | null) => void;
  onUnpaired?: () => void;
  /** The low battery card is in front: freeze the idle countdown. */
  paused?: boolean;
  /** The kiosk frame the dialog portals into, so screen fades cover it. */
  container?: HTMLElement | null;
}

export default function KioskPhoneDialog({
  open,
  eventId,
  accentColor,
  countryCodes,
  defaultCountryCode,
  onClose,
  onCheckinStart,
  onCheckinSettled,
  onUnpaired,
  paused = false,
  container,
}: Props) {
  const api = useCompanionApi();
  const [userSelectedCode, setUserSelectedCode] = useState<string | null>(null);
  const [phoneNo, setPhoneNo] = useState("");
  const [phase, setPhase] = useState<CheckinPhase>("input");
  const [result, setResult] = useState<CheckinResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [conflicting, setConflicting] = useState<ConflictParticipant[]>([]);
  const [leaving, setLeaving] = useState(false);
  const leaveTimerRef = useRef<number | null>(null);
  const bumpIdle = useIdleDismiss(onClose, phase === "input", paused);

  useEffect(
    () => () => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
    },
    [],
  );

  const leaveHome = useCallback(() => {
    if (leaving) return;
    setLeaving(true);
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      onClose("fade");
    }, FADE_OUT_MS);
  }, [leaving, onClose]);

  const effectiveDefault =
    countryCodes.includes(defaultCountryCode) && defaultCountryCode
      ? defaultCountryCode
      : (countryCodes[0] ?? "");
  const selectedCountryCode =
    userSelectedCode && countryCodes.includes(userSelectedCode)
      ? userSelectedCode
      : effectiveDefault;

  const handleDigit = useCallback(
    (digit: string) => {
      setPhoneNo((prev) => prev + digit);
      bumpIdle();
    },
    [bumpIdle],
  );

  const handleBackspace = useCallback(() => {
    setPhoneNo((prev) => prev.slice(0, -1));
    bumpIdle();
  }, [bumpIdle]);

  const handleSubmit = async () => {
    if (!phoneNo) return;
    onCheckinStart?.();
    setPhase("loading");
    try {
      const data = await api.post<CheckinResponse>(
        `/api/events/${eventId}/companion/checkin/phone`,
        { countryCode: selectedCountryCode, phoneNo },
      );
      if (!data.success && isConflictDetail(data.detail)) {
        onCheckinSettled?.(null);
        setConflicting(data.detail.conflictingParticipants);
        setPhase("multiple");
        return;
      }
      onCheckinSettled?.(
        data.success && isSuccessDetail(data.detail) ? data.detail.name : null,
      );
      setResult(data);
      setPhase(data.success ? "success" : "error");
    } catch (e: unknown) {
      onCheckinSettled?.(null);
      if (e instanceof ApiError && e.status === 401) {
        onUnpaired?.();
        return;
      }
      setErrorMessage(getErrorMessage(e));
      setPhase("error");
    }
  };

  return (
    <Dialog
      open={open}
      fullScreen
      container={container ?? undefined}
      slots={{ transition: SlideUpTransition }}
    >
      <KioskPhaseFade phaseKey={leaving ? "leaving" : phase}>
        {leaving ? null : phase === "multiple" ? (
          <ConflictPickerDialog
            eventId={eventId}
            participants={conflicting}
            onCheckinStart={onCheckinStart}
            onCheckinSettled={onCheckinSettled}
            onClose={leaveHome}
          />
        ) : phase !== "input" ? (
          <CheckinResultDisplay
            phase={phase}
            result={result}
            errorMessage={errorMessage}
            onDismiss={leaveHome}
          />
        ) : (
          <PhoneCheckinPanel
            accentColor={accentColor}
            countryCodes={countryCodes}
            selectedCountryCode={selectedCountryCode}
            phoneNo={phoneNo}
            onCountryCodeChange={(code) => {
              setUserSelectedCode(code);
              bumpIdle();
            }}
            onDigit={handleDigit}
            onBackspace={handleBackspace}
            onSubmit={handleSubmit}
            onCancel={() => onClose()}
            disabled={false}
            submitDisabled={!phoneNo}
          />
        )}
      </KioskPhaseFade>
    </Dialog>
  );
}
