# 039 — Benches and tiled curbs: requirements

*2026-12-25. A box against a wall, tiled on its faces; tile on the shower's curb.*

**Why.** A shower bench could not be tiled at all. The curb (016) is a wall and a height for the drain rules and the
drawings: **checked, its faces were not tiled, counted or ordered anywhere.** A shower was ordered short by both.

## R1 — A wall of a run can have a bench

- **AC-1.1** A wall has a bench switch: its full width, or a width in the left or right corner or some way from it; a
  height and a depth; the wall's tile or its own; a tiled top or one slab. Off keeps the settings.
- **AC-1.2** The bench's top, front and exposed ends are tiled. An end in an inside corner is not; one at the end of the
  run can be marked as meeting a wall.
- **AC-1.3** The wall behind the bench, and the part of the next wall its end stands against, is not laid or counted.
- **AC-1.4** IF a bench does not fit (as high as its wall, deeper than the wall beside it is wide, over another bench)
  THEN it is left out and the app says why. A niche or valve behind it is left out the same way.
- **AC-1.5** WHILE its top is not on a joint of the wall THE app SHALL offer the nearest height that is.

## R2 — The curb can be tiled

- **AC-2.1** A shower floor with a curb has a "Tile the curb" switch, a width, and the floor's tile, a run's or its own.
  It is laid on its top, inside and outside faces for the length of its wall. In a single room and in a plan (031).
- **AC-2.2** An existing project's curb stays untiled until it is switched on. The app says a curb is not in the order.
- **AC-2.3** The length can be set, for a curb shorter than its wall. A plan wall with a doorway offers the doorway's.

## R3 — Counted once, everywhere

- **AC-3.1** Field + band + openings + what the bench covers = the walls' area, in every case, in both units.
- **AC-3.2** Card, takeoff, boxes, sheets, materials, supplier order, prices, options, AI facts, cut list, CSV, Job mode
  and set-out sheet read the same one list. Cuts are s1, s2 … on a bench and c1, c2 … on a curb.
- **AC-3.3** WHERE a run's wall is a wall of the plan THE bench's footprint comes off that room's floor. Any other floor
  is not changed, and the app says so and how to take it off.
- **AC-3.4** A job with neither has the counts, cuts, saved data and proposal fingerprints it had.
- **AC-3.5** Saved with the project, no new column, one undo step an edit; no key or value in a proposal that the version
  before refuses.

## R4 — It shows

- **AC-4.1** In the flat view, 3D, the sheet and the proposal's pictures; unfolded with sizes on a sheet page of its own.
- **AC-4.2** A tip that both tops slope to the drain, with its source. No geometry changes for it.
- **AC-4.3** It all works with no API key.

## Out of scope

Triangular corner seats, floating benches, an L-shaped bench, more than one bench on a wall, curbs with a return, a curb
in a room that shares its pattern, faces of different heights inside and out.
