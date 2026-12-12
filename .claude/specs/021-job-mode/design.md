# 021 — Job Mode · Design

## Shape of the change

```
LayoutResult + SetOut (setOutLines, as the sheet) ──▶ jointMarks()     ─┐
RunLayout + RunSetOut (runSetOut)                 ──▶ runJointMarks()  ─┤  engine, pure, tested
                                                                        │  packages/geometry/src/cuts/joints.ts
CutList / RunCutList (012 / 014, unchanged) ──▶ useJobData(scope) ──▶ JobMode overlay (components/Job/)
                                                     │                  ├─ Cuts  : rows + ticks + locate thumbnail
                         localStorage ◀── useTicks ──┘                  ├─ Marks : story pole per start line / wall
                                                                        └─ Sheet : one-column set-out essentials
```

All numbers come from the engine (Constitution I). The client formats them (`cutLength`,
`setOutLength`) and draws. No store field, AI route, prompt or dependency is added.

## Engine — `packages/geometry/src/cuts/joints.ts`

New file (015 edits `cuts/index.ts`; keeping out of it keeps that merge clean). Exported from the
package index with one appended line.

```ts
export interface JointMark {
  /** Signed distance from the start line along its normal, mm — 0 is the line itself */
  at: number;
  /** From the farthest wall on the line's −normal side: toNeg + at */
  fromNeg: number;
  /** From the farthest wall on the +normal side: toPos − at */
  fromPos: number;
}

export interface LineMarks {
  id: 'A' | 'B';
  /** continuous: every listed joint runs unbroken across the room
   *  course:     the joints are staggered; listed for one course only (see `course`)
   *  none:       no straight joint (herringbone, hexagon) — `reason` says so */
  status: 'continuous' | 'course' | 'none';
  marks: JointMark[];          // ascending `at`: from the −side wall to the +side wall
  reason?: string;
  /** Parallel joints inside the room that a tile crosses somewhere — not listed (basketweave) */
  broken: number;
  /** For `course`: measured along the other line, in the course on `side` of it */
  course?: { along: 'A' | 'B'; side: Vec2 };
  /** 45° diagonal: measured on the pattern's own axes, square to the line, not along a wall */
  diagonal: boolean;
}

export function jointMarks(setOut: SetOut, result: LayoutResult, tile: TileConfig): [LineMarks, LineMarks];
```

**Joints from the placed tiles.** As `setOutLines` reads its candidates, but over *every* placed tile
(`!isOutside`), not the nearest 12: each `original` edge parallel to the line gives a joint centre
`s = (mid − base)·n ± grout/2` (outward from the tile's centroid). Positions closer than 0.05 mm are
one joint. Only `−toNeg < s < toPos` is kept, plus the line itself. This is exact: no pitch is ever
multiplied or summed, so a mark 4 m out carries no accumulated error.

**Continuous.** The same test as `setOutLines`: no placed tile's `original` straddles `s` by more than
0.5 mm on both sides. Listed joints are the continuous ones; the rest are counted in `broken`.

**Staggered (offset bonds' cross joints).** When no joint parallel to the line is continuous, the
marks come from one course: the tiles that straddle the position just past the *other* line
(`grout/2 + 1 mm` along that line's normal) — the course a tape laid along the other line touches.
Continuity is then tested among that course's tiles only. `status: 'course'`, `course.along` names
the other line and `course.side` the direction (the client words it with `sideWord`).

**None.** `tile.pattern` is herringbone or hexagon, or the line is not `onJoint`: no marks, a reason.

**Wall runs.**

```ts
export interface PanelMarks {
  panelId: string;
  /** Level joints: elevation height from the panel bottom; from the ledger when there is one */
  heights: { status: 'continuous' | 'none'; reason?: string; marks: { height: number; fromLedger?: number }[] };
  /** Vertical joints, from the panel's plumb line and its left / right edges */
  across: {
    status: 'continuous' | 'course' | 'none';
    reason?: string;
    marks: { fromPlumb: number; fromLeft: number; fromRight: number }[];
    /** For `course`: the elevation height the measured course sits at */
    courseAt?: number;
  };
}
export function runJointMarks(run: WallRun, layout: RunLayout, setOut: RunSetOut, surfaces?: RunSurfaces): PanelMarks[];
```

Per panel, in panel-local engine coordinates (y down from the panel top; height = `panel.height − y`):
- **Heights** — `coursesOf(tile)` gives the reason when the pattern has no level joint (herringbone,
  diagonal, hexagon). Otherwise the continuous horizontal joints of that panel's tiles, strictly
  between floor and top, ascending; `fromLedger = height − ledger` with a ledger.
- **Across** — no marks when the plumb is not `onJoint`. Else continuous vertical joints strictly
  inside the panel; if none are continuous (an offset bond), the course resting on the ledger (or the
  bottom course) — `courseAt` says which.

Both reuse one internal `jointsAcross(tiles, base, normal, grout, lo, hi, strip?)`.

## Client — `client/src/components/Job/`

| File | Role |
|---|---|
| `JobMode.tsx` | Full-screen overlay via `createPortal` (z 100, white). Top bar: title, scope name, progress, **Exit**. Tabs: Cuts · Marks · Sheet. Capture-phase keydown as the sheet: Esc exits, single keys stopped. `#root` is `display: none` while open: the desk app is wider than a phone, and a mobile browser widens the layout viewport to fit it, dragging a `fixed inset-0` view off the screen (found in the 390 px check); the canvases re-measure through their ResizeObservers on exit. |
| `useJobData.ts` | Adapts the scope to one `JobData`: rows, drawing, set-out, marks, order. `floor` reads `useSheetRooms()` (exported from SetOutSheet — same frame and finish faces as the paper sheet); `run` reads the resolved run, `runSetOut`, `buildRunCutList`. |
| `ticks.ts` | Pure: `cutListSignature(rows)`, `ticksKey(project, scope, system)`, `readTicks`/`writeTicks` (try/catch storage), `bump(ticks, row, delta)` clamped to `[0, count]`, `progress()`. Plus the `useTicks` hook. Unit-tested in `client/tests/job-ticks.test.ts`. |
| `CutRows.tsx` | The rows: letter, size, kind, "3 of 5", −1 / +1 / All, tap row to locate. |
| `LocateThumb.tsx` | SVG thumbnail: outline, every piece pale, the group's pieces filled and lettered at `labelAt`. |
| `MarksView.tsx` | Story pole tables per start line (floor) or per wall (run). |
| `PhoneSheet.tsx` | One-column set-out essentials. |

```ts
type JobScope = { kind: 'floor' } | { kind: 'run'; runId: string };

interface JobRow {
  id: string;              // the cut letter, or 'Hole 1'
  kind: CutKind | 'hole';
  variant?: TileVariant;
  width: number; height: number;          // mm, the group's rounded size
  notch?: { width: number; height: number };
  round?: boolean;                        // a hole
  count: number;
  walls?: string;                         // runs: "Wall 1, Wall 3"
  pieces: { poly: Polygon; labelAt: Vec2 }[];   // drawing coordinates
}
```

**Ticks.** Key `tileflow.job.v1.<projectId ?? 'unsaved:' + projectName>.<'floor' | 'room:'+id | 'run:'+id>.<system>`;
value `{ sig: string, ticks: Record<rowId, number> }`. `sig` is an FNV-1a hash of every row's id,
kind, colour, size and notch (0.1 mm) and count, in order. Loaded ticks with a different `sig` and
any tick > 0 are **stale**: none are shown, the banner offers *Clear and start again*. The layout
object's identity is never used (the worker emits a new object on every recompute, AC-1.5). Ticking
is disabled while `isComputing`.

**Drawing coordinates.** Floor: the room's layout coordinates; outline = the sheet's `walls` (finish
faces in a plan), holes from the room shape. Run: run engine space (y down) — each panel's tiles
shifted by its `runSurfaces` origin, panels as rectangles. A piece's polygon is `tile.pieces[piece]`
(else `clipped`); a hole row highlights its tile.

**Responsive.** Mobile-first: a single column, rows `min-h-[56px]`, buttons `min-h-12 min-w-12`.
`md:` splits Cuts into list + sticky thumbnail; `lg:` caps the width. Base text 16 px, sizes 20 px
mono.

**Entry.** `StatsPanel` and `RunStatsPanel` each get a **Job** button and a local `jobOpen` state
beside `sheetOpen` (no store change).

## Decisions

- **Ticks in the browser, not the database.** Saving them with the project needs a Prisma column,
  server Zod and a migration — the riskiest merge of wave 1 — for a feature used on one phone at one
  job. localStorage keyed by project id survives reloads; the project database can carry it later
  (a crew share link needs it anyway).
- **Ticks keyed by letter + a signature, not by piece.** The installer cuts "five of B", not tile
  #312's second piece; counting by letter is what they tick. The signature makes a changed cut list
  refuse old ticks instead of mis-assigning them.
- **Unit system in the key.** Letters depend on the grouping step (1 mm vs 1/16 in); a separate key
  per system means switching units and back loses nothing.
- **Marks from placed tiles, over all of them.** `setOutLines` looks at 12 tiles near the point to
  pick a line; marks must cover the room, and reading them off the tiles keeps them true for every
  rectangular pattern (and honest for the ones without straight joints).
- **Staggered joints only for a named course.** A single list for an offset bond's cross joints
  would be wrong on every other course; one course, named, is right and still what a tiler marks.
- **Reuse the paper sheet's data.** `useSheetRooms` is exported from `SetOutSheet` (one keyword) so
  the phone sheet and the marks use the exact `SetOut` printed — no second derivation of the group
  frame or finish faces.
