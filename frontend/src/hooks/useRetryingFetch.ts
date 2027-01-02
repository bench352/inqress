import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

// The non-redirecting api: 401 answers belong to onApiError, not a page jump.
import { ApiError, useCompanionApi } from "../api";

const RETRY_MS = 5000;

interface UseRetryingFetchOptions {
  /** Decide what an HTTP error answer means: stop, or poll again in 5s. */
  onApiError?: (error: ApiError) => "stop" | "retry";
}

export interface RetryingFetchResult<T> {
  data: T | null;
  setData: Dispatch<SetStateAction<T | null>>;
  apiError: ApiError | null;
  /** True while the last attempt failed at the network level (retries continue). */
  networkError: boolean;
  loading: boolean;
  reload: () => Promise<T | null>;
}

/**
 * Fetches `path` once `key` is truthy. Network failures retry every 5s;
 * HTTP answers are handed to `onApiError` to stop or retry.
 */
export function useRetryingFetch<T>(
  key: string | boolean,
  path: string,
  { onApiError }: UseRetryingFetchOptions = {},
): RetryingFetchResult<T> {
  const api = useCompanionApi();
  const [data, setData] = useState<T | null>(null);
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const [networkError, setNetworkError] = useState(false);
  const [loading, setLoading] = useState(true);
  const onApiErrorRef = useRef(onApiError);
  const reloadRef = useRef<() => Promise<T | null>>(async () => null);
  useEffect(() => {
    onApiErrorRef.current = onApiError;
  });

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    let timer: number | null = null;

    const load = async (): Promise<T | null> => {
      try {
        const result = await api.get<T>(path);
        if (cancelled) return null;
        setData(result);
        setApiError(null);
        setNetworkError(false);
        setLoading(false);
        return result;
      } catch (e: unknown) {
        if (cancelled) return null;
        if (e instanceof ApiError) {
          const action = onApiErrorRef.current?.(e) ?? "stop";
          if (action === "retry") {
            timer = window.setTimeout(() => void load(), RETRY_MS);
          } else {
            setApiError(e);
            setLoading(false);
          }
          return null;
        }
        timer = window.setTimeout(() => void load(), RETRY_MS);
        setNetworkError(true);
        return null;
      }
    };

    reloadRef.current = async (): Promise<T | null> => {
      try {
        const result = await api.get<T>(path);
        if (!cancelled) {
          setData(result);
          setApiError(null);
          setNetworkError(false);
          setLoading(false);
        }
        return result;
      } catch (e: unknown) {
        if (!cancelled && e instanceof ApiError) {
          onApiErrorRef.current?.(e);
        }
        return null;
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [key, path, api]);

  const reload = useCallback(() => reloadRef.current(), []);
  return {
    data,
    setData,
    apiError,
    networkError,
    loading: key ? loading : false,
    reload,
  };
}
