# 014 — Wall Tiling · Requirements

**Status:** Complete — verified 2026-11-22 (see tasks.md)
**Depends on:** 013-patterns-and-shapes (every pattern, the cut list and the set-out sheet are reused
on walls), 009-wall-framing (openings and the elevation view), 011-layout-control (anchors)

## Purpose

TileFlow stops at the floor (COMPETITIVE-ANALYSIS §4). The jobs installers do most are showers,
tub surrounds and backsplashes: vertical surfaces with a window, a niche, a valve and outlets, laid
level from a ledger line and running round inside corners. Tile Layout Pro, tilecalculators and
TilePro all have a walls mode; TileFlow draws wall *framing* (009) but not wall *tile*.

The engine already lays any pattern over any polygon with cut-outs. A wall elevation is exactly
that, turned upright — so this spec is mostly a new *surface* to feed the engine, not new
geometry.

**In scope:** tiled wall runs (one or more connected panels), features cut out of them (window,
niche, valve, outlet, any rectangle or circle), a start height (ledger), layout that continues round
corners, panels taken from plan walls, counts, cut list, set-out sheet page and order for each run.

**Not in scope (later specs):** niche interiors and shelf returns as tiled surfaces, trim and
bullnose at exposed edges (019/015), shower floor slope and drains (016), boxes combined across
floors and walls (015), several tile products in one run, e.g. a feature strip (017), sloped
ceilings and non-rectangular panels.

---

## R1 — Wall runs

**WHEN** the user adds a wall run
**THE SYSTEM SHALL** create a named surface of one or more panels laid side by side as seen when
facing them, each with its own width and tiled height, joined at inside or outside corners.

- **AC-1.1** A run is created from a preset — *Shower (3 walls)*, *Tub surround (3 walls)*,
  *Backsplash (1 wall)*, *Single wall* — with editable panel widths and heights. Presets open on
  round numbers in both unit systems, as the 010 examples do.
- **AC-1.2** Panels can be added, removed and reordered; each corner between panels is *inside*
  (the default, a shower's corners) or *outside*.
- **AC-1.3** A run has its own tile, grout, pattern, alignment and optimisation weights, set with the
  same Tile step controls as a floor. Every 013 pattern is available.
- **AC-1.4** Runs work in a single-room project and in a floor plan; a project can hold up to 20
  runs. Runs are saved and loaded with the project.
- **AC-1.5** The canvas shows the selected run as an unfolded elevation: panels side by side, corner
  lines marked, dimensions on each panel, tiles drawn in the same full/cut colours as the floor.

## R2 — Features on the wall

**WHEN** the user places a feature on a panel
**THE SYSTEM SHALL** leave it untiled and cut the tile round it.

- **AC-2.1** Kinds: *window*, *niche*, *valve*, *outlet / switch*, and a generic *cut-out*. Each is a
  rectangle (width, height, left edge from the panel's left, bottom from the floor) or, for
  *valve*, a circle (diameter, centre). Presets give typical sizes (valve trim plate 7 in /
  180 mm; single-gang box 2 × 4 in / 50 × 100 mm; niche 12 × 24 in / 300 × 600 mm).
- **AC-2.2** Features drag on the elevation and snap to the measurement grid, as 009 openings do;
  a feature that crosses a panel edge or overlaps another is shown red and refused, never laid.
- **AC-2.3** A feature that lies entirely inside one tile is a **drilled or plunge-cut hole**, not an
  edge cut: the tile stays a full tile in the counts and the cut list lists it as a hole, with its
  size and its centre measured from two edges of the tile.
- **AC-2.4** **Niche on the joints.** When a niche's edges land within 25 % of a tile of a joint,
  the panel warns and offers *Line up with the joints* — move the niche (not the tile) so its sides
  and bottom sit on grout lines. The warning never blocks.

## R3 — Start height and level courses

**WHEN** the user sets a start height on a run
**THE SYSTEM SHALL** put a horizontal joint at that height on every panel, so the first full course
sits on a level ledger and only the course below it is cut.

- **AC-3.1** The start height is measured from the panel bottom (floor, tub deck or countertop). With
  none set, the layout's vertical position follows the alignment mode as a floor's does.
- **AC-3.2** *Least waste* with a start height searches horizontally only; the height is never
  moved by the optimiser.
- **AC-3.3** Each panel shows the ledger line with its height, and warns when the course below it
  is cut to less than ⅓ of a tile (a sliver at the tub or floor), offering the start height that
  makes the bottom course a half tile or more.
- **AC-3.4** Every panel in a run shares one set of courses: a horizontal joint at one height is at
  that height on every panel.

## R4 — Round corners

**WHEN** a run has more than one panel
**THE SYSTEM SHALL** lay the pattern across the unfolded run, so vertical joints continue round
each corner by default.

- **AC-4.1** **Wrap** (default): one pattern over the whole unfolded run; a tile that crosses an
  inside corner is cut into two pieces, one on each panel, each in the cut list.
- **AC-4.2** **Restart** (per corner): the pattern is set out again on the next panel horizontally
  (centred on that panel, or on a feature on it), courses still level per AC-3.4.
- **AC-4.3** Alignment and anchors work on a run as on a floor: Least waste, Centre a tile, Centre a
  joint, about the run's centre, the selected panel's centre, a feature's centre or edge (a niche
  side, a window edge) or a point, with *full tiles from this edge* (011).

## R5 — Panels from the floor plan

**WHEN** a project has a floor plan
**THE SYSTEM SHALL** let a run be built from plan walls, keeping each panel's width and openings
in step with the plan.

- **AC-5.1** From a room in the plan, *Tile walls…* lets the user pick consecutive walls of that room;
  each becomes a panel whose width is the room-side finish face length (008), with corners taken
  from the room outline (inside or outside).
- **AC-5.2** 009 windows on those walls appear as window features at their rough-opening size; a
  door becomes a cut-out from the floor to its rough height. They follow the plan when walls or
  openings move; the user cannot drag them on the elevation (they are edited in the plan).
- **AC-5.3** Editing a plan wall resizes the linked panel. Deleting it leaves the panel at its last
  width, unlinked, and says so once.

## R6 — Counts, cuts, set-out and order

- **AC-6.1** Each run has a stats card: tiled area (panel area minus features), full and cut tiles,
  waste, smallest cut, and the order with the same 10 % allowance and box rounding as a floor
  (012 boxes, 013 per-colour order).
- **AC-6.2** The cut list (drawer and CSV) covers a run: pieces grouped and lettered as on a floor,
  with a *Panel* column, and holes (AC-2.3) listed apart.
- **AC-6.3** The set-out sheet prints one page per run: the unfolded elevation with dimensions,
  feature positions, the ledger line and a plumb line, the cut list and the order. The floor pages
  are unchanged.
- **AC-6.4** Plan totals and the takeoff (009) show wall tile as its own rows beside floor tile;
  they are not added together (that is 015).

## R7 — AI and degrade

- **AC-7.1** The brief and estimate are **not** extended in this spec; with a run selected, those
  panels say they cover floors only. The layout assistant leaves wall runs alone: its tools act on
  the floor only, and its prompt is not changed in this spec.
- **AC-7.2** Wall tiling uses no model call and works with `GEMINI_API_KEY` unset (Constitution IV).

## R8 — Nothing else regresses

- **AC-8.1** Floor layouts, counts, cut lists and sheets are byte-identical for projects with no runs.
- **AC-8.2** Old projects load unchanged; a project with runs opened by an older client loses
  nothing it already understood.
- **AC-8.3** Layout of a run stays live: edits re-lay within the 150 ms debounce in the worker, not
  on the main thread (Constitution V applies to the engine as much as the model).

## Out of scope

- Niche interiors, shelves and their returns as tiled surfaces; mitred or trimmed outside corners.
- Non-rectangular panels (gable walls, sloped ceilings) and curved walls.
- More than one tile product in a run; accent bands (017).
- Combined ordering across floors and walls (015).
