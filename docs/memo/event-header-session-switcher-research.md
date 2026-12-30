# Research: event header session switcher

Verdict-first notes on presenting the active session and attendance mode on the event page.
Sources are primary: MUI v9 component docs and Material Design guidance.

## Verdict

**Use one outlined control box holding a session trigger and a full-width icon mode toggle, split by a
divider; the trigger opens a tap-to-switch dialog listing sessions by name and date.** This matches
documented MUI patterns for a simple picker dialog, two-line list items, selected list rows, and
Stack dividers. It replaces the earlier inline `TextField select` plus separate confirm dialog.

## Context

`frontend/src/pages/eventDetail/EventDetail.tsx` previously placed, in one wrapping row, a
three-option mode `ToggleButtonGroup`, an "Attendance mode" text label, a 220px-min
`TextField select` for the active session, and the Link companion / Settings buttons. At the 375px
floor this wrapped into a tall, busy stack with five control treatments.

## Findings

- **Picker dialog is native and appropriate for a short choice list.** MUI Dialog documents the
  *simple dialog* (vertical list, pick one) and the *confirmation dialog* (select, then confirm),
  plus responsive full-screen and `scroll="paper"` for long content.
  https://mui.com/material-ui/react-dialog/
- **Two-line name + date is the canonical list item.** MUI List uses `ListItemText` with `primary`
  and `secondary`; the "Folder list" demo is name plus date. `ListItemButton` has a `selected`
  state for the current row.
  https://mui.com/material-ui/react-list/
- **Tap-to-switch follows the simple-dialog pattern.** Selecting a row commits and closes; closing
  without a tap cancels. This removes the earlier confirmation step.
- **Merged box is a native composition, not a single component.** `ButtonGroup` accepts only
  `Button` children and cannot mix a trigger with a `ToggleButtonGroup`. The documented composition
  is an outlined `Paper` wrapping a `Stack` whose `divider` prop inserts a divider between children.
  `Divider orientation="vertical" flexItem` gives the side-by-side row; responsive direction swaps
  to a column with a horizontal divider below `sm`.
  https://mui.com/material-ui/react-stack/
  https://mui.com/material-ui/react-divider/
  https://mui.com/material-ui/react-button-group/
- **Toggle buttons take icons and need an accessible group name.** `ToggleButtonGroup` has
  `role="group"` and expects `aria-label`; `ToggleButton` renders `aria-pressed` and accepts icon
  children. There is no `fullWidth` prop, so width is stretched via `sx`.
  https://mui.com/material-ui/react-toggle-button/
- **Bottom sheets are the mobile alternative for longer lists.** Material Design guidance describes
  modal bottom sheets as an alternative to inline menus or simple dialogs on mobile, especially for
  long lists or items with longer descriptions/icons. With two to four sessions, a dialog is the
  smaller fit; a bottom sheet would need `Drawer` and an extra interaction model.
  https://m3.material.io/components/bottom-sheets/guidelines

## Decision

- One outlined control box: session trigger (`AccessTime` icon, name, date, `SyncAlt` icon; 40% width from
  `sm`) | divider | full-width mode toggle (Disabled `Block` on `error`, Test
  `ScienceOutlined` on `warning`, Live `PlayCircleOutlineOutlined` on `success`), no
  "Attendance mode" label.
- Trigger opens a dialog listing sessions by name and date, active row highlighted, no icon or tick;
  tapping a row switches immediately and closes.
- Actions move to the title row: labeled buttons from `sm`, icon buttons below.
- Auto-generated in `EventDetail.tsx` and `SessionPickerDialog.tsx`; task 03 spec updated to match.
