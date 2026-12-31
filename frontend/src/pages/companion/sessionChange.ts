export interface SessionFields {
  sessionId: string;
  sessionName: string;
}

/**
 * Read a CHANGE_SESSION frame. `changed` is true only when the device already
 * showed a session and the frame names a different one.
 */
export function readSessionChange(
  current: SessionFields | null | undefined,
  data: unknown,
): { fields: SessionFields; changed: boolean } {
  const frame = (data ?? {}) as { sessionId?: unknown; name?: unknown };
  const fields: SessionFields = {
    sessionId: String(frame.sessionId ?? ""),
    sessionName: String(frame.name ?? ""),
  };
  return {
    fields,
    changed: Boolean(
      current?.sessionId &&
      fields.sessionId &&
      current.sessionId !== fields.sessionId,
    ),
  };
}
