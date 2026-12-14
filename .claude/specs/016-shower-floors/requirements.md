# 016 — Shower Floors & Movement Joints · Requirements

**Status:** Complete (T0–T9), verified 2026-12-13. Prisma `Room.shower Json?` **needs db:push**.
**Depends on:** 011 (point anchors), 012 (cut list, letters, set-out sheet), 015 (order), 018 (three
shells), 019/024 (looks, floor 3D), 023/025 (guided steps, plain-words check), 027 (drain price
line) — all on `main` at `603570a`.
**Gemini capability:** none. No AI route, prompt or schema changes.

## Purpose

`COMPETITIVE-ANALYSIS.md` lists shower floors as open in the whole market: no tile app lays out a
sloped shower pan. An installer works it out on the job: where the drain goes, how high the
perimeter ends up at ¼ in per foot, whether the curb holds the water, where the "envelope" folds
run from the drain to the corners, and which tiles have to be cut along those folds. This spec
makes a floor a **shower floor** and lets the engine compute all of it. It also shows **movement
joints** (TCNA EJ171) on any floor as an overlay.

## In scope / out of scope

**In:** one room (rectangle or drawn outline) marked as a shower floor. It has a centre drain
(a point with a square grate) or a linear drain (along a wall, or across the floor parallel to a
wall). It has a curb on one wall, or none (curbless). The slope is editable. The engine computes
the slope planes, the perimeter rise, the flags, the envelope lines, the cuts along them and round
the drain, tile suitability and the mortar-bed volume. The shower shows on the 2D canvas, the cut
list, the set-out sheet, the order, the step-5 check and 3D. Step 1 gets a "Shower floor" choice.
The movement-joint overlay works for any single floor.

**Out (later):** shower rooms inside a floor plan (008), so the step-1 choice is hidden there as
"Tile the floor" is. Also out: more than one drain, benches and niches on the floor (wall niches are
014's), waterproofing / pan-liner detailing beyond a plain-words note, wall-to-floor tile matching,
and movement joints in plan mode and on wall runs. Field joints follow grout lines for grid and
running-bond patterns only; for other patterns the overlay draws the straight line and says it runs
through tiles.

## R1 — A floor can be a shower floor

**WHEN** the user picks "Shower floor" in step 1, or turns on "This floor is a shower" in the
shower panel,
**THE SYSTEM SHALL** keep a shower description with the room: the drain, the slope and the curb.

- **AC-1.1** Step 1 "Shower floor" is one undo step. It sets a 60 × 36 in floor (when the floor is
  a plain rectangle), a centre drain at the middle, ¼ in/ft, and a curb on the bottom wall 4 in
  high. Then it moves to step 2, as the other choices do. It is hidden in a floor plan.
- **AC-1.2** Drain: **centre** (a point; grate side, default 4 in) or **linear** (the wall it is
  parallel to, the distance from that wall, a length and a channel width; it is centred along the
  wall). The centre drain can be dragged on the canvas. It snaps to the floor centre and to a tile
  centre or joint crossing of the current layout, and the panel has "Centre the drain".
- **AC-1.3** Grate set-out: **free**, **centred on a tile**, or **on a joint crossing**. Tile and
  joint use 011's point anchor at the drain with Centre a tile / Centre a joint. Moving the drain
  moves that anchor in the same undo step.
- **AC-1.4** Curb on one wall with a height, or **curbless**.
- **AC-1.5** Slope: ¼ in/ft (1:48) by default, editable in in/ft or %, clamped to 1/8–1 in/ft.
- **AC-1.6** Saved with the project and in the copy on this device. Projects saved before 016 open
  unchanged. Undo/redo covers every shower edit. Resizing or redrawing the floor keeps the shower,
  and a drain left outside is flagged (AC-2.4) rather than moved silently.

## R2 — The engine computes the slope

**WHEN** a room has a shower,
**THE SYSTEM SHALL** compute `showerSlope(room)`, every number from geometry.

- **AC-2.1** Centre drain, **level perimeter** (four-way "envelope"): one plane per wall through
  that wall at height H and through the drain at 0. H = slope × the largest perpendicular distance
  from the drain to a wall, so the farthest wall gets exactly the set slope and the nearer walls
  are steeper. It reports each facet's slope. The planes meet on straight lines from the drain to
  every corner (the envelope lines).
- **AC-2.2** Linear drain: a single plane falling to the drain line (against a wall), or two planes
  meeting at it (across the floor). H = slope × the largest distance from the line.
- **AC-2.3** Height anywhere (`heightAt`). Rise at the curb, at each wall and at the highest point.
  Mortar-bed volume = the slope wedge plus a minimum bed at the drain (default ¾ in), computed exactly
  per facet.
- **AC-2.4** Flags with numbers: a facet steeper than the maximum slope (½ in/ft, the drain too
  close to a wall); a rise above the limit (default 1½ in, editable); a curb whose top is less than
  2 in above the drain; a curbless entry (the subfloor recess equals the rise at the entry, as
  information); the drain outside the floor; an outline the centre drain cannot "see" every wall
  from (not star-shaped from the drain), which gets "use a linear drain"; cut-outs inside a shower
  floor (the slope ignores them).
- **AC-2.5** Unit tested: 60 × 36 in, centre drain: H = ⅝ in, short-wall facets ¼ in/ft,
  long-wall facets 5⁄12 in/ft, the heights of both facets agree along a diagonal. Linear against a
  wall: H = 60 in × 1/48. Linear across: two planes. An off-centre drain gets the farthest wall at
  ¼ in/ft. Flags for each case.

## R3 — Envelope lines and the cuts along them

**WHEN** a centre-drain shower is laid with a tile,
**THE SYSTEM SHALL** say whether the tiles must be cut on the envelope lines, and list those cuts.

- **AC-3.1** Suitability from the fold. A flat tile spanning an envelope line stands proud at its
  corners by |Δ gradient| × (the tile’s extent across the line) ÷ 4. If that is no more than the
  allowable lippage (1/32 in, ANSI A108.02), the tile follows the slope: a **mosaic**, no envelope
  cuts. Above it, tiles are **cut on the lines**. If any side is ≥ 15 in (**large format**, ANSI
  A108.02), the tile gets a warning recommending a ≤ 2 × 2 in mosaic or a linear drain. A linear drain
  has no envelope lines (planar), so any tile works on it.
- **AC-3.2** `splitShowerLayout(layout, slope)` leaves `computeLayout` untouched. It returns the
  layout with every piece crossing an envelope line split into one piece per facet (when cuts are
  needed) and the drain grate or channel cut out of the pieces under it (always). The tiles it
  changed are listed separately, and the full / cut counts and the order stay those of the layout.
- **AC-3.3** The cut list, the canvas cut labels, the set-out sheet and Job mode use the split
  layout. Envelope pieces and drain cuts get letters with the other cuts (012's grouping). The list
  says how many tiles are cut "along the slope lines" and "round the drain", apart from the wall
  cuts.
- **AC-3.4** Unit tested: a 4 × 4 in tile on the 60 × 36 shower is cut; 2 × 2 is a mosaic; 12 × 24
  is large format. The split pieces of each tile sum to its area minus the drain. No split piece
  crosses a line. Mosaics are not split by the folds.

## R4 — Movement joints (EJ171), on any floor

**WHEN** the user turns on "Movement joints" (shower panel, or the floor's space step),
**THE SYSTEM SHALL** draw the perimeter joint and field joints at the EJ171 spacing for the chosen
exposure, with a plain-words note.

- **AC-4.1** Exposure: **interior** (≤ 25 ft each way), **interior wet or in sun** and **exterior**
  (≤ 12 ft each way). A shower floor defaults to wet. The rules are a data table with sources in
  design.md.
- **AC-4.2** Field joints: the fewest equal bays each way, each no longer than the maximum, moved to
  the nearest grout line that runs straight through. Where none does within half a bay (herringbone,
  hexagon, the staggered direction of a running bond), the line is drawn where it falls and marked
  "through tiles".
- **AC-4.3** The perimeter joint is the outline and its cut-outs. The note gives the bays, spacing,
  total joint length and "Perimeter joint at every wall and change of plane". When the floor is
  smaller than one bay it says no field joints are needed.
- **AC-4.4** Unit tested: 30 × 12 ft interior → 2 bays across 30 ft, 1 along 12 ft. Wet 30 ft → 3.
  The lines snap to grout on a grid, and a 1/2 bond's staggered direction is "through tiles".

## R5 — Outputs

- **AC-5.1** Canvas (single floor): the drain (grate square or channel), the envelope lines, slope
  arrows downhill, the rise at the corners / walls in the user's units, the curb wall marked, and
  the movement joints when turned on. None of it may block tile or outline editing. The drain
  handle is ≥ 48 px on touch.
- **AC-5.2** Shower panel (step 2 under the space, and in All controls): drain, set-out, slope,
  curb, rise limit, the engine's figures (rise, facet slopes, mortar volume and bags) and its flags
  in plain words, the tile suitability, and the joints toggle and exposure.
- **AC-5.3** Step 5 check: shower rows in plain words (rise vs curb, slope, tile suitability, cuts
  along the lines, movement joints), toned good / warn / bad as 023's rows.
- **AC-5.4** Set-out sheet / print: a shower block (drain position from two walls, slope, rise,
  curb, mortar) and the plan drawing with the envelope lines and drain. The cut table includes the
  envelope and drain cuts. Movement joints are drawn when on.
- **AC-5.5** Order: tile counts unchanged (a split tile is still one tile). A "Shower" line gives
  the drain (1 centre drain, or the linear length), dry-pack mortar in bags from the engine's volume
  and, with joints on, the sealant length. 027's "Fill from my prices" sets the drain line to 1 when
  the floor is a shower.
- **AC-5.6** 3D floor view: the tiles sit on the slope. The split pieces are exact per facet, and
  unsplit tiles take the height at each vertex. Flat-with-lines is acceptable if not feasible.
- **AC-5.7** Desktop, tablet drawer and phone sheet. Touch targets ≥ 48 px.

## R6 — Gate

As the Constitution: `npm test`, `npm run typecheck:api`, `npm run build:client`, client and
server `tsc --noEmit`, a no-key run, slow-3G on a production build, the key grep prints nothing.
