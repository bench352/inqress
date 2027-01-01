import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, type ButtonProps } from "@mui/material";
import InstallMobileIcon from "@mui/icons-material/InstallMobile";
import {
  clearInstallPrompt,
  getInstallPrompt,
  isInstalled,
  standaloneQuery,
  subscribeInstallPrompt,
} from "@/installEvent";
import InstallInstructionsDialog from "./InstallInstructionsDialog";

interface Props {
  variant: ButtonProps["variant"];
  color: ButtonProps["color"];
}

function isIos(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

export default function InstallPrompt({ variant, color }: Props) {
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt);
  const [installed, setInstalled] = useState(isInstalled);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(standaloneQuery);
    const update = () => setInstalled(isInstalled());
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const onInstalled = () => {
      clearInstallPrompt();
      setInstalled(true);
    };
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  if (installed || (!prompt && !isIos())) return null;

  const install = () => {
    const event = getInstallPrompt();
    if (!event) {
      setDialogOpen(true);
      return;
    }
    clearInstallPrompt();
    void event.prompt().catch(() => {});
    void event.userChoice.then(({ outcome }) => {
      if (outcome === "accepted") setInstalled(true);
    });
  };

  return (
    <>
      <Button
        variant={variant}
        color={color}
        endIcon={<InstallMobileIcon />}
        onClick={install}
      >
        Install
      </Button>
      <InstallInstructionsDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
}
