import { useState } from "react";
import { Button, Snackbar } from "@mui/material";

/** Tells the operator that the admin session on this browser was signed out. */
export default function CompanionAdminSessionAlert({
  show,
  failed = false,
  onRetry,
}: {
  show: boolean;
  failed?: boolean;
  onRetry?: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);

  return (
    <Snackbar
      open={(show || failed) && !dismissed}
      autoHideDuration={10000}
      message={
        failed
          ? "Admin session could not be logged out."
          : "Admin session has been logged out for security."
      }
      action={
        failed ? (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
      onClose={() => setDismissed(true)}
      anchorOrigin={{ vertical: "top", horizontal: "center" }}
    />
  );
}
