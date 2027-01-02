import { useCallback, useEffect, useState } from "react";
import { logout, session } from "../../api/auth";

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
    try {
      const current = await session();
      if (!current) return;
      if (await logout()) {
        setCleared(true);
        setFailed(false);
      } else {
        setFailed(true);
      }
    } catch {
      // Unreachable server — offer retry like any other failure.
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
