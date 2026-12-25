# 041 — Tile baseboards: requirements

*2026-12-25. A row of tile along the bottom of a room's walls (tile base, skirting).*

**Why.** Before 041 "baseboard" in the app meant only the trim over the perimeter gap. A floor with a tile base was
ordered without the tile, thinset and grout for it, and its cuts were worked out by hand.

## R1 — A room can have a tile baseboard

- **AC-1.1** The single room and each floor-plan room has a baseboard switch, a height, and a source: **strips cut from
  the floor tile**, or **its own tile** (length × height). Off keeps the settings.
- **AC-1.2** WHILE it is on THE user SHALL be able to leave out walls, and add gaps (a door, a vanity) by wall and width.
- **AC-1.3** In a floor plan, doors and cased openings are left out by themselves; a window only when its sill is lower
  than the baseboard. A wall behind a cut-out that stands against it is left out too.
- **AC-1.4** Cut-outs and free-standing walls get one only WHEN a switch for them is on (default off).
- **AC-1.5** A shower floor gets none, and the app says so: its walls are tiled as a wall run.
- **AC-1.6** Each edit is one undo step. WHEN corners are added or deleted THE left-out walls and gaps SHALL stay on
  their own walls; one whose wall is gone is dropped, and the app says so.

## R2 — The engine sets it out

- **AC-2.1** Lengths are finish face to finish face, door gaps out.
- **AC-2.2** Inside corners are butted: one wall runs full, the next stops a tile's thickness and a joint short. Outside
  corners are mitred, or butted if chosen.
- **AC-2.3** WHERE the pieces are as long as the floor's tiles along that wall THE joints SHALL line up with the floor's,
  unless that leaves a sliver (under ⅓ of a piece) that another set-out avoids.
- **AC-2.4** Otherwise each stretch is laid in full pieces from one end; a sliver at the other end is shared with one
  more piece as two equal end cuts. A stretch no longer than a piece is one piece. The app says which was used, per wall.
- **AC-2.5** Cut from the floor tile: factory edge up, so at most 2 strips a tile (its two long edges); with "use the
  middle strips" on, as many as fit, a 3 mm kerf between. One piece a strip.
- **AC-2.6** IF the floor tile cannot give a strip (hexagon, chevron, windmill, Versailles, or shorter than the height)
  THEN none is laid and the app says why.

## R3 — It counts everywhere, once

- **AC-3.1** Card, takeoff, boxes, sheets, materials, supplier order, prices, options, brief, estimate and Job mode agree.
- **AC-3.2** Strips cut from the floor tile are the floor's own product: order and boxes are rounded once for both, and
  the app says how many of the tiles are for the baseboard.
- **AC-3.3** Its area is wall-side: never in a floor area; adding one does not make an option read as a moved wall.
- **AC-3.4** Its cuts are s1, s2 …, in the cut list, CSV, sheet and Job mode, with ticks of their own.
- **AC-3.5** Floor offcuts long enough for it may be mentioned; they never reduce the order.

## R4 — It shows

- **AC-4.1** A light line with its joints on the plan, a strip on the walls in 3D and in the proposal's 3D picture.
- **AC-4.2** The set-out sheet has a table per wall: length, set-out and pieces left to right. Nothing is clipped.

## R5 — Nothing else changes

- **AC-5.1** A floor without a baseboard has the counts, cuts, ticks, saved data, option and fingerprint it had.
- **AC-5.2** No database column, and no new key or value in the proposal's schemas.

## Out of scope

Cove base, metal profiles, outside-corner pieces, a different baseboard per wall, joints wider than the floor's,
several courses, stair skirting, a base in a shower.
