import { useCallback, useEffect, useState } from "react";
import { logout } from "../../api";

/**
 * Companion devices share the browser's cookie jar with the admin pages, so a
 * device must not leave an admin session behind. Signs one out when there is
 * one; a 401 for the check means there was none. Reports `cleared` only when
 * the logout is confirmed, and offers `retry` after a failure.
 */
export default function useClearAdminSession(): {
  cleared: boolean;
  failed: boolean;
  retry: () => void;
} {
  const [cleared, setCleared] = useState(false);
  const [failed, setFailed] = useState(false);

  const clearAdmin = useCallback(async () => {
    const base = import.meta.env.VITE_BACKEND_API_URL ?? "";
    const session = await fetch(`${base}/api/auth/session`, {
      credentials: "include",
    }).catch(() => null);
    if (!session?.ok) return;
    if (await logout()) {
      setCleared(true);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cleared/failed update after the awaited session check and logout
    void clearAdmin();
  }, [clearAdmin]);

  const retry = useCallback(() => {
    void clearAdmin();
  }, [clearAdmin]);

  return { cleared, failed, retry };
}
