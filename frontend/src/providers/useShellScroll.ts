import { createContext, useContext } from "react";
import type { RefObject } from "react";

export const ShellScrollContext =
  createContext<RefObject<HTMLElement | null> | null>(null);

export function useShellScrollRef(): RefObject<HTMLElement | null> {
  const ref = useContext(ShellScrollContext);
  if (!ref) {
    throw new Error("useShellScrollRef must be used within an AppShell");
  }
  return ref;
}
