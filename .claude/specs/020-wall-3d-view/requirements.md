# 020 — Wall Runs in 3D · Requirements

**Status:** Complete — verified 2026-11-22 (see tasks.md); AC-9.3's smoothness to be checked on real hardware
**Depends on:** 014-wall-tiling (runs, their layouts, features, plan links). Pulls the "3D preview"
item forward from 019-visuals, for walls only.

## Purpose

014 draws a wall run unfolded: the walls side by side in one flat strip. That is the right drawing
for setting out (one plane, real dimensions, cuts readable), but it is hard to *see* — a shower's
side walls lie flat beside the back wall, an inside corner looks like a seam in a single wall, and
whether a niche sits well with the valve on the next wall is guesswork. Every showroom tool and
two tile apps offer a 3D preview (COMPETITIVE-ANALYSIS §3).

This spec folds the run back up: the same layout the engine computed, shown as the walls actually
stand, with a camera you can turn. It is a **view**, not a second model: every tile, cut and
feature comes from the run's existing `RunLayout`; nothing is laid again, nothing is edited here.

**In scope:** a Flat / 3D switch on the wall view; walls folded at their corners (standalone runs
at right angles, plan-linked runs where they stand in the plan); tiles with grout, cuts highlighted
or a plain finish; windows, niches (recessed), valves and outlets; the floor under linked runs;
camera presets and orbit; hovering a tile shows its cut; save the view as an image; a 3D thumbnail
on the run's set-out page.

**Not in scope:** editing in 3D (features are dragged in the flat view); photoreal materials, tile
images and grout colours (019); whole-house 3D of a floor plan; VR/AR; tiling inside niches (a
later wall spec).

---

## R1 — Flat / 3D switch

**WHEN** a wall run is open
**THE SYSTEM SHALL** offer a Flat / 3D switch in the wall view's header; 3D shows the same run.

- **AC-1.1** The switch remembers the last choice per browser (like the sidebar width, 011); a new
  visitor starts in Flat.
- **AC-1.2** Every edit in the sidebar (sizes, features, tile, pattern, ledger, set-out point,
  corners) shows in 3D within the same debounce as the flat view — the 3D view reads the run's
  layout as the worker delivers it.
- **AC-1.3** The 3D code is loaded only when 3D is first opened: the app's main bundle does not
  grow by more than 5 KB, and a "Loading 3D…" state shows while the chunk arrives (slow 3G).
- **AC-1.4** Without WebGL (old device, disabled GPU, blocked) the switch says *3D isn't available
  in this browser* and the flat view stays — nothing breaks (Constitution IV in spirit).

## R2 — Walls folded as they stand

**WHEN** 3D is shown
**THE SYSTEM SHALL** stand each wall up and join it to the next at its corner.

- **AC-2.1** A standalone run folds at right angles: an *inside* corner turns the next wall toward
  the viewer (a shower's side walls come forward), an *outside* corner turns it away.
- **AC-2.2** A wall linked to a plan wall stands where that wall's finish face is in the plan, so a
  run of a room's walls closes round the room at the plan's real angles.
- **AC-2.3** Adjoining walls meet exactly at their shared edge (no gap or overlap beyond 0.5 mm);
  every wall's bottom is at floor level; shorter walls (a backsplash return) stand at their own
  height.
- **AC-2.4** Restart corners (014 R4) change only where the pattern starts, never the geometry.

## R3 — Tiles as laid

- **AC-3.1** Every piece of every tile in the run's layout is drawn on its wall, the same pieces as
  the flat view and the cut list — none added, none missing — with the grout showing between them.
- **AC-3.2** **Cuts** mode (default) colours full and cut tiles as the flat view does (and the two
  checkerboard tones); **Finish** mode draws every tile one tile colour (checkerboard: two) so the
  wall can be judged as it will look.
- **AC-3.3** Tiles sit proud of the wall by a nominal tile thickness so the joints read as joints
  from an angle; this is drawing only and changes no figure.
- **AC-3.4** The ledger, when set, can be shown as a line across every wall (toggle, on by default
  in Cuts mode).

## R4 — Features in 3D

- **AC-4.1** A **window** is an opening through the wall with a pale pane; a **door** or **cut-out**
  an opening to the floor.
- **AC-4.2** A **niche** is a recess into the wall, 89 mm (3½ in) deep, its inside drawn plain (not
  tiled — a later spec); its edges line up with the tile cuts round it.
- **AC-4.3** A **valve** is a round trim plate and an **outlet** a cover plate, standing just proud
  of the tile; a drilled valve sits on its whole tile.
- **AC-4.4** A feature refused by the layout (014 AC-2.2: out of the wall, overlapping) is drawn as
  a red outline only, as in the flat view.

## R5 — The floor

- **AC-5.1** For a run linked to a plan room, that room's floor is drawn with its own tile layout
  (from the floor's existing layout), at the plan's position, so the shower floor meets the walls.
- **AC-5.2** For a standalone run, a plain floor plane is drawn under the run's footprint for
  orientation; it carries no tiles and no figures.
- **AC-5.3** The floor can be hidden (toggle).

## R6 — Looking round

- **AC-6.1** Drag to orbit, scroll or pinch to zoom, right-drag (or two fingers) to pan; the camera
  never goes below the floor or behind a wall it is looking at.
- **AC-6.2** Presets: **Front** (standing in the opening, looking at the middle of the run — the
  default), **Wall 1…n** (square on to that wall), **Corner** (from the opening, 45° to the first
  inside corner), **Overhead**. Keys 1–9 face that wall, 0 is Front; double-click resets to Front.
- **AC-6.3** A small label on each wall names it (Wall 1, 2…) as in the sidebar, so the two views
  can be matched.
- **AC-6.4** The view only redraws when something changes (a camera move or a new layout), not
  continuously — no fan spin on a laptop left open.

## R7 — Reading cuts in 3D

- **AC-7.1** Hovering a tile in Cuts mode shows a tip: its cut letter and size (the cut list's
  label and size), *Full tile*, or *Hole 1 — ⌀ 7 in, centre 12 / 6* for a drilled tile.
- **AC-7.2** While a cut is hovered, every piece with the same letter is highlighted on every wall.
- **AC-7.3** Clicking a wall's tile selects that wall's row in the sidebar (scrolls to it).

## R8 — Taking the view away

- **AC-8.1** **Save image** downloads the current 3D view as a PNG (2× the on-screen size, white
  background in Finish mode).
- **AC-8.2** The run's set-out sheet page (014 AC-6.3) shows a small 3D view from Front beside the
  elevation, rendered when the sheet opens; without WebGL the page is as before.

## R9 — Nothing else regresses

- **AC-9.1** The flat view, counts, cut list, sheet figures and every floor feature are unchanged.
- **AC-9.2** With 3D never opened, no 3D code is downloaded.
- **AC-9.3** A 1 in mosaic on a full shower (≈ 15 000 tiles) builds in under 500 ms on a mid-range
  laptop and turns smoothly; the 3D view frees its GPU memory when closed or switched to Flat.

## Out of scope

- Editing, dragging or adding features in 3D.
- Tile images, real colours, grout colour, lighting presets (019).
- The whole floor plan in 3D; ceilings; fixtures (tub, vanity) as models.
