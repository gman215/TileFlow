# 014 — Wall Tiling · Design

## Idea

A run is laid **unfolded**: panels placed side by side in one 2D space, x along the run, y up from
the panel bottom. The engine already lays any pattern over a polygon with holes, so each panel is
a `Room` whose boundary is its rectangle in run space and whose holes are its features. One
pattern origin is shared by the whole run (wrap) or reset per panel (restart). Courses are level
because every panel shares the run's y.

```
WallRun (stored) ──▶ runSurfaces(run, plan?)          packages/geometry/src/walls/surface.ts
                        │ per panel: Room in run space (rect + feature holes), x0
                        ▼
                     layoutRun(run, surfaces, …)        packages/geometry/src/walls/layout.ts
                        │ alignment / optimise (y locked by startHeight)
                        │ computeLayout per panel, same offset (wrap) or own x offset (restart)
                        ▼
                     RunLayout { panels: LayoutResult[], total, holes }   ── canvas, card, cuts, sheet
```

Same rule as 008: everything right of `WallRun` is derived and never stored.

## Types (`packages/geometry/src/types/index.ts`)

```ts
export type WallFeatureKind = 'window' | 'niche' | 'valve' | 'outlet' | 'cut-out';

export interface WallFeature {
  id: string;
  kind: WallFeatureKind;
  /** Rectangle: left edge from the panel's left, bottom from the panel bottom, mm */
  x: number; y: number; width: number; height: number;
  /** Valve: a circle of diameter `width` centred in the box above (height = width) */
  round?: boolean;
}

export interface WallPanel {
  id: string;
  width: number;            // mm; ignored while `source` resolves
  height: number;           // tiled height, mm
  features: WallFeature[];
  /** Corner with the NEXT panel; absent on the last */
  corner?: 'inside' | 'outside';
  /** Pattern continuity at that corner (R4) */
  continuity?: 'wrap' | 'restart';
  /** R5: width and openings come from this plan wall, room side */
  source?: { wallId: string; roomId: string };
}

export interface WallRun {
  id: string;
  name: string;
  panels: WallPanel[];      // 1..8
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  weights: OptimizationWeights;
  /** R3: a horizontal joint at this height above the panel bottom; absent = by alignment */
  startHeight?: number;
  /** R4.3: as a floor's anchor, in run space; hole indices are `panel:feature` ids instead */
  anchor?: RunAnchor;
}

export type RunAnchor =
  | { kind: 'run-centre' }
  | { kind: 'panel-centre'; panelId: string }
  | { kind: 'feature-centre'; featureId: string }
  | { kind: 'feature-edge'; featureId: string; edge: 'left' | 'right' | 'bottom' | 'top'; fullTilesFromEdge?: boolean }
  | { kind: 'point'; at: Vec2 };
```

Features are referenced by **id**, not index (unlike 011's `hole` index): plan-sourced features are
regenerated on every derive, and ids keep anchors stable through that (`plan:<openingId>`).

Run-space y is **up** (an elevation); the engine's y is down. `runSurfaces` flips once
(`yEngine = H − y`, H = tallest panel), and every consumer converts back with the same helper,
`toElevation(p, H)`. No other module flips y.

## Surfaces (`walls/surface.ts`)

```
x0 = 0
for panel in run.panels:
  w = source ? finishFaceLength(plan, derived, source) : panel.width
  rect = [x0, 0] → [x0 + w, panel.height]            (elevation coords)
  feats = panel.features ∪ (source ? openingsAsFeatures(plan, source) : [])
  holes = feats.map(f => f.round ? circle(f, 32 segments) : rect(f)) translated by x0
  issue if a feature leaves the panel or two overlap → that feature is dropped from holes, flagged
  x0 += w
```

- *As built (T1):* each panel is handed over the way `toLayoutRoom` hands over a plan room — a
  `Room` at the origin (y down from the panel top) plus `origin = (x0, H − height)` in run engine
  space — so T2 lays every panel on one lattice by shifting a shared frame, exactly as pattern
  groups do. Features are cut out with `polygon-clipping` difference, so one touching an edge (a
  door from the floor) is a notch in the outline, not a hole on the boundary. A feature as wide or
  as tall as its panel, or one that would split the panel in two with another, is refused with an
  issue: a `Room` has one outline.
- Outside corners add nothing between panels; inside corners likewise. The corner type matters
  only to the set-out sheet (which way to measure) and to the cut list's `corner` cut naming — the
  tile run length is the finish-face length in both cases. *Decision:* we do not model the
  thickness of the tile on the butting wall (≈ 10 mm) — it is inside the grout tolerance an
  installer works to, and modelling it would make panel widths disagree with what the user
  measured. Stated on the sheet.
- `finishFaceLength`: the length of the room's `finishBoundary` edge whose `edgeWalls` entry is
  `wallId` (008 already tracks which wall made each edge). Multiple edges from one wall (a wall
  broken by a partition) → the user picks the segment; v1 takes the longest, flagged.
- Openings: window → `{x: center − RW/2 − edgeStart, y: sillHeight, w: RW, h: RH − sill}`; door /
  cased → from 0 to `roughHeight`. Mirrored when the room is on the wall's right (the panel is
  seen from inside the room).

*As built (T7):* linked panels are resolved on the client, not in `runSurfaces`:
`resolveRun(run, plan, derived)` (`walls/plan.ts`) returns a plain run — widths from
`planFace` (the room's finish ring, matched to walls by 008's `edgeWallsFor`, oriented left to
right as you face the wall) and openings from `planFeatures` (`plan:<openingId>`, clipped to the
panel) — and the worker, canvas and warnings all use it, so the engine never sees a link. The
store keeps each linked panel's stored width in step on every plan commit (`syncRuns`), so a lost
wall leaves the last width; a lost panel is unlinked when no drag is in progress, with one notice
per edit (a room that is no longer enclosed is named once for the whole run).

## Layout (`walls/layout.ts`)

1. **Frame.** No rotation on walls (`referenceWall` is meaningless); diagonal-45 and herringbone
   still rotate their own lattice as on a floor.
2. **Vertical offset.** With `startHeight = s`: choose `offsetY` so a horizontal joint lies at
   elevation y = s — the same computation 011 uses for *full tiles from an edge* along a horizontal
   edge (`fullTilesFromEdgeAxis`), with a virtual edge at y = s. Hexagon, herringbone, diagonal
   have no continuous horizontal joint → the start height is refused for them with the reason
   (as 011 refuses them for full-tiles-from-edge).
3. **Horizontal offset.** By alignment: `center-tile` / `center-grout` about the anchor (default:
   run centre) via `computeAlignmentOffset` on a synthetic `Room` with a point anchor;
   `optimize` → `optimize(room, tile, { …config, lockOffsetY: offsetY })`, searching x only.
4. **Wrap vs restart.** Wrap: one `(offsetX, offsetY)` for every panel. Restart at corner k:
   panels after k recompute `offsetX` about their own centre (or a feature anchor on them);
   `offsetY` is never recomputed (AC-3.4).
5. **Per panel.** `computeLayout(panelRoom, tile, offsetX, offsetY, weights)`. A tile that crosses
   a panel boundary is clipped by each panel separately and counted once per piece — exactly the
   wrap behaviour of AC-4.1, at no extra cost.
6. **Holes (AC-2.3).** Before clipping, a feature whose rectangle lies strictly inside one tile's
   original (0.5 mm tolerance) is removed from that panel's holes and recorded as
   `RunHole { panelId, featureId, tileId, size, fromLeft, fromBottom }`; the tile stays full. With
   grout, "inside one tile" means inside the tile face, not the joint.

*As built (T2):* a run is laid through `optimizeGroup` / `layoutGroup` — its panels are a pattern
group's members — so the search, scoring and budget are the group's. The ledger puts a course's
**bottom edge** on the start height (the first full course sits on the board); the joint is
below it. `coursesOf(tile)` gives the course pitch (tile + grout; basketweave: its block B) and
`bottomCourse` the cut height of the course under the ledger (0 = ledger on the floor). With a
start height, *full tiles from* a horizontal edge yields to the ledger. A restarted segment is set
out about its own centre unless the anchor is on it.

`optimize` gains `lockOffsetY?: number` in `OptimizationConfig`: the coarse and fine searches
sample x only. Default absent → byte-identical to today (AC-8.1, proved by hash test).

```ts
export interface RunLayout {
  runId: string;
  panels: { panelId: string; x0: number; result: LayoutResult }[];
  holes: RunHole[];
  /** Summed over panels; waste and smallest cut over the run */
  total: LayoutResult;   // tiles = [] (the panels hold them); counts, area, waste filled
  ledger?: { height: number; bottomCourse: number };  // bottomCourse = cut height of the course below
  issues: { panelId: string; featureId?: string; message: string }[];
}
```

*As built (T3):* holes are detected after the set-out is found and the panel is laid again at the
same frame and offset with the feature left in (`runSurfaces(run, { drilled })`); the search
itself saw the valve as a cut. `RunLayout.panels[i]` carries `setOut` and `offset` so the joint
lattice can be rebuilt for the niche check.

## Niche on the joints (AC-2.4)

For a niche (x, y, w, h) and courses at `offsetY + k·(th + g)`: distance from each of its left,
right, bottom edges to the nearest joint centre line. If any is in (0, 0.25·tile) the helper
`nicheSnap(run, layout, featureId)` returns the nearest position where left and bottom sit on
joints (joint centre lines); width is kept unless right then misses by more than 25 %, in which
case width is rounded to whole pitches (joint centre to joint centre) and reported. Side snapping
only for patterns with unbroken vertical joints (grid, checkerboard, basketweave); an offset bond
snaps the bottom only. Warnings live in `walls/warnings.ts` (`runWarnings`) as data, worded by the
client ("niche 12 in → 11⅞ in"). Pure, unit-tested.

## Cuts and set-out

- `cutPieces` runs per panel; `CutPiece.panelId` added and part of the group key only for display
  (the same size on two panels is still one cut group with a count — installers batch cuts).
- `RunHole` rows: kind `hole`, size, *centre from tile left / bottom*.
- Set-out per run: the ledger line (y = startHeight) on every panel, labelled with its height; one
  plumb line per panel through the nearest continuous vertical joint to the panel's centre.
  *As built (T8):* not `setOutLines` — its candidates include joints past the outline, which no
  tile crosses, so on a 36 in wall in a ⅓ bond the "unbroken" joint was off the wall. `runSetOut`
  takes only joints inside the wall, prefers one no tile crosses, else the nearest. Holes are
  labelled "Hole 1…", not H1 (cut letters run A–Z).

## Worker

New message `LayoutRunRequest { kind: 'layout-run', run, surfaces, config, requestId }` →
`RunLayoutResponse`. Debounced 150 ms like floors; the run being edited is the only one laid;
others reuse their last `RunLayout` (`runLayouts: Record<runId, RunLayout>` in the store, never
persisted).

## Store (`client/src/store/tileFlowStore.ts`)

- `wallRuns: WallRun[]`, `activeRunId: string | null`, `runLayouts`.
- `view: 'floor' | 'walls'` — the canvas shows the floor or the active run's elevation.
- Actions: `addRun(preset)`, `deleteRun`, `renameRun`, `updatePanel`, `addPanel`, `removePanel`,
  `movePanel`, `addFeature`, `updateFeature`, `deleteFeature`, `setStartHeight`, `setRunAnchor`,
  and the tile setters writing to the active run while `view === 'walls'` (same pattern as
  `patchActive` for plan rooms). Run edits join the outline undo history (`HistoryEntry` gains
  `wallRuns`).

## Client

- **Sidebar.** A *Walls* section under the floor's steps: list of runs (+ preset menu); for the
  active run: panels table (width, height, corner, continuity), features list, start height field,
  then the existing Tile step and Stats card bound to the run.
- **Canvas.** `components/Canvas/WallRunView.tsx` — Konva, same shell as `ElevationView`; panels
  side by side with a gap of 0 and a dashed corner line; tiles drawn like `TileCanvas` (reuse its
  tile-colour helpers); features with handles; ledger line; dimensions per panel.
- **Plan.** Room context menu *Tile walls…* → pick walls in order on the plan → `addRun` with
  `source` panels.
- **Start card.** Adds *Shower* and *Backsplash* examples (single-room projects with one run each).
- **Print.** `SetOutSheet.tsx` renders `WallRunPage` per run after the floor pages.
- **AI panels.** Brief/Estimate: a one-line note when `view === 'walls'`. Assistant: prompt and
  tools unchanged — the model has no wall tools, so it cannot act on a run (Constitution II); the
  existing whitelist already drops anything else.

## Persistence

- `server/prisma/schema.prisma`: `walls Json?` on `Project`, applied with `prisma db push` like
  every earlier column (the repo keeps no migrations).
- `server/src/validation.ts`: `WallRunSchema` (ids, ≤ 8 panels, ≤ 30 features per panel, sizes
  1 mm–20 m, references: `source.wallId` and `roomId` exist in the plan when one is sent, anchor
  feature ids exist) and `walls: z.array(WallRunSchema).max(20).nullish()` on create/update.
- `useProjectActions.ts` saves `walls` (null when none) and loads them; an unknown field from a
  newer client is ignored, as `plan` versions are.

## Decisions

| Decision | Why |
|---|---|
| Unfold the run into one plane | Wrap round inside corners falls out of clipping; no 3D. |
| Runs are standalone, panels may link to plan walls | Most wall jobs (a backsplash, a shower) are measured on their own; a plan is optional in this app. |
| Feature ids, not indices | Plan-sourced features are regenerated; anchors must survive that. |
| No tile-thickness at inside corners | Within installer tolerance; keeps panel widths = measured widths. |
| Start height locks y only | It is a physical ledger; the optimiser must not move it. |
| Wall AI deferred | Keeps the spec engine-only; the brief/estimate prompts would need new versions (Constitution VI). |
