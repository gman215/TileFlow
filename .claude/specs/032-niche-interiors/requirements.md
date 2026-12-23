# 032 — Niche interiors: requirements

*2026-12-22. The back, sides, top, sill and shelves of a niche, laid, cut and ordered.*

**Why.** 014's niche is a hole in the tile. Its inside is tiled on every real job, so the order was
short on tile, thinset and grout, and 3D (020) showed bare wall in it.

## R1 — A niche can be tiled inside

- **AC-1.1** A niche has "Tile the inside", a depth, up to three shelves (height and thickness), and
  the run's tile or its own (size, joint, pattern, colour, grout colour).
- **AC-1.2** Stored on the niche in `Project.walls`; no new column. The server checks the new fields.
- **AC-1.3** A niche saved before this spec is not tiled inside and says so; a new niche, and the
  shower example's, is. The switch is on the niche's own controls. Off keeps the depth and tile.
- **AC-1.4** Undo and redo cover every one of these edits.

## R2 — The engine lays it

- **AC-2.1** Back, both sides, top and sill, split by the shelves, and each shelf's top, underside
  and front edge. The laid areas add up to the niche's real surface.
- **AC-2.2** In the run's tile the back carries on the wall's joints; the side courses line up with it.
- **AC-2.3** In its own tile the back is centred, with the larger edge cuts of the two ways to centre it.
- **AC-2.4** Strips for the returns are counted as cut from shared tiles, never more than really fit.
- **AC-2.5** A shelf that does not fit is left out and said so; the niche itself is still laid.
- **AC-2.6** The wall's own layout, waste and 025 check do not change with the inside.

## R3 — It counts everywhere the wall's tile does

- **AC-3.1** One resolver gives a run's products: the run's tile with the insides laid in it (one
  rounding), and each other tile on its own line. The run card, order and boxes, takeoff, captured
  options, supplier order, materials (029), sheet and Job mode all read it.
- **AC-3.2** The cut list lists the inside's cuts with where they go, on letters of their own.
- **AC-3.3** A niche priced each (027) is not also charged by the area for its inside.
- **AC-3.4** Changing only the niche's tile does not make a captured option out of date; tiling the
  inside, or a new depth, does: there is more or less to tile.
- **AC-3.5** An old project's counts, order and signature are what they were.
- **AC-3.6** 027's edge trim shows on the run card and the sheet, with the niche edges beside it.

## R4 — It shows

- **AC-4.1** The flat view and the sheet's elevation show the back's tile in the opening; the sheet has
  the inside unfolded, with the cut letters.
- **AC-4.2** 3D draws the laid pieces in the niche at its depth, in its own look, with tips and
  same-cut highlights.
- **AC-4.3** It all works with no API key.

## Out of scope

Sill slope as geometry (it changes no count; a tip says to slope it, from ANSI A108.01); mitred
edges; solid-stone sills and shelves; the niche's edge trim in the trim price; round niches; mosaic
sheets as a unit (pieces, or a box size).
