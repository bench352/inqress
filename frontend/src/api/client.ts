import { useMemo } from "react";
import { redirectToLogin } from "../providers/redirectToLogin";

export const apiUrl = import.meta.env.VITE_BACKEND_API_URL ?? "";

export async function sessionStatus(): Promise<number | null> {
  try {
    const res = await fetch(`${apiUrl}/api/auth/session`, {
      credentials: "include",
    });
    return res.status;
  } catch {
    return null;
  }
}

/** The fetch itself failed (offline, DNS, refused) — no HTTP status exists. */
export class NetworkError extends Error {
  constructor() {
    super("Can't reach the server. Check your connection and try again.");
    this.name = "NetworkError";
  }
}

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, detail: unknown) {
    super(typeof detail === "string" ? detail : `${status}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const detail = err.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const first = detail[0] as { msg?: unknown } | undefined;
      if (typeof first?.msg === "string") return first.msg;
    }
    if (detail && typeof detail === "object" && "message" in detail) {
      const message = (detail as { message?: unknown }).message;
      if (typeof message === "string") return message;
    }
  }
  if (err instanceof Error) return err.message;
  return "Something went wrong";
}

async function parseApiError(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => null);
  return new ApiError(res.status, body?.detail ?? `${res.status}`);
}

type Parse = "json" | "blob" | "text";

async function request<T>(
  path: string,
  init: RequestInit = {},
  parse: Parse = "json",
  redirectOn401 = false,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiUrl}${path}`, {
      ...init,
      credentials: "include",
    });
  } catch (err) {
    if (err instanceof TypeError) throw new NetworkError();
    throw err;
  }
  if (res.status === 401) {
    // Session expired or invalid
    if (redirectOn401) redirectToLogin(window.location.pathname);
    throw await parseApiError(res);
  }
  if (!res.ok) throw await parseApiError(res);
  if (parse === "blob") return (await res.blob()) as T;
  if (parse === "text") return (await res.text()) as T;
  if (res.status === 204) return undefined as unknown as T;
  // A started job answers 202 with no body, so there is nothing to parse.
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/**
 * Like a blob request, but streams the body so callers can report download
 * progress. Reports an integer percent when Content-Length is known, else null.
 */
async function requestBlobWithProgress(
  path: string,
  onProgress: (percent: number | null) => void,
  redirectOn401: boolean,
): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${apiUrl}${path}`, { credentials: "include" });
  } catch (err) {
    if (err instanceof TypeError) throw new NetworkError();
    throw err;
  }
  if (res.status === 401) {
    if (redirectOn401) redirectToLogin(window.location.pathname);
    throw await parseApiError(res);
  }
  if (!res.ok) throw await parseApiError(res);

  const total = Number(res.headers.get("Content-Length"));
  if (!res.body || !Number.isFinite(total) || total <= 0) {
    onProgress(null);
    return res.blob();
  }
  const reader = res.body.getReader();
  const chunks: BlobPart[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.length;
      onProgress(Math.min(100, Math.round((loaded / total) * 100)));
    }
  }
  return new Blob(chunks, {
    type: res.headers.get("Content-Type") ?? "application/octet-stream",
  });
}

export function createApi(redirectOn401: boolean) {
  return {
    get: <T>(path: string) => request<T>(path, {}, "json", redirectOn401),
    post: <T>(path: string, body?: unknown) =>
      request<T>(
        path,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        },
        "json",
        redirectOn401,
      ),
    put: <T>(path: string, body: unknown) =>
      request<T>(
        path,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        "json",
        redirectOn401,
      ),
    del: <T>(path: string, body?: unknown) =>
      request<T>(
        path,
        {
          method: "DELETE",
          ...(body !== undefined
            ? {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
              }
            : {}),
        },
        "json",
        redirectOn401,
      ),
    getBlob: (path: string) => request<Blob>(path, {}, "blob", redirectOn401),
    getBlobWithProgress: (
      path: string,
      onProgress: (percent: number | null) => void,
    ) => requestBlobWithProgress(path, onProgress, redirectOn401),
    getText: (path: string) => request<string>(path, {}, "text", redirectOn401),
    postFormData: <T>(path: string, formData: FormData) =>
      request<T>(
        path,
        { method: "POST", body: formData },
        "json",
        redirectOn401,
      ),
    postNoAuth: async <T>(path: string, body: unknown): Promise<T> => {
      let res: Response;
      try {
        res = await fetch(`${apiUrl}${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch (err) {
        if (err instanceof TypeError) throw new NetworkError();
        throw err;
      }
      if (res.status === 401) {
        if (redirectOn401) redirectToLogin(window.location.pathname);
        throw await parseApiError(res);
      }
      if (!res.ok) throw await parseApiError(res);
      if (res.status === 204) return undefined as unknown as T;
      return (await res.json()) as T;
    },
  };
}

export type ApiClient = ReturnType<typeof createApi>;

export function useApi() {
  return useMemo(() => createApi(true), []);
}

export function useCompanionApi() {
  // Companion calls must never trigger the global admin login redirect.
  return useMemo(() => createApi(false), []);
}
