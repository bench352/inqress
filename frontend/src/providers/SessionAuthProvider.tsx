import type { PropsWithChildren } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { login as apiLogin, logout as apiLogout, session } from "../api/auth";
import { useBootHold } from "../components/bootHold";
import { AuthContext } from "./useAuth";

const STORAGE_KEY = "admin.sessionStamp";

export default function SessionAuthProvider({ children }: PropsWithChildren) {
  const [username, setUsername] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  const checkSession = useCallback(async (): Promise<boolean> => {
    const data = await session();
    setUsername(data?.username ?? null);
    setIsAuthenticated(data !== null);
    setLoading(false);
    return data !== null;
  }, []);

  const login = useCallback(
    async (newUsername: string, newPassword: string) => {
      await apiLogin(newUsername, newPassword);
      localStorage.setItem(STORAGE_KEY, Date.now().toString());
      const stored = await checkSession();
      if (!stored) {
        throw new Error(
          "Session cookie was not stored. Open this site over HTTPS.",
        );
      }
    },
    [checkSession],
  );

  const logout = useCallback(async (): Promise<boolean> => {
    if (!(await apiLogout())) {
      return false;
    }
    localStorage.removeItem(STORAGE_KEY);
    setUsername(null);
    setIsAuthenticated(false);
    return true;
  }, []);

  useEffect(() => {
    const init = async () => {
      await checkSession();
    };
    void init();
  }, [checkSession]);

  // Listen for storage events from other tabs (logout/login)
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        checkSession();
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [checkSession]);

  const value = useMemo(
    () => ({ isAuthenticated, username, login, logout }),
    [isAuthenticated, username, login, logout],
  );

  useBootHold(loading);

  if (loading) {
    return null;
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
