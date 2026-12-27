import { useCallback, useEffect, useRef } from "react";

const WATCHDOG_INTERVAL_MS = 5000;
const WATCHDOG_TIMEOUT_MS = 35000;

/**
 * A middlebox can hold an SSE socket half-open so onerror never fires. The
 * server heartbeats every 15s; 35s of silence means the stream is lost, so
 * force a reconnect. Returns a stable markSeen() to call on open and message.
 */
export default function useStreamWatchdog(
  connect: () => void,
  onLost: () => void,
  enabled = true,
): () => void {
  const lastSeenRef = useRef(0);
  const connectRef = useRef(connect);
  const onLostRef = useRef(onLost);

  // Keep the latest closures without re-arming the interval on every render.
  useEffect(() => {
    connectRef.current = connect;
    onLostRef.current = onLost;
  });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    lastSeenRef.current = Date.now();
    const id = window.setInterval(() => {
      if (Date.now() - lastSeenRef.current > WATCHDOG_TIMEOUT_MS) {
        onLostRef.current();
        connectRef.current();
      }
    }, WATCHDOG_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [enabled]);

  return useCallback(() => {
    lastSeenRef.current = Date.now();
  }, []);
}
