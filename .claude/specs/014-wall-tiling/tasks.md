# 014 — Wall Tiling · Tasks

- [x] **T0 — Branch.** `feat/014-wall-tiling` from an up-to-date `main`. (Constitution VIII)
      *Done 2026-11-21: cut from `main` at `73d81dc`, which matched `origin/main`.*

### Engine

- [ ] **T1 — Types and surfaces.** `WallRun`, `WallPanel`, `WallFeature`, `RunAnchor`, `RunLayout` in
      `packages/geometry/src/types/index.ts`; `runSurfaces` and `toElevation` in
      `packages/geometry/src/walls/surface.ts`; export from `index.ts`.
      *Verify:* unit tests (`walls.test.ts`) — a 3-panel shower (60 + 36 + 60 in × 96 in) gives
      three rooms at x0 = 0, 60, 96 in; a valve becomes a 32-gon hole; an overlapping or
      out-of-panel feature is flagged and not a hole; y flips and back are exact. (AC-1.1, 1.2, 2.1, 2.2)
- [ ] **T2 — Layout, start height, wrap/restart.** `layoutRun` in `walls/layout.ts`;
      `lockOffsetY` in `optimize`.
      *Verify:* unit tests — with start height s, a horizontal joint is at s on every panel, in
      grid, every offset bond, checkerboard and basketweave; hexagon/herringbone/diagonal refuse it
      with a reason; Least waste never moves y; wrap: Σ clipped area = tiled area and a tile across
      an inside corner yields one piece per panel; restart re-centres the next panel only; centre a
      tile/joint about run, panel, feature and point anchors; with no `lockOffsetY` and no runs,
      floor layouts hash identically to `main`. (AC-3.1–3.4, 4.1–4.3, 8.1)
- [ ] **T3 — Holes, niche snap, bottom-course check.** `RunHole` detection; `nicheSnap`;
      `ledger.bottomCourse` and the ⅓ warning with a suggested height.
      *Verify:* unit tests — a 7 in valve inside a 12 × 24 tile is a hole, the tile stays full and
      its centre is measured from two tile edges; a valve on a joint is an edge cut; a niche 1 in off
      a joint snaps onto it and reports any width change; a start height leaving a 2 in bottom
      course warns and the suggestion gives ≥ ½ tile. (AC-2.3, 2.4, 3.3)
- [ ] **T4 — Cuts and set-out for runs.** `CutPiece.panelId`, hole rows, ledger and plumb lines.
      *Verify:* unit tests — per-panel cuts reconcile to the run's cut count; the same size on two
      panels is one group; holes listed apart; one plumb line per panel on a continuous joint.
      (AC-6.2, 6.3)

### App

- [ ] **T5 — Store, worker, persistence.** `wallRuns`, `activeRunId`, `view`, run actions, undo;
      `layout-run` worker message; Prisma `walls` column + migration; `WallRunSchema`; save/load.
      *Verify:* browser + Postgres — add a shower run, edit it, undo/redo restores each step;
      save → reload keeps runs exactly; a project with no runs saves `walls: null` and its floor
      payload is unchanged; the server rejects a run naming a missing feature or plan wall.
      (AC-1.4, 8.2, 8.3)
- [ ] **T6 — Walls sidebar and elevation canvas.** Presets, panels table, features list, start
      height; `WallRunView.tsx` with tiles, corners, features (drag, snap, red when refused), ledger,
      dimensions; Tile step bound to the run; floor/walls view switch.
      *Verify:* in the browser — each preset lays in every 013 pattern; dragging a niche re-lays
      within the debounce and stays live; an overlapping feature turns red and is not laid; the
      niche and bottom-course warnings appear and their buttons fix the layout; screenshots
      reviewed in both unit systems. (AC-1.1–1.5, 2.1–2.4, 3.1–3.4, 4.1–4.3)
- [ ] **T7 — Runs from the floor plan.** *Tile walls…* on a plan room; panel widths from finish
      faces; 009 windows and doors as features; follow-on edits; unlink on delete.
      *Verify:* in the browser — on the apartment example, the bath's three walls become a run
      whose widths equal the room's clear dimensions; moving a window in the plan moves it on the
      elevation; lengthening a wall resizes its panel; deleting a wall unlinks the panel with one
      notice. (AC-5.1–5.3)
- [ ] **T8 — Counts, cut list, sheet, takeoff.** Run stats card and order (boxes, per-colour);
      cut list drawer and CSV with Panel column and holes; set-out sheet run page; plan totals and
      takeoff rows; AI panel notes; Start card *Shower* and *Backsplash* examples.
      *Verify:* in the browser — shower run: card order = ⌈placed × 1.1⌉ and boxes match 012; CSV
      opens with Panel and hole rows; sheet PDF has one page per run with ledger, plumb lines,
      features and cut list, no page overflows; floor sheet unchanged; Brief/Estimate show the
      floors-only note; the assistant leaves the run untouched when asked to change it.
      (AC-6.1–6.4, 7.1)

### Close-out

- [ ] **T9 — Full verification.** Every AC; `GEMINI_API_KEY` unset; slow-3G throttle; regression of
      the 012 and 013 browser scripts and examples; `npm test`, typechecks (api, client, server),
      production build, key-leak grep; README feature list and ROADMAP status.
