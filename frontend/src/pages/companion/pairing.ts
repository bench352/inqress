// Single-pairing storage: one browser = one event + mode. The pairing token
// is never stored — the server cookie is the only credential.
const STORAGE_KEY = "inqress.companions";

export type CompanionMode = "kiosk" | "scanner";

export interface StoredPairing {
  eventId: string;
  mode: CompanionMode;
}

export interface PairLink {
  eventId: string;
  token: string;
  mode: CompanionMode | null;
  open: boolean;
}

/** Pairing URL. `open` adds the segment that skips Companion device and opens the mode. */
export function pairLink(
  origin: string,
  eventId: string,
  token: string,
  mode: CompanionMode,
  open = false,
): string {
  const hash = `#v1.${eventId}.${token}.${mode}${open ? ".open" : ""}`;
  return `${origin}/companion/join${hash}`;
}

/**
 * Parses the pairing hash. A 3-part hash still parses with `mode: null` so the
 * device can show an error instead of silently dropping the link.
 */
export function readPairHash(hash: string): PairLink | null {
  if (!hash.startsWith("#v1.")) return null;
  const parts = hash.slice(1).split(".");
  const [, eventId, token, mode, suffix] = parts;
  if (!eventId || !token) return null;
  if (parts.length === 3) {
    return { eventId, token, mode: null, open: false };
  }
  if (parts.length !== 4 && parts.length !== 5) return null;
  if (mode !== "kiosk" && mode !== "scanner") return null;
  if (suffix !== undefined && suffix !== "open") return null;
  return { eventId, token, mode, open: suffix === "open" };
}

/** Route opened for a paired device in the given mode. */
export function companionModeTo(mode: CompanionMode, eventId: string) {
  return mode === "kiosk"
    ? ({ to: "/companion/events/$eventId/kiosk", params: { eventId } } as const)
    : ({
        to: "/companion/events/$eventId/scanner",
        params: { eventId },
      } as const);
}

function isValid(v: unknown): v is StoredPairing {
  return (
    v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    typeof (v as StoredPairing).eventId === "string" &&
    ((v as StoredPairing).mode === "kiosk" ||
      (v as StoredPairing).mode === "scanner")
  );
}

/** Current pairing, or null. Legacy array / corrupt values are dropped. */
export function readPairing(): StoredPairing | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isValid(parsed)) {
      return { eventId: parsed.eventId, mode: parsed.mode };
    }
  } catch {
    // unreadable storage or unparsable value — fall through to clear
  }
  clearPairing();
  return null;
}

export function writePairing(p: StoredPairing): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
}

export function clearPairing(): void {
  localStorage.removeItem(STORAGE_KEY);
}
