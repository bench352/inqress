// Live download progress for the persistent "Downloading (X%)…" snackbar.
// notistack cannot update a snackbar by re-enqueueing its key, so the snackbar's
// message component reads this store via useSyncExternalStore instead.
type Listener = () => void;

let percent: number | null = null;
const listeners = new Set<Listener>();

export function setDownloadProgress(value: number | null): void {
  percent = value;
  listeners.forEach((listener) => listener());
}

export function resetDownloadProgress(): void {
  setDownloadProgress(null);
}

export function subscribeDownloadProgress(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDownloadProgressSnapshot(): number | null {
  return percent;
}
