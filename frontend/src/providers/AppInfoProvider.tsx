import type { PropsWithChildren } from "react";
import { useMemo } from "react";
import { useBootHold } from "../components/bootHold";
import { useAuth } from "./useAuth";
import { AppInfoContext } from "./useAppInfo";
import { useRetryingFetch } from "../hooks/useRetryingFetch";
import { redirectToLogin } from "./redirectToLogin";

interface AppInfo {
  orgName: string;
  fromHeader: string;
  fromError: string | null;
  emailFooterEnabled: boolean;
  emailConfigured: boolean;
  appVersion: string;
  maxUploadMb: number;
  pushPublicKey: string;
}

export default function AppInfoProvider({ children }: PropsWithChildren) {
  const { isAuthenticated } = useAuth();
  // AppShell only mounts this provider for a signed-in admin. The shell is
  // unusable without this, so a network failure keeps the boot screen up. Any
  // HTTP answer is final: open with what we have.
  const info = useRetryingFetch<AppInfo>(isAuthenticated, "/api/info", {
    onApiError: (error) => {
      if (error.status === 401) redirectToLogin();
      return "stop";
    },
  });
  const loading = isAuthenticated && info.loading;

  useBootHold(loading, "Loading app settings...");

  const value = useMemo(
    () => ({
      orgName: info.data?.orgName ?? null,
      fromHeader: info.data?.fromHeader ?? "",
      fromError: info.data?.fromError ?? null,
      emailFooterEnabled: info.data?.emailFooterEnabled ?? true,
      emailConfigured: info.data?.emailConfigured ?? false,
      appVersion: info.data?.appVersion ?? "0.0.0",
      maxUploadMb: info.data?.maxUploadMb ?? 30,
      pushPublicKey: info.data?.pushPublicKey ?? "",
      isLoading: loading,
    }),
    [info.data, loading],
  );

  if (loading) {
    return null;
  }

  return (
    <AppInfoContext.Provider value={value}>{children}</AppInfoContext.Provider>
  );
}
