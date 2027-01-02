const key = (eventId: string) => `walk-in-code:${eventId}`;

export interface WalkInCode {
  eventName: string;
  code: string;
}

export function rememberWalkInCode(eventId: string, value: WalkInCode) {
  sessionStorage.setItem(key(eventId), JSON.stringify(value));
}

export function readWalkInCode(eventId: string): WalkInCode | null {
  const raw = sessionStorage.getItem(key(eventId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WalkInCode>;
    if (typeof parsed.code !== "string" || !/^\d{6}$/.test(parsed.code)) {
      return null;
    }
    return {
      eventName: typeof parsed.eventName === "string" ? parsed.eventName : "",
      code: parsed.code,
    };
  } catch {
    return null;
  }
}
