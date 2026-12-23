# 031 — Tasks

- [x] **T1** Engine: mix on plan rooms (types, adapter, `wallLine`, groups). *Verify:* geometry tests incl. parity, off-origin, doorway, group.
- [x] **T2** Store, worker, load and server schema for the mix. *Verify:* store tests (undo, load, stale room), server tests.
- [x] **T3** Every consumer of the mix: totals, stats, capture, canvas, sheet, 3D, panels. *Verify:* capture/order/material parity tests, browser.
- [x] **T4** Engine: shower on plan rooms, wall references, conversion. *Verify:* geometry tests: parity; wall moved, split, merged, deleted; doorway.
- [x] **T5** Store, load, server schema for the shower; group refusal. *Verify:* store and server tests.
- [x] **T6** Every consumer of the shower: panel, checks, canvas, sheet, prices, 3D. *Verify:* tests, browser.
- [x] **T7** Gate: all tests, builds, typecheck, leak grep, browser at 1280/820/360 with no key.

## Gate results

- Tests: 663 geometry, 231 client, 89 server, all pass. Client and server builds and `typecheck:api` clean; leak grep empty.
- Browser, no AI key: 1280, 820 and 360 px on the dev server. Add, undo, redo, wall move, lost curb wall, reload from the device copy,
  set-out sheet and supplier order at each width; whole-plan 3D, Job mode, drain drag and converting a single room at 1280 only.
- Found and fixed there: the sheet cut its right column off when a room had a border and rug or a shower with joints (now moved to its
  own page); the sheet and the proposal pictures left the border and rug blank; the drain marker jumped back after a drag (016, single
  room too); the lost-wall notice was half behind the stats card.

## Left as it is

- Border and rug tiles have no letters on the sheet drawing and no tick-off rows in Job mode, as in a single room (their cuts are in the sheet's tables).
- A wall run's 3D view and picture draw its room's floor from the field only, so a border or rug is a gap there (wall-run code belongs to 032).
- `setMix` on a single room is not undoable, as before; on a plan room it is.
