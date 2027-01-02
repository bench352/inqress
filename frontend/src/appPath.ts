export function appPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = new URL(value, self.location.origin);
  return url.origin === self.location.origin
    ? url.pathname + url.search + url.hash
    : null;
}
