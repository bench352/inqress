# 02 — Install prompt and theme color

Needs: 01
Estimate: ~150 changed lines

## Scope

Add the Install control to three pages, its instructions dialog, and the per-route status bar color.

## Spec

| Area | Change |
|---|---|
| `frontend/src/components/InstallPrompt.tsx` | Button labelled "Install" with end icon `InstallMobile`. Captures `beforeinstallprompt` on window and calls `prompt()` on click. Hidden while `display-mode: standalone` or after the prompt was used. Without the event it opens the dialog. Props carry button variant and color for the call site. |
| `frontend/src/components/InstallInstructionsDialog.tsx` | MUI Dialog: Share icon, step "Add to Home Screen", step "Add", "Got it" button. |
| `frontend/src/layouts/AppShell.tsx` | Install button at the right of the app bar, inheriting its color. |
| `frontend/src/pages/companion/CompanionDevices.tsx` | Install button right of the camera `IconButton` in the Toolbar. |
| `frontend/src/pages/login/Login.tsx` | Install text button below the card, inside the same centered column. The card stays centered. |
| `frontend/src/hooks/useThemeColor.ts` | Sets the content of `meta[name=theme-color]` and restores on unmount. |
| `frontend/src/layouts/AppShell.tsx`, `CompanionDevices.tsx`, `Login.tsx`, `CompanionKiosk.tsx`, `CompanionScanner.tsx` | Call the hook: `#003c6c` for admin and companion, `#f5f5f5` for login and kiosk, `#000000` for scanner. |

## Verify

- From `frontend/`: format, lint, type check, build.
- On localhost:7000 in Chrome: each Install button opens the native prompt. In Firefox it opens the steps dialog. The meta theme-color follows the route list. With `display-mode` forced to standalone, the buttons are absent.
