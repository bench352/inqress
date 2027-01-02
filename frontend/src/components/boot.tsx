import type { PropsWithChildren } from "react";
import { Skeleton, Stack } from "@mui/material";
import BootScreen from "./BootScreen";
import { useBootHold, useBootState } from "./bootHold";

/**
 * The only mount point of the boot screen. It sits above the session check and
 * the router so a route change can hand the screen to the next wait instead of
 * replacing it.
 */
export default function BootHost({ children }: PropsWithChildren) {
  const { active, message } = useBootState();
  return (
    <>
      {children}
      <BootScreen open={active} message={message} />
    </>
  );
}

// A route chunk has no message of its own; it holds the same boot screen the
// shell and the page info use, so the fade is not replayed between them.
export function RoutePending() {
  useBootHold(true);
  return null;
}

// Child-route chunk loading inside a mounted shell: the shell stays put and
// only the outlet area shows a placeholder. No boot hold, no overlay.
export function ContentPending() {
  return (
    <Stack
      spacing={2}
      role="status"
      aria-label="Loading"
      aria-busy="true"
      sx={{ width: "100%" }}
    >
      <Skeleton variant="rounded" height={40} width="45%" />
      <Skeleton variant="rounded" height={56} />
      <Stack spacing={1}>
        <Skeleton variant="text" sx={{ fontSize: "1rem" }} />
        <Skeleton variant="text" sx={{ fontSize: "1rem" }} />
        <Skeleton variant="text" sx={{ fontSize: "1rem" }} width="60%" />
      </Stack>
      <Skeleton variant="rounded" height={160} />
      <Skeleton variant="rounded" height={160} />
    </Stack>
  );
}
