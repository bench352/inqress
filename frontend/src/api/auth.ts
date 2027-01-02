import { apiUrl, NetworkError } from "./client";

export interface SessionInfo {
  username: string;
}

export async function session(): Promise<SessionInfo | null> {
  try {
    const res = await fetch(`${apiUrl}/api/auth/session`, {
      credentials: "include",
    });
    if (!res.ok) return null;
    return (await res.json()) as SessionInfo;
  } catch (err) {
    if (err instanceof TypeError) throw new NetworkError();
    return null;
  }
}

export async function login(username: string, password: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${apiUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username, password }),
    });
  } catch (err) {
    if (err instanceof TypeError) throw new NetworkError();
    throw err;
  }
  if (res.status === 429) {
    throw new Error("Too many login attempts. Please try again later.");
  }
  if (res.status === 401 || res.status === 400) {
    throw new Error("Invalid username or password");
  }
  if (!res.ok) {
    throw new Error("The server hit a problem. Please try again.");
  }
}

export async function logout(): Promise<boolean> {
  try {
    const res = await fetch(`${apiUrl}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
    return res.ok;
  } catch {
    return false;
  }
}
