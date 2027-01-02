// Companion devices auto-apply updates, but never mid-interaction: pages
// report busy while a check-in, result or walk-in wait is on screen.
let busy = false;
let pending: (() => void) | null = null;

export function setUpdateBusy(value: boolean) {
  busy = value;
  if (!value && pending) {
    const apply = pending;
    pending = null;
    apply();
  }
}

export function applyUpdateWhenIdle(apply: () => void) {
  if (busy) pending = apply;
  else apply();
}
