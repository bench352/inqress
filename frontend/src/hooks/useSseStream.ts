import { useEffect, useRef } from "react";

import { sessionStatus } from "../api";
import { redirectToLogin } from "../providers/redirectToLogin";

interface UseSseStreamOptions {
  url: string;
  enabled: boolean;
  onOpen?: () => void;
  onError?: () => void;
  onMessage: (data: string) => void;
  /** Return true when the server rejected the stream's credentials. */
  isUnauthorized?: () => Promise<boolean>;
  onUnauthorized?: () => void;
}

const RECONNECT_DELAY_MS = 3000;
const WATCHDOG_INTERVAL_MS = 5000;
const WATCHDOG_TIMEOUT_MS = 35000;

/**
 * Keeps one EventSource open for `url`. Reconnects after an error, invokes
 * `onUnauthorized` (or redirects to login) when credentials are gone, and
 * replaces half-open sockets that stop sending heartbeats.
 */
export function useSseStream({
  url,
  enabled,
  onOpen,
  onError,
  onMessage,
  isUnauthorized,
  onUnauthorized,
}: UseSseStreamOptions): void {
  const callbacksRef = useRef({
    onOpen,
    onError,
    onMessage,
    isUnauthorized,
    onUnauthorized,
  });
  useEffect(() => {
    callbacksRef.current = {
      onOpen,
      onError,
      onMessage,
      isUnauthorized,
      onUnauthorized,
    };
  });

  useEffect(() => {
    if (!enabled) return;

    let stopped = false;
    let lastSeen = Date.now();
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let watchdogTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (stopped) return;
      eventSource?.close();
      const es = new EventSource(url, { withCredentials: true });
      eventSource = es;
      lastSeen = Date.now();

      es.onopen = () => {
        lastSeen = Date.now();
        console.log("[SSE] connection opened");
        callbacksRef.current.onOpen?.();
      };
      es.onmessage = (e) => {
        lastSeen = Date.now();
        callbacksRef.current.onMessage(e.data);
      };
      es.onerror = () => {
        lastSeen = Date.now();
        es.close();
        callbacksRef.current.onError?.();
        if (stopped) return;
        void (async () => {
          const probe = callbacksRef.current.isUnauthorized;
          const unauthorized = probe
            ? await probe()
            : (await sessionStatus()) === 401;
          if (unauthorized) {
            stopped = true;
            const onUnauthorized = callbacksRef.current.onUnauthorized;
            if (onUnauthorized) onUnauthorized();
            else redirectToLogin();
            return;
          }
          console.log("[SSE] error, reconnecting in 3s");
          if (!stopped) {
            reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
          }
        })();
      };
    };

    connect();
    watchdogTimer = setInterval(() => {
      if (Date.now() - lastSeen > WATCHDOG_TIMEOUT_MS) {
        // A half-open socket never errors on its own (docker's userland proxy in
        // dev), so force a fresh attempt instead of waiting for the browser.
        connect();
      }
    }, WATCHDOG_INTERVAL_MS);

    return () => {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (watchdogTimer) {
        clearInterval(watchdogTimer);
        watchdogTimer = null;
      }
      eventSource?.close();
      eventSource = null;
    };
  }, [url, enabled]);
}
