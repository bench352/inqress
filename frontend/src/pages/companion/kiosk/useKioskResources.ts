import { useCallback, useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import { ApiError, useCompanionApi } from "@/api";
import { useRetryingFetch } from "@/hooks/useRetryingFetch";
import type { Display } from "./useKioskStream";

const RETRY_MS = 5000;

interface CountryCodes {
  default: string;
  options: string[];
}

/** Turns a blob into a decoded object URL, revoking it if decoding fails. */
async function decodeObjectUrl(blob: Blob): Promise<string | null> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return url;
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function useCompanionImage(
  path: string,
  onUnauthorized: () => void,
): { url: string | null; ready: boolean } {
  const api = useCompanionApi();
  const [url, setUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    let objectUrl: string | null = null;

    const load = async () => {
      let blob: Blob;
      try {
        blob = await api.getBlob(path);
      } catch (e: unknown) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) {
          setReady(true);
          return;
        }
        if (e instanceof ApiError && e.status === 401) {
          onUnauthorized();
          return;
        }
        timer = window.setTimeout(() => void load(), RETRY_MS);
        return;
      }

      const decoded = await decodeObjectUrl(blob);
      if (decoded === null) {
        if (!cancelled) setReady(true);
        return;
      }
      if (cancelled) {
        URL.revokeObjectURL(decoded);
        return;
      }
      objectUrl = decoded;
      setUrl(decoded);
      setReady(true);
    };

    void load();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl);
    };
  }, [path, api, onUnauthorized]);

  return { url, ready };
}

export interface KioskResources {
  display: Display | null;
  setDisplay: Dispatch<SetStateAction<Display | null>>;
  displayReady: boolean;
  accentColor: string | null;
  accentReady: boolean;
  coverUrl: string | null;
  coverReady: boolean;
  waitingImageUrl: string | null;
  waitingImageReady: boolean;
  phoneCountryCodes: string[];
  phoneCountryDefaultCode: string;
  codesReady: boolean;
  refreshCodes: () => Promise<string[]>;
}

/** Loads everything the kiosk boot screen waits for. */
export function useKioskResources(
  eventId: string,
  onUnauthorized: () => void,
): KioskResources {
  const displayFetch = useRetryingFetch<Display>(
    eventId,
    `/api/events/${eventId}/companion/display`,
    {
      onApiError: (e) => {
        if (e.status === 401 || e.status === 404) {
          onUnauthorized();
          return "stop";
        }
        return "retry";
      },
    },
  );
  const accentFetch = useRetryingFetch<{ colorCode: string }>(
    eventId,
    `/api/events/${eventId}/companion/accentColor`,
    {
      onApiError: (e) => {
        // A themed default is fine; only 401 means the device lost its pairing.
        if (e.status === 401) onUnauthorized();
        return "stop";
      },
    },
  );
  const codesFetch = useRetryingFetch<CountryCodes>(
    eventId,
    `/api/events/${eventId}/companion/phones/countryCodes`,
    {
      onApiError: (e) => {
        if (e.status === 401) {
          onUnauthorized();
          return "stop";
        }
        return "retry";
      },
    },
  );
  const cover = useCompanionImage(
    `/api/events/${eventId}/companion/boothImage`,
    onUnauthorized,
  );
  const waitingImage = useCompanionImage(
    `/api/events/${eventId}/companion/waitingImage`,
    onUnauthorized,
  );
  const reloadCodes = codesFetch.reload;
  const refreshCodes = useCallback(async () => {
    const next = await reloadCodes();
    return next?.options ?? [];
  }, [reloadCodes]);

  return {
    display: displayFetch.data,
    setDisplay: displayFetch.setData,
    displayReady: displayFetch.data !== null,
    accentColor: accentFetch.data?.colorCode ?? null,
    accentReady: !accentFetch.loading,
    coverUrl: cover.url,
    coverReady: cover.ready,
    waitingImageUrl: waitingImage.url,
    waitingImageReady: waitingImage.ready,
    phoneCountryCodes: codesFetch.data?.options ?? [],
    phoneCountryDefaultCode: codesFetch.data?.default ?? "",
    codesReady: codesFetch.data !== null,
    refreshCodes,
  };
}
