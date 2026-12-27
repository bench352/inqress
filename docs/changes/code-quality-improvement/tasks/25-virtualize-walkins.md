# 25 — virtualize-walkins

Estimate: ~90 changed lines

## Scope
Walk-in cards render through window virtualization so hundreds of walk-ins stay cheap.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/eventDetail/components/WalkInSection.tsx` | Replace the full `Grid` render (`:26-62`) with the `ParticipantGrid` band pattern (`:86-139`): `useWindowVirtualizer` with `scrollMargin` measured from the sizer top via `ResizeObserver`, `getItemKey` on the first participant id, `measureElement` per band, overscan 2, and two-card bands (`xs: 12, sm: 6`). Keep the Divider and the same Card/CardActionArea content. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- With ~400 walk-ins, DOM node count and heap approximate the virtualized participant grid.
- Scroll the walk-in section → cards above and below render, and clicking a card opens details.
