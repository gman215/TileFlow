# 024 — 3D Visuals · Requirements

**Status:** In progress
**Depends on:** 020-wall-3d-view (runs in 3D, lazy chunk, cutaway, presets, cut tips, save image,
sheet thumbnail), 019-visuals (tile colour/photo looks, grout colour), 022-customer-proposal
(pictures), 018-on-site-use (touch, phone/tablet shells). See `findings.md` for what looked wrong.

## Purpose

The owner: *"I want the 3D visuals to improve."* — the 3D should look like a real finished room an
installer can show a homeowner, and it should work for floors, not only wall runs.

It stays a **view of the engine's layout**, never a new one (020): every tile, cut and joint drawn
is a piece of the existing `LayoutResult` / `RunLayout`; nothing is laid again, no number is made
up in 3D (Constitution I). Room context (painted walls, a tub, a counter, blocks for cut-outs) is
drawn plain and carries no figures.

**In scope:** calibrated, lit Finish materials (019 colours and photos, grout colour, gloss or
matte), recessed grout, eased tile edges, soft light and shadow, a neutral room round the tile;
floors in 3D (a single room, a plan room with its walls, the whole plan as a dollhouse) with
Cuts/Finish and cut tips; smoother camera and touch; quality levels; a high-resolution Save image
and 3D pictures for the proposal.

**Not in scope:** editing in 3D; photoreal ray tracing; furniture; ceilings; tiled niche
interiors; saving new project fields (see design D9 — the few new choices are per browser).

---

## R1 — Finish looks like finished tile

**WHEN** a 3D view is in Finish
**THE SYSTEM SHALL** draw tiles with physically based materials lit by soft image-based light and
one key light, so colours and photos read as the tile.

- **AC-1.1** A plain tile seen square on is drawn within **12 levels** (of 255, per channel) of its
  019 swatch colour for a light colour (*Warm white* `#F2EFE9`), and keeps its hue for a dark one.
- **AC-1.2** Photo tiles are sampled in sRGB and shown untinted; output is sRGB and tone-mapped.
- **AC-1.3** Each look has a surface finish, **Gloss** or **Matte** (walls default Gloss, floors
  Matte), chosen in the 3D toolbar and remembered per browser per look; gloss shows a soft
  highlight, matte none.
- **AC-1.4** Each tile varies very slightly in tone (±3 %, fixed per tile) so a wall does not read
  as one sheet; off in Cuts.
- **AC-1.5** Metal trim (valve plate, outlet) reads as brushed metal, not a dark hole.

## R2 — Joints and edges

- **AC-2.1** Grout is a surface 1.5 mm below the tile face in its 019 colour (Finish) or the
  020 grout grey (Cuts), visible between tiles square on and from an angle.
- **AC-2.2** A tile's factory edges are drawn eased (a narrow, slightly darker, light-catching
  rim); edges made by a cut are drawn sharp. Drawing only: the piece outlines, counts and picking
  are unchanged (020 AC-3.1).
- **AC-2.3** No z-fighting between grout, tiles, floor and room surfaces at any preset.

## R3 — A room round the tile

- **AC-3.1** Wall runs: the wall above a tiled area is drawn as painted wall up to ceiling height
  (2440 mm or the run's height, whichever is more); windows, doors and cut-outs show a jamb of wall
  thickness; a window has glass.
- **AC-3.2** A run can stand on the **Floor**, a **Tub** (380 mm, the tub drawn as a white bath in
  front of it) or a **Counter** (900 mm, a counter and base cabinet in front of it), chosen in the
  3D toolbar; the Tub surround and Backsplash presets start on Tub and Counter. Remembered per
  browser per run. The walls keep their own sizes; only where they stand changes.
- **AC-3.3** The floor round a free-standing run is a light neutral floor, not a dark slab.
- **AC-3.4** In Finish, wall labels are hidden (Cuts keeps them).
- **AC-3.5** Shadows: the key light casts soft shadows (Nice quality) so inside corners, the niche,
  the tub and the floor junction read; Fast has none.

## R4 — Floors in 3D

**WHEN** the floor view is open
**THE SYSTEM SHALL** offer a Flat / 3D switch; 3D shows the same floor layout standing in its room.

- **AC-4.1** A single room: its floor tiles (the current layout, every piece), grout, its
  outline's walls at a reduced ("ghost") height, and each cut-out as a plain block.
- **AC-4.2** A plan room: its tiles, the plan's walls round it from their real footprints (the
  plan's wall thicknesses), doors as openings through them, windows as the wall below the sill;
  free-standing walls drawn as walls, the room's own cut-outs as blocks.
- **AC-4.3** **Room / Whole plan:** in a plan, the whole plan can be shown as a dollhouse — every
  tiled room with its own layout and look, every wall at ghost height.
- **AC-4.4** Cuts / Finish as on walls. In Cuts, hovering (or tapping) a floor tile shows its cut
  letter and size from that room's cut list (*Full tile* otherwise), and highlights every piece
  with that letter.
- **AC-4.5** Presets: **Corner** (the whole room standing, seen from above one corner — the
  view it opens on), **Doorway** (eye height, just inside the room's first door, looking across;
  with no door, just inside the longest wall, labelled *Front*), **Overhead**; double-click /
  double-tap returns to Corner.
- **AC-4.6** The choice of Flat or 3D is remembered per browser (like the wall view); without
  WebGL the switch is disabled with the reason and the flat canvas stays.
- **AC-4.7** Edits made in the sidebar show in 3D within the layout's normal debounce.

## R5 — Camera and touch

- **AC-5.1** Orbit, zoom and pan ease to a stop (damping); drawing stops when the motion settles —
  an idle view draws **no frames** (020 AC-6.4 kept).
- **AC-5.2** Touch: one finger orbits, two fingers pinch-zoom and pan, a double tap resets to the
  first preset; a tap shows a tile's tip (Cuts).
- **AC-5.3** 020's presets, keys 0–9, cutaway, cut tips and click-to-row keep working.

## R6 — Quality

- **AC-6.1** A **Fast / Nice** switch in the 3D toolbar, remembered per browser. Auto picks Fast
  on a coarse-pointer (phone/tablet) device, when float textures or WebGL2 are missing, or when
  orbiting averages over 33 ms a frame.
- **AC-6.2** Fast: pixel ratio ≤ 1.5, no shadow map, no tile variation; Nice: pixel ratio ≤ 2,
  2048 px soft shadow map.
- **AC-6.3** A 3,000-tile floor builds its 3D data in under 150 ms (Node, this machine); a 15,000
  piece shower still builds in under 500 ms (020 AC-9.3).
- **AC-6.4** The 3D code stays in lazy chunks: the main bundle grows by ≤ 5 KB gzip; with 3D never
  opened no 3D code loads.
- **AC-6.5** Closing a 3D view frees its GPU memory: `renderer.info.memory` geometries and
  textures return to 0 (environment, shadow map and textures included).

## R7 — Sharing

- **AC-7.1** **Save image** in Finish draws the view at 3× its on-screen size (capped at 4096 px
  on the long side), without labels or tips, on a light background; in Cuts at 2× as before.
- **AC-7.2** The floor 3D view has the same Save image.
- **AC-7.3** A proposal option's 3D pictures (022, up to two): wall runs first, then — in any slot
  left — the active floor room in 3D (Finish, Corner view: the whole floor standing in its walls;
  an eye-level view crops the floor and shows the ghost walls at half height). No server or schema change; each
  picture still fits 022's size cap; without WebGL the option keeps its flat plan picture.
- **AC-7.4** The run sheet's 3D thumbnail (020 AC-8.2) uses the new look.

## R8 — Nothing else regresses

- **AC-8.1** All existing tests pass; every count, cut list, sheet figure and the flat views are
  unchanged.
- **AC-8.2** Review gate: no-key and slow-3G checks pass; the key grep prints nothing.
