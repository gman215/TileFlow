# 014 — Wall Tiling · Tasks

- [x] **T0 — Branch.** `feat/014-wall-tiling` from an up-to-date `main`. (Constitution VIII)
      *Done 2026-11-21: cut from `main` at `73d81dc`, which matched `origin/main`.*

### Engine

- [x] **T1 — Types and surfaces.** `WallRun`, `WallPanel`, `WallFeature`, `RunAnchor`, `RunLayout` in
      `packages/geometry/src/types/index.ts`; `runSurfaces` and `toElevation` in
      `packages/geometry/src/walls/surface.ts`; export from `index.ts`.
      *Verify:* unit tests (`walls.test.ts`) — a 3-panel shower (60 + 36 + 60 in × 96 in) gives
      three rooms at x0 = 0, 60, 96 in; a valve becomes a 32-gon hole; an overlapping or
      out-of-panel feature is flagged and not a hole; y flips and back are exact. (AC-1.1, 1.2, 2.1, 2.2)
      *Verified 2026-11-21: 12 tests in `walls.test.ts` — shower panels at x0 = 0, 60, 96 in, each a
      plain rectangle room at the origin; a shorter panel sits at the run's floor; a 7 in valve is a
      32-gon hole centred 48 in up, area within 0.7 % of the circle; a niche lands the right way up;
      an out-of-panel window and the later of two overlapping features are flagged and not laid;
      touching features are not an overlap; a door from the floor notches the outline; a full-width
      feature, or two that split the panel, are refused; the engine tiles exactly the panel area less
      its features. The flip is exact to 1e-9 mm (not bit-exact: H − (H − y) can differ in the last
      binary digit). Suite 299/299; geometry, client and api typechecks clean.*
- [x] **T2 — Layout, start height, wrap/restart.** `layoutRun` in `walls/layout.ts`;
      `lockOffsetY` in `optimize`.
      *Verify:* unit tests — with start height s, a horizontal joint is at s on every panel, in
      grid, every offset bond, checkerboard and basketweave; hexagon/herringbone/diagonal refuse it
      with a reason; Least waste never moves y; wrap: Σ clipped area = tiled area and a tile across
      an inside corner yields one piece per panel; restart re-centres the next panel only; centre a
      tile/joint about run, panel, feature and point anchors; with no `lockOffsetY` and no runs,
      floor layouts hash identically to `main`. (AC-3.1–3.4, 4.1–4.3, 8.1)
      *Verified 2026-11-22: 31 more tests in `walls.test.ts` + `walls-floor-regression.test.ts` — with
      a 1000 mm ledger over panels of 2400/2400/1800 mm, grid, ½/⅓/¼ offset, checkerboard and
      basketweave each put a course bottom exactly on the ledger and no tile across it, on every
      panel, under Centre a tile, Centre a joint and Least waste (18 cases); moving the ledger 50 mm
      moves the courses 50 mm under Least waste; herringbone, diagonal and hexagon refuse it ("no
      level joint") and still lay; bottom course 394 mm for 600 + 3 mm courses at 1000 mm. Wrap:
      laid area = tiled area (grout 0), every tile across the corner is one piece on each panel, the
      column lattice is the same on both. Restart: panel A unchanged, panel B centred on its own
      centre, courses identical. Centre a tile / joint about the run, a panel, a niche and a point;
      full tiles from a niche bottom; a missing anchor feature falls back with one issue.
      `optimize`, `optimizeGroup` and `computeLayout` hash identically to `main` (73d81dc) over all
      nine patterns, measured in a `main` worktree. Suite 331/331; typechecks clean.*
- [x] **T3 — Holes, niche snap, bottom-course check.** `RunHole` detection; `nicheSnap`;
      `ledger.bottomCourse` and the ⅓ warning with a suggested height.
      *Verify:* unit tests — a 7 in valve inside a 12 × 24 tile is a hole, the tile stays full and
      its centre is measured from two tile edges; a valve on a joint is an edge cut; a niche 1 in off
      a joint snaps onto it and reports any width change; a start height leaving a 2 in bottom
      course warns and the suggestion gives ≥ ½ tile. (AC-2.3, 2.4, 3.3)
      *Verified 2026-11-22: 8 tests — a 7 in valve centred in a 12 × 24 tile is one hole, 6 in from
      the tile's left and 12 in from its bottom, the tile full and the counts equal to a bare wall;
      off-centre it measures 8 in / 17 in; on a joint crossing it cuts the four tiles round it. A
      niche 1 in off the joints snaps onto both and the warning clears; 1½ tiles wide it reports
      the width change to a whole number of tiles; well off a joint, or an offset bond's side, says
      nothing. A ledger leaving a 2 in bottom course warns, and the suggested height gives a full
      bottom course (or none) and clears it. Suite 339/339; typechecks clean.*
- [x] **T4 — Cuts and set-out for runs.** `CutPiece.panelId`, hole rows, ledger and plumb lines.
      *Verify:* unit tests — per-panel cuts reconcile to the run's cut count; the same size on two
      panels is one group; holes listed apart; one plumb line per panel on a continuous joint.
      (AC-6.2, 6.3)
      *Verified 2026-11-22: 5 tests — in a 3-wall shower with a valve and a niche, each panel's
      pieces cover exactly its cut tiles and the run's pieces its total; mirrored side walls share
      cut groups; drilled valves are H1/H2 in panel order and never in the cut pieces; one plumb line
      per panel on a joint no tile crosses, within half a pitch of the panel centre, with the 400 mm
      ledger; an offset bond's plumb is on a joint, a hexagon's is a point line. `runCutList` and
      `runSetOut` in `walls/cuts.ts` reuse `cutPieces`, `groupCuts` and `setOutLines` unchanged.
      Suite 344/344; typechecks clean.*

### App

- [x] **T5 — Store, worker, persistence.** `wallRuns`, `activeRunId`, `view`, run actions, undo;
      `layout-run` worker message; Prisma `walls` column + migration; `WallRunSchema`; save/load.
      *Verify:* browser + Postgres — add a shower run, edit it, undo/redo restores each step;
      save → reload keeps runs exactly; a project with no runs saves `walls: null` and its floor
      payload is unchanged; the server rejects a run naming a missing feature or plan wall.
      (AC-1.4, 8.2, 8.3)
      *Verified 2026-11-22 in headless Chromium against the dev servers and Postgres, 16 checks: a
      shower run is added, shown and laid by the worker (3 panels, 17 full + 60 cut); four edits
      (panel width, niche, 1000 mm ledger, pattern) undo and redo step by step; the pattern change
      in the walls view goes to the run and the floor's room, tile and count stay put; Create
      stores the runs in Postgres and reload + Load brings them back (to 1e-9 mm — `Json` returns
      96 × 25.4 = 2438.3999999999996 as 2438.4, as plans already do) and lays them again; a
      floor-only project saves `walls: null`; the server refuses an anchor on a missing feature
      and a panel linked to a missing plan wall, and accepts a valid run. Found and fixed: undoing
      a run edit in a single-room project cleared the floor's layout for good (`restore` nulled it
      even when the room had not changed, and the worker only re-lays on a change). Schema via
      `prisma db push` (the repo has no migrations), adding a nullable `walls Json?`. Suite
      344/344; client, server and api typechecks clean.*
- [x] **T6 — Walls sidebar and elevation canvas.** Presets, panels table, features list, start
      height; `WallRunView.tsx` with tiles, corners, features (drag, snap, red when refused), ledger,
      dimensions; Tile step bound to the run; floor/walls view switch.
      *Verify:* in the browser — each preset lays in every 013 pattern; dragging a niche re-lays
      within the debounce and stays live; an overlapping feature turns red and is not laid; the
      niche and bottom-course warnings appear and their buttons fix the layout; screenshots
      reviewed in both unit systems. (AC-1.1–1.5, 2.1–2.4, 3.1–3.4, 4.1–4.3)
      *Verified 2026-11-22 in headless Chromium, 20 checks, through the UI: each preset (Shower,
      Tub surround, Backsplash, Single wall) lays on every wall in all nine patterns (36 lays); a
      niche added from the panel's menu drags on the canvas, snapped, re-laying 45 ms into the drag
      and settling after release, and one Ctrl+Z puts the whole drag back; a second niche on the
      first is refused and named; a niche 1 in off the joints warns and "Line up with the joints"
      clears it; a 40 mm bottom course warns and "Use …" gives a full one; Ctrl+Z / Ctrl+Shift+Z work
      in the walls view; no floor toolbar over the elevation; Floor returns to the floor; no page
      errors. T5's 16 checks re-run green. Screenshots reviewed in imperial and metric.
      Found and fixed: (1) the floor canvas's toolbar, legend and zoom drew over the elevation — the
      walls view now replaces the floor canvas, and handles undo/redo, `?` and `[` itself; (2) a
      niche flew ~4× too far — Konva reports a total, not a step; (3) during a drag the run only
      re-laid on release — the 40 ms debounce reset on every mouse move, so it now throttles while
      dragging; (4) a layout landing mid-drag snapped the niche back — Konva re-bases its drag
      offset on re-render, so drags are measured from the pointer; (5) feature, height and ledger
      labels were unreadable over tile — moved inside the feature, to the margin, and above the
      line. Suite 344/344; typechecks clean.*
- [x] **T7 — Runs from the floor plan.** *Tile walls…* on a plan room; panel widths from finish
      faces; 009 windows and doors as features; follow-on edits; unlink on delete.
      *Verify:* in the browser — on the apartment example, the bath's three walls become a run
      whose widths equal the room's clear dimensions; moving a window in the plan moves it on the
      elevation; lengthening a wall resizes its panel; deleting a wall unlinks the panel with one
      notice. (AC-5.1–5.3)
      *Verified 2026-11-22: 11 unit tests in `walls-plan.test.ts` (on the 12 × 10 ft 2×4 rectangle:
      the face is the 139½ in clear side, left to right as you face it; three walls picked in any
      order chain left → back → right with inside corners; a non-adjacent pick is refused; an
      L-room's notch gives an outside corner; a window lands at its rough opening 51¾ in from the
      panel's left, is cut at a 60 in panel's top and left off an 18 in one; moving it 2 ft or
      pushing the wall out 2 ft moves / widens the panel by 24 in and the run lays; a lost wall keeps
      the stored width). In headless Chromium, 15 checks on the apartment example: the picker lists
      the Bath's 4 walls round the room; three become a linked run whose widths are the Bath's clear
      dimensions (1994.7 / 2909.1 / 1994.7 mm) with inside corners, laid; a window added in the
      plan appears on the back wall and is listed as from the plan; moving it 150 mm in the plan
      moves it 150 mm on the elevation, and it does not drag there; lengthening a side wall by 200 mm
      widens both side panels by 200 mm; deleting a wall opens the Bath, so all three unlink at
      their widths with one notice ("The walls of Bath walls are no longer in the plan — kept at
      the last width."), not repeated; undo brings the wall and the links back. T5 (16) and T6 (20)
      re-run green. Screenshot reviewed: window and door cut from the panels, courses round the
      corners. Suite 355/355; typechecks clean.*
- [x] **T8 — Counts, cut list, sheet, takeoff.** Run stats card and order (boxes, per-colour);
      cut list drawer and CSV with Panel column and holes; set-out sheet run page; plan totals and
      takeoff rows; AI panel notes; Start card *Shower* and *Backsplash* examples.
      *Verify:* in the browser — shower run: card order = ⌈placed × 1.1⌉ and boxes match 012; CSV
      opens with Panel and hole rows; sheet PDF has one page per run with ledger, plumb lines,
      features and cut list, no page overflows; floor sheet unchanged; Brief/Estimate show the
      floors-only note; the assistant leaves the run untouched when asked to change it.
      (AC-6.1–6.4, 7.1)
      *Verified 2026-11-22 in headless Chromium, 23 checks: Start card "Shower" opens a 36/60/36 in
      run with a niche and a valve on a 60 × 36 in floor; the run card orders ⌈77 × 1.1⌉ = 85, and
      8 per box gives 11 boxes, 3 spare (saved against the wall tile's product); set out on the valve
      it is a drilled hole; the cut drawer lists cuts with their walls and the hole; the CSV has a
      BOM, a Walls column and a "Hole 1" row, and its pieces add up to the run's 64; the sheet has
      one wall page after the floor's — ledger at 600 mm, P1–P3 plumb lines, niche, order, cut list
      — with no page or side column overflowing; the floor's page is byte-identical with and without
      the run; Estimate and Assistant say they work on the floor, the run card's Brief is off with
      the reason; asked live for "herringbone, 3 × 12" with the walls open, the assistant changed
      the floor (grid → herringbone) and left the run untouched; "Kitchen backsplash" opens an 18 in
      subway run; on the apartment, plan totals and the takeoff show the walls as their own row.
      T5 (16), T6 (20), T7 (15) re-run green. Sheet screenshot reviewed.
      Found and fixed: (1) with a run open, the assistant's tools would have written to the run —
      `runToolCall` now runs them against the floor; (2) holes labelled H1 collided with cut letter
      H — now "Hole 1"; (3) on the 36 in side walls of a ⅓-bond shower, every plumb line landed on
      the back wall (−17⅞ in from one edge) — 012's picker counts a joint past a narrow outline as
      unbroken, so walls pick only joints inside the wall (regression test added; the floor picker
      is unchanged). Suite 356/356; typechecks clean.*

### Close-out

- [x] **T9 — Full verification.** Every AC; `GEMINI_API_KEY` unset; slow-3G throttle; regression of
      the 012 and 013 browser scripts and examples; `npm test`, typechecks (api, client, server),
      production build, key-leak grep; README feature list and ROADMAP status.
      *Verified 2026-11-22: see Result.*

### Result — 2026-11-22

All 10 tasks verified. Engine: geometry 356/356 (69 new across `walls.test.ts`,
`walls-plan.test.ts` and `walls-floor-regression.test.ts`); `optimize`, `optimizeGroup` and
`computeLayout` hash identically to `main` over all nine patterns. Browser (headless Chromium,
dev servers, Postgres): store/persistence 16, walls UI 20, plan links 15, output 23, panel controls
and limits 9; close-out 22 normal, 22 under slow 3G (400 ms, 400 kbit/s), 24 with
`GEMINI_API_KEY` unset (health `configured: false`; the assistant explains itself, walls still
lay). The close-out opens every Start card example — the four floors and the two new wall ones —
and checks each one's layout, cut list and sheet (no page overflows). It stands in for the
012/013 browser scripts, which were never committed. Typechecks (api, client, server), the
production build and the key-leak grep are clean.

| AC | Verified by |
|---|---|
| 1.1 presets | T1 surfaces; T6 every preset × 9 patterns; T8 Start card examples |
| 1.2 panels, corners | T1; T9 reorder, remove (not the last), inside/outside, wrap/restart, ≤ 8 |
| 1.3 own tile settings | T5 pattern change goes to the run, not the floor; T6 all patterns |
| 1.4 both project kinds, ≤ 20, saved | T5 save → reload (Postgres); T7 in a plan; T9 the 20-run limit |
| 1.5 elevation view | T6 (screenshots, both unit systems); T7 |
| 2.1 feature kinds | T1 (valve circle, niche rect); T6 add from the menu; T8 example niche + valve |
| 2.2 drag, refuse | T1 out-of-panel / overlap / split; T6 drag live + snapped, overlap red |
| 2.3 drilled holes | T3; T8 drawer, CSV, sheet |
| 2.4 niche on the joints | T3; T6 warning and its fix |
| 3.1–3.4 ledger, level courses | T2 (18 pattern × alignment cases); T3 sliver + fix; T6 |
| 4.1–4.3 corners, anchors | T2 wrap / restart / anchors / full tiles from an edge |
| 5.1–5.3 plan links | T7 (engine 11, browser 15) |
| 6.1 run card | T8 order ⌈77 × 1.1⌉ = 85, 11 boxes |
| 6.2 cut list | T4; T8 drawer + CSV reconcile |
| 6.3 sheet page | T8 (and the floor page byte-identical with or without runs) |
| 6.4 totals, takeoff | T8 their own rows, boxed apart |
| 7.1 AI floors only | T8 notes; live assistant changed the floor, not the run |
| 7.2 no key | T9 no-key run |
| 8.1 floors unchanged | T2 hash vs `main`; T8 floor sheet identical |
| 8.2 old projects | T5 floor-only project saves `walls: null`; loader treats a missing field as no runs |
| 8.3 live in the worker | T5 worker; T6 re-lay 45 ms into a drag (throttled) |

Fixed or changed along the way:
- Undoing a run edit in a single-room project cleared the floor's layout for good (T5).
- The floor canvas's toolbar drew over the elevation — the walls view replaces it (T6).
- Drags: summed Konva totals (flew 4×), a debounce that starved during a drag, and an offset
  re-based by mid-drag renders (snapped back) — now throttled and measured from the pointer (T6).
- The assistant's tools would have written to an open run — they act on the floor (T8).
- Hole labels H1… collided with cut letter H — now "Hole 1" (T8).
- Plumb lines on narrow walls in an offset bond landed off the wall — walls pick only joints
  inside the wall (T8). The floor's start-line picker has the same blind spot (it counts a joint
  past the outline as unbroken); left unchanged here, noted for a later spec.

Limits, stated: rectangular walls only; niche interiors, trim and sloped walls are later specs;
wall tile is not added to floor tile in orders (015); the brief and estimate cover floors only.
