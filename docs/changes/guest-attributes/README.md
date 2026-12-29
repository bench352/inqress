# Guest attributes

## Deliverables

- An admin defines any number of attributes on an event, chooses ticket and check-in display, and reorders them.
- A file import or a data source fills an attribute from a column. An unmapped attribute stays editable. A mapped attribute locks like the name when that source overwrites details.
- The ticket draws ticket attributes under the name, one line each. A long value is cut.
- Check-in shows at most 4 attributes. The kiosk uses one row. The phone scanner uses pairs.

## Design

### Flow

```mermaid
sequenceDiagram
  title Sequence: attribute from definition to door
  actor Admin
  participant API as FastAPI
  participant Sheet as Data source
  Admin->>API: define Table, check-in on, ticket off
  Admin->>API: map the Club column, leave Table unmapped
  Sheet->>API: sync
  API-->>Admin: Club locked, Table editable
  Admin->>API: save Table
  API-->>Admin: saved
  Admin->>API: save Club
  API-->>Admin: conflict until detach
```

Key: `-->>` is the HTTP response. The sheet is the living data source, not a one-shot file import.

### Structure

```mermaid
---
title: Component diagram of a guest attribute value
---
flowchart LR
  Def[Attribute definition] --> API[FastAPI]
  Map[Column map] --> API[FastAPI]
  API --> Store[(SQLite)]
  Store --> Ticket[Ticket renderer]
  Store --> Door[Check-in response]
  Door --> Kiosk[Kiosk row]
  Door --> Scanner[Scanner pairs]
```

Key: an arrow is a write or a read. SQLite holds the definition and each guest value. The ticket renderer draws the card at send or download. The stored QR blob is unchanged.

### Layout

Settled screens are in [assets/mockups.html](assets/mockups.html).

Event settings gains a Guest attributes row beside Data sources. A key above the list names the walk-in, ticket, and check-in icons. From `sm` up the page is a one-line table. On a phone each attribute stacks: the name uses the full width, then the three toggles sit at the left and the drag grip and menu at the right. Ask on walk-in starts off and has no count cap. Add is the last item. Remove asks before it deletes stored values.

The edit dialog keeps today's fields. A locked attribute is disabled, with the source name. An unmapped attribute stays editable on that same form. Save still succeeds when only an unlocked attribute changed. The public walk-in signup form shows only attributes marked Ask on walk-in as optional fields under email. The walk-in approval dialog shows asked attributes under a divider in a two-column grid, label above value, with a dash for a blank value. Every unasked attribute is an optional field. Approve saves those fields before admitting.

The ticket keeps the QR square, the event, the name, the date, and the instruction. Ticket attributes are one line each under the name. A long line ends in an ellipsis. The kiosk success screen pins check-in attributes in a band on the bottom edge. A horizontal divider sits above the band and the vertical dividers between attributes meet it. The label is above the value. A blank kiosk attribute shows a dash. The band holds the result for 10 seconds; a result without one closes after 5 seconds. The phone result shows attributes in a key-value split under a horizontal divider, with one vertical divider between right-aligned keys and left-aligned values; the key column stops at 40%. The phone result holds for 10 seconds with attributes, 6 without. The small kiosk notice stays name-only.

## Decisions

- Chose no cap on definitions over a cap of 8, because only the ticket and the check-in screens are space-limited.
- Chose column mapping over a mode on the attribute, because the import screens already match columns.
- Chose a lock like the name over a typed value that sticks, because a managing sheet owns each field it writes.
- Chose one check-in switch for the kiosk and the scanner over two switches, because both are the door.
- Chose a table, icon toggles, and a key over labeled checkboxes, because a phone row cannot hold the words.
- Chose pinned `@dnd-kit/core` and `@dnd-kit/sortable` over Data Grid Pro, because row reorder is a paid grid this app does not include.
- Chose Move up and Move down in the row menu over drag alone, because a tap must reorder without a drag.
- Chose scanner pairs over the kiosk row, because the phone dialog cannot hold four columns.
- Chose a kiosk row, label above value, and a vertical divider over a vertical list, because the booth screen is wide.
- Chose the standard divider over a darker line, because the confirmed row uses the standard line.
- Chose facts under the name, one line, cut the rest, over name-sized pairs, because four name-sized pairs overflow the ticket text block.
- Chose the guest record over list columns, because the phone list is already full.
- Chose no redraw of a sent ticket over a regen job, because the card is drawn at send and download.
- Chose a per-attribute Ask on walk-in mark, off by default, over asking every attribute, because guests cannot know staff-assigned facts like a table.
- Chose a read-only recap of asked values plus leftover fields on approve over editing every attribute there, because staff only complete what the guest could not answer.
- Chose today's conflict picker fields over door attributes, because the booth card already shows name and masked contact.

## Tasks

- [x] [01 — Schema and values](tasks/01-schema.md)
- [x] [02 — Settings page](tasks/02-settings-page.md)
- [x] [03 — Import and sync](tasks/03-import-sync.md)
- [x] [04 — Edit values](tasks/04-edit-values.md)
- [x] [05 — Ticket image](tasks/05-ticket.md)
- [ ] [06 — Door display](tasks/06-door.md)

## References

- [Material UI Table](https://mui.com/material-ui/react-table/#data-table) points rich tables at the Data Grid. The free Table has no row reorder.
- [Data Grid Pro row reordering](https://mui.com/x/react-data-grid/row-ordering/) is the official row drag. It is a paid grid.
- [Draggable dialog](https://mui.com/material-ui/react-dialog/#draggable-dialog) uses `react-draggable` for a window, not a list. It fails on a phone.
