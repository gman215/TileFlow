# 043 — Sloped and half-height walls: requirements

*2026-12-25. A wall under a sloped ceiling, a gable wall, a half-height (pony) wall.*

**Why.** A wall in a run was a rectangle. Under a sloped ceiling that orders tile for the part that is not there, and
gives no angled cuts to mark.

## R1 — A wall's top can slope

- **AC-1.1** Each wall has "Top of this wall": Level, Slopes or Peak. Slopes: the height at each end, and how far the top
  stays level from its high end. Peak: both sides' heights, the peak's height, and where it is.
- **AC-1.2** `height` stays the wall's TALLEST point, so whatever does not know about the top errs high, never short.
- **AC-1.3** "Swap sides" mirrors the top. A moved wall keeps its own. A wall added after a sloped one is as high as that
  one's end.
- **AC-1.4** IF a size typed is impossible THEN it is not taken, and the app says why. IF a plan edit makes a wall too
  short for its top THEN it is laid level at its tallest, and the app says so.
- **AC-1.5** Each edit is one undo step.

## R2 — The cuts and amounts are right

- **AC-2.1** Tile, area, waste and order are of the real outline. Joints stay level round every corner.
- **AC-2.2** A window, niche, valve or bench that pokes through the slope is reported and not laid.
- **AC-2.3** The accent band is cut where the slope meets it.
- **AC-2.4** Trim: the top's own (slant) length; the step and an outside corner use the two heights at the SHARED edge.
  Sealant and corner tape too.
- **AC-2.5** Board, membrane, primer, thinset and grout go by the true area.

## R3 — An installer can mark the cuts

- **AC-3.1** An angled cut says its two side lengths, or the corner to cut off, and the angle. Left and right hands, and
  different angles, never share a letter. Drawer, CSV, sheet, Job mode and 3D say the same.
- **AC-3.2** An angled piece is never offered as a rectangular offcut, nor made from one.
- **AC-3.3** Points along the slope are not called thin cuts, unless the wall's side or bottom makes them thin too.
- **AC-3.4** "Full row at the top" and "even rows" are offered only where a wall has a level stretch of top.

## R4 — It shows

- **AC-4.1** Flat view, cards, sheet, Job mode, 3D and the proposal's pictures draw the real outline.

## R5 — A cap on a half wall

- **AC-5.1** A level wall can have a tiled cap: its depth, the wall's tile or its own, and which edges are finished.
- **AC-5.2** It is in every list and count once; its finished edges are trim, and its joints with walls are sealant.

## R6 — Nothing else changes

- **AC-6.1** A run without either has the figures, cuts, ticks, saved data and fingerprint it had.
- **AC-6.2** No database column, no new key or value in the proposal's, price list's or AI schemas.

## Out of scope

Curved tops; sloping sides; more than one peak; a level stretch at the LOW end; a cap on a sloped top; a half wall's
end and back faces as part of the cap (they are walls of the run).
