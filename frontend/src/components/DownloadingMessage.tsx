import { useSyncExternalStore } from "react";
import {
  getDownloadProgressSnapshot,
  subscribeDownloadProgress,
} from "@/utils/downloadProgress";

/** Live "Downloading (X%)…" text for the persistent download snackbar. */
export default function DownloadingMessage() {
  const percent = useSyncExternalStore(
    subscribeDownloadProgress,
    getDownloadProgressSnapshot,
  );
  return percent === null ? "Downloading…" : `Downloading (${percent}%)…`;
}
