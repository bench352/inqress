# 02 — Install prompt and theme color

Needs: 01
Estimate: ~150 changed lines

## Scope

Add the Install control to three pages, its instructions dialog, and the per-route status bar color.

## Spec

| Area | Change |
|---|---|
| `frontend/src/themeColor.ts` | Admin `#003c6c`, light `#f5f5f5`, and scanner `#000000` route colors in one module. |
| `frontend/src/hooks/useThemeColor.ts` | `useThemeColor` sets `meta[name=theme-color]` and restores the previous content on unmount. |
| `frontend/src/installEvent.ts` | Stores `beforeinstallprompt`, with `getInstallPrompt`, `clearInstallPrompt`, and `subscribeInstallPrompt`. `clearInstallPrompt` notifies subscribers. Exports `isInstalled` and `standaloneQuery` for `main.tsx` and `InstallPrompt`. |
| `frontend/src/main.tsx` | Imports `isInstalled` from `./installEvent`, registering its listener. Full-screen dialogs pad the bottom by `env(safe-area-inset-bottom)`. |
| `frontend/src/components/InstallPrompt.tsx` | Shows the "Install" button when a prompt is stored or on iPhone and iPad. Hides when installed or while its prompt is open; after Cancel it returns when a new `beforeinstallprompt` arrives. Calls `prompt()` for Chromium and opens the dialog on iOS. |
| `frontend/src/components/InstallInstructionsDialog.tsx` | `AppDialog` with the Apple install lead as title and "Got it" as action. Three numbered steps: black icons with bold "Share" and "Add to Home Screen", then one sentence that checks "Open as Web App" when shown and taps bold "Add" to confirm. |
| `frontend/index.html` | Keeps the plain `width=device-width, initial-scale=1.0` viewport on every device. The Vite transform rewrites the theme-color meta from `src/themeColor.ts`. |
| `frontend/src/layouts/AppShell.tsx` | Calls `useThemeColor(themeColor.admin)`.<br>Install button at the right of the app bar, inheriting its color.<br>Main content leaves the Android bottom inset clear. |
| `frontend/src/pages/companion/CompanionDevices.tsx` | Calls `useThemeColor(themeColor.admin)`.<br>Install button left of the camera `IconButton` in the toolbar.<br>Root leaves the Android bottom inset clear. |
| `frontend/src/pages/login/Login.tsx` | Calls `useThemeColor(themeColor.light)` and uses `themeColor.light` as the page background.<br>Centered `Stack` wraps the card and the Install text button with a 16px gap.<br>Outer box uses `100dvh` and leaves the Android bottom inset clear. |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Calls `useThemeColor(themeColor.light)`. |
| `frontend/src/pages/companion/kiosk/KioskStatusLine.tsx` | Sits above the Android gesture bar. |
| `frontend/src/pages/companion/CompanionScanner.tsx` | Calls `useThemeColor(themeColor.scanner)`.<br>Root leaves the Android bottom inset clear, with the black background behind it. |
| `frontend/vite.config.ts` | Uses `themeColor.admin` for the manifest `theme_color` and the theme-color meta. |

## Verify

- From `frontend/`: format, lint, type check, build.
- On localhost:7000 in Chrome: each Install button appears after `beforeinstallprompt`, opens the native prompt, and returns on the next event after Cancel. In Firefox it is absent. On an iPhone or iPad it opens the three-step dialog. The meta theme-color follows the route list. With `display-mode` forced to standalone, the buttons are absent.
- On Android: the installed app's gesture bar area shows the white manifest `background_color`, not the route background; the top bar stays the route theme color. On iPhone the top bar is unchanged.
