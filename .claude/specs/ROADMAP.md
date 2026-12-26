# TileFlow AI — Roadmap

Index, sequencing and status for the Gemini integration. Start here.

## The idea in one paragraph

TileFlow already contains the hard part: a pure-TypeScript geometry engine that generates five tile
patterns, clips them against arbitrary drawn floor outlines with cut-outs, and runs a budgeted
two-phase optimizer to find the lowest-waste grid offset — all off the main thread. What it lacks
is a way in. You have to know what a ⅓ offset is, you have to draw your own L-shaped room corner by
corner, and when you get a result you have to interpret `smallestCutPiece` yourself. Gemini closes
those three gaps: it reads a photo of a floor plan and produces the outline, it turns
"12×24 herringbone squared to the window wall" into store mutations, and it turns a `LayoutResult`
into a brief an installer could work from. The engine keeps owning every number.

## Sequencing

```
001-ai-foundation  ──┬──▶ 002-photo-to-room       (vision → RoomShape)
   (blocks all)      ├──▶ 003-layout-assistant    (tool calling → store)
                     ├──▶ 004-installation-brief  (streamed, grounded)
                     └──▶ 005-cost-estimator      (structured output)
                                  │
                                  └──▶ Milestone 6 — demo narrative

002 ──▶ 007-upstream-resilience   (hardens the shared failure path; see its requirements.md)

008-floor-plan ──▶ 009-wall-framing   (walls & rooms, then studs, openings and takeoff)

009 + 011 + 013 ──▶ 014-wall-tiling   (elevations, anchors and every pattern, on walls)
014 ──▶ 020-wall-3d-view   (the same runs folded into 3D; pulls 019's 3D preview forward, walls only)
```

001 must be complete and verified before any feature spec starts. 002–005 are independent of each
other and can be built in any order; the order below is by demo impact.

## Status

| # | Spec | Branch | Status | Route | Model call |
|---|---|---|---|---|---|
| 001 | [ai-foundation](001-ai-foundation/) | `feat/001-ai-foundation` | **Complete (17/17)** | `GET /api/ai/health` | — |
| 002 | [photo-to-room](002-photo-to-room/) | `feat/002-photo-to-room` | **Complete (12/12)** — verified against live model calls 2026-09-12 | `POST /api/ai/room-from-image` | vision + structured output |
| 003 | [layout-assistant](003-layout-assistant/) | `feat/003-layout-assistant` | **Complete (12/12)** — verified in the browser 2026-11-08 on `gemini-3.5-flash-lite`, the default since 006 | `POST /api/ai/assistant` | tool calling, multi-turn |
| 004 | [installation-brief](004-installation-brief/) | `feat/004-installation-brief` | **Complete (11/11)** — verified in the browser 2026-11-08 on `gemini-3.5-flash-lite`, the default since 006 | `POST /api/ai/brief` | streaming text |
| 005 | [cost-estimator](005-cost-estimator/) | `feat/005-cost-estimator` | **Complete (11/11)** — verified in the browser 2026-11-08 on `gemini-3.5-flash-lite`, the default since 006 | `POST /api/ai/estimate` | structured output |
| 006 | Demo narrative | `feat/006-demo-narrative` | In progress (6/8) — README, GIF and `docs/DEMO.md` done; the two deployed-demo checks are blocked (see Milestone 6) | — | — |
| 007 | [upstream-resilience](007-upstream-resilience/) | `feat/007-upstream-resilience` | **Complete (8/8)** — provider refusals degrade to demo content | — | — |
| 008 | [floor-plan](008-floor-plan/) | `feat/008-floor-plan` | **Complete (21/21)** — walls, derived rooms, per-room layouts, pattern groups; verified in browser and against Postgres | — | — |
| 010 | [ux-onboarding](010-ux-onboarding/) | `feat/010-ux-onboarding` | **Complete (10/10)** — Start card & examples, one-gesture rooms, auto-rooms, toolbar & shortcuts, instruction line, stepped sidebar | — | — |
| 009 | [wall-framing](009-wall-framing/) | `feat/009-wall-framing` | **Complete (14/14)** — studs, openings, junction backing, takeoff, elevations; verified in browser and against Postgres | — | — |
| 011 | [layout-control](011-layout-control/) | `feat/011-layout-control` | **Complete (13/13)** — resizable sidebar, edit a wall's length on the wall, centre the layout on a feature (cut-out centre or edge, or a point) with full tiles from an edge; verified in the browser and against Postgres | — | — |
| 012 | [installer-output](012-installer-output/) | `feat/012-installer-output` | **Complete (8/8)** — dimensioned cut list (drawer, CSV, letters on the plan), printable set-out sheet with dimensioned start lines (PDF via the browser), order by the box; verified in the browser and against Postgres | — | — |
| 013 | [patterns-and-shapes](013-patterns-and-shapes/) | `feat/013-patterns-and-shapes` | **Complete (6/6)** — ¼ offset, basketweave, checkerboard (two colours, ordered apart), hexagon; the 33 % offset rule (ANSI A108.02); verified in the browser and against Postgres. Windmill, Versailles, chevron and random plank moved to 017 (they need several tiles per room) | — | — |
| 014 | [wall-tiling](014-wall-tiling/) | `feat/014-wall-tiling` | **Complete (10/10)** — wall runs unfolded round corners (wrap or restart), windows/niches/valves with drilled holes and niche-on-joints, ledger start height, runs linked to plan walls, run card, cut list, sheet page and takeoff rows; verified in the browser, against Postgres, without a key and on slow 3G | — | — |
| 015 | [ordering-accuracy](015-ordering-accuracy/) | `feat/015-ordering-accuracy` | **Complete (10/10)** — overage by pattern (10 % / 15 %), overridable per room and run; attic stock; one resolver for every order surface and the AI inputs (`BRIEF_V4`, `ESTIMATE_V2`); conservative offcut reuse in the engine, reported but not deducted; `Project.ordering`, with old projects pinned at 10 %. Verified in the browser, without a key and on slow 3G. Open: Postgres round trip (T3b), live brief and estimate (T6b). Combining floor and wall boxes stays out of scope | — | — |
| 016 | [shower-floors](016-shower-floors/) | `feat/016-shower-floors` | **Complete (10/10)**. A single floor can be a shower pan with a centre drain (draggable, grate on a joint / tile / free via 011's anchor) or a linear drain (along or across), ¼ in/ft editable, and a curb or curbless. The engine works out the level-perimeter envelope (planes, rise, facet slopes, mortar volume, and flags for steep / rise / low curb / curbless / not-star / outside). Tile suitability comes from the fold step against 1/32 in lippage (mosaic / cut / large format). The split layout gives slope-line and drain cuts lettered in the cut list, sheet and Job mode, with the order unchanged. There is an EJ171 movement-joint overlay on any floor, snapped to grout lines. A step-1 Shower floor choice, step-5 shower rows, order extras and the drain on Fill are added, and 3D shows the real slope. `Room.shower Json?` **needs db:push**. Plan rooms are out of scope | — | — |
| 017 | [borders-and-mixed](017-borders-and-mixed/) | `feat/017-borders-and-mixed` | **Complete (9/9)** — chevron (30/45/60°, left/right hands ordered apart), windmill, Versailles (one size, four pieces counted apart) and seeded random plank (≥ 6 in stagger, ⅓ over 18 in), with cuts, overage and 2D/3D drawing; a border band (1–4 rows, inset, mitred or butt) and a rug with an optional frame, the field clipped round them; each product through one resolver (`productLines`): stats card lines, cut list sections (b1/r1/f1), sheet, brief/estimate, one proposal surface per product with areas adding up to the floor; `Project.mix` (**needs `db:push`**); old patterns' layouts unchanged (pinned hashes); verified in the browser at 390 / 820 / 1280, without a key and on slow 3G | — | — |
| 018 | [on-site-use](018-on-site-use/) | `feat/018-on-site-use` | **Complete (10/11; T10 needs real devices)** — phone bottom sheet and tools bar, tablet drawer, desktop pixel-identical below the header; pinch / two-finger pan and finger drawing; feet-inch-fraction keypad with 1/16 rounding; laser meters in keyboard mode with Enter/Tab to the next wall; installable PWA with a hand-written service worker precaching every chunk (never `/api`); the open project kept in IndexedDB with restore, Synced / On device / Waiting badge and sync on `online` / visibility; AI offline reason; Sun mode; verified in headless Chromium at 390 touch, 820 touch and 1280, offline from a production build, without a key and on slow 3G | — | — |
| 019 | [visuals](019-visuals/) | `feat/019-visuals` | **Complete (9/9)** — tile colour or photo per product (floor/wall), checkerboard's dark tile, grout colour (match / mid grey / contrast), one Cuts / Finish switch for the canvas, elevation, 3D and the set-out sheet; saved with the project; verified in the browser (SwiftShader), against Postgres, without a key and on a slow save. The customer quote moved to 022 | — | — |
| 020 | [wall-3d-view](020-wall-3d-view/) | `feat/020-wall-3d-view` | **Complete (9/9)** — wall runs folded into 3D from the run's own layout: Flat / 3D switch (lazy chunk, main +3.9 KB), cuts or finish, recessed niches, plates, the plan room's floor, whole-wall cutaway, camera presets and keys, cut tips with same-letter highlight, save image, sheet thumbnail; verified in the browser (SwiftShader), without a key, on slow 3G and without WebGL | — | — |
| 021 | [job-mode](021-job-mode/) | `feat/021-job-mode` | **Complete (11/11)** — full-screen phone-first Job mode from the stats and run cards: tick-off cut rows (+1 / −1, "23 / 41 cut", kept per project / scope / units, refused for an older layout), locate drawing, story-pole marks from each start line and per wall (`jointMarks` / `runJointMarks` in the engine; staggered joints per named course, none for herringbone / hexagon), one-column phone sheet; verified in the browser at 390 and 820 px, without a key and on slow 3G | — | — |
| 022 | [customer-proposal](022-customer-proposal/) | `feat/022-customer-proposal` | **Complete (11/11)** — options A/B/C captured from the engine's layouts with Finish and 3D pictures, Recommended; installer prices saved with the project, extras (optional for the client to tick), tax and deposit in integer cents; branded customer page that prints to PDF, previewed before sharing; `/p/<token>` share link (192-bit token, `noindex`, phone-first, no planner code) with accept (acceptance record, not an e-signature) or request changes, versions and "accepted for an earlier version"; `Proposal` table + `Project.proposal` (**needs `db:push`**); verified in the browser, against Postgres, without a key and on slow 3G. Share links need the Express API reachable at `/api` (not on Vercel today) | `/api/projects/:id/proposals`, `/api/proposals/:token` | — |
| 023 | [guided-layout](023-guided-layout/) | `feat/023-guided-layout` | **Complete (11/11)** — five guided steps (What · Space · Tile · Start · Check) in every shell with a progress rail and a step line with Next; set-out choices as engine-drawn picture cards of this room (smallest cut, verdict, waste); a plain-words layout check with engine-checked one-click fixes and the job actions; `layoutQuality` / `evaluateSetOut` in the engine; "Show all controls" keeps the old sidebar | — | — |
| 024 | [3d-visuals](024-3d-visuals/) | `feat/024-3d-visuals` | **10/11** — PBR finish look (grout 1.5 mm below the face, softened edges, gloss/matte, soft shadows on Nice), swatch-true colours; the room around a run (painted wall, tub/counter, floor); floors in 3D (single room, plan room, whole-plan dollhouse) from the engine's own layout; easing camera, double-tap reset, tap tips; Auto/Fast/Nice quality; 3× save image, floor picture in proposals; all lazy (main +0.67 KB gz). T11 (≥30 fps on a real phone, real-GPU look) needs hardware | — | — |
| 025 | [wall-check](025-wall-check/) | `feat/025-wall-check` | **Complete (9/9)** — step 5 checks wall runs in plain words (why the waste, smallest cut and where, thin cuts, rows, corners, niche) with engine-checked one-click fixes (one undo step); step 4 picture cards along and up the walls; the run stats card says why; `runQuality` / `runVariants` / `chooseRunFixes` in the engine | — | — |
| 026 | [fast-measure](026-fast-measure/) | `feat/026-fast-measure` | **8/9** — photo of a hand sketch → walls as written (`ROOM_FROM_SKETCH_V1`), parsed and closed by the engine (`roomFromRuns`), confirmed field by field next to the photo; no key → type the sizes; Walk the walls (length + ↰/↱, Close it); keypad flows; step 2 surfaces it. T8 (a live model read) needs the key | `/api/ai/room-from-sketch` | — |
| 027 | [proposal-pricing](027-proposal-pricing/) | `feat/027-proposal-pricing` | **Complete (9/9)** — My prices (tile products, floor / wall / trim / each labour, materials by coverage, supplier) in the browser and in `Project.proposal.priceList`; options filled from it with the engine's quantities (015 boxes, areas, run trim length and niches), every line overridable; supplier order (copy, CSV, `mailto:`) from the proposal or Job mode; before photo beside the option's picture on the client page and PDF; no new column (**no `db:push`**) | — | — |
| 028 | [polish](028-polish/) | `feat/028-polish` | **Complete** — install tip and restored notice clear of the phone sheet and tablet drawer; refit after a typed size (never fights a drag, pan or zoom); 3D tile click on any step (card + "Show Wall n in the panel"); `GET /api/projects?view=summary` (179 KB → 0.9 KB for 4 projects), Load fetches by id; one live region | `/api/projects?view=summary` | — |
| 029 | [materials-takeoff](029-materials-takeoff/) | `feat/029-materials-takeoff` | **Complete (8/8)** — thinset and grout from the layout, no AI: the pattern's joint fraction × thickness × 1.6 kg/L, thinset by notch from the makers' charts, added up over the job and rounded once per product; thickness and notch per tile, saved in `Project.ordering` (**no `db:push`**); one resolver for the Materials panel (step 5), supplier order and set-out sheet, where My prices' own coverages win; verified in the browser at 360 / 820 / 1280, without a key and on slow 3G. and against Postgres. A walls-only job no longer counts the floor the app opened with ("Count the floor too" decides) | — | — |
| 030 | [device-projects](030-device-projects/) | `feat/030-device-projects` | **Complete (7/7)** — several projects kept in the browser (IndexedDB, same database version, 018's copy adopted), with or without a server: open, copy, rename, delete, export to a file and import; a missing backend saves on the device, a real server error is shown; an example no longer overwrites the open project; every waiting Save is sent, not only the open one (**no `db:push`**) | — | — |
| 031 | [plan-room-features](031-plan-room-features/) | `feat/031-plan-room-features` | **Complete** — borders, rugs and shower floors on floor-plan rooms, counted and drawn everywhere a single room's are, and kept when a room is converted to a plan; shower walls survive plan edits, a lost one is flagged; no shower in a shared pattern. Stored on the room in `Project.plan` (**no `db:push`**) | — | — |
| 032 | [niche-interiors](032-niche-interiors/) | `feat/032-niche-interiors` | **Complete (8/8)** — a niche tiled inside: back, sides, top, sill and up to 3 shelves, at its own depth, in the wall's tile (joints carried through) or its own; strips share tiles; one list of a run's products for the card, takeoff, options, supplier order, materials, sheet and Job mode; a niche priced each is not charged by the area too; a fold-out sheet page per niche; real tiles inside in 3D. Stored on the niche in `Project.walls` (**no `db:push`**); older niches stay untiled | — | — |
| 033 | [undo-and-reopen](033-undo-and-reopen/) | `feat/033-undo-and-reopen` | **Complete** — every design edit on a room, plan or wall run is one undo step, colours and photos included; Undo and Redo in the wall view and in 3D; history never crosses projects; a project reopens on the view it was left on, a walls-only job on its walls. A new store action that edits the design needs a line in `STEPS` (`store/history.ts`) | — | — |
| 034 | [border-rug-cuts](034-border-rug-cuts/) | `feat/034-border-rug-cuts` | **Complete** — border, rug and frame cuts lettered (b1, r1, f1) on the plan, sheet, Job mode and 3D; ticked and located per product; placed and ordered count the same tiles; the sheet's order moves to its own page when it does not fit | — | — |
| 035 | [mosaic-sheets](035-mosaic-sheets/) | `feat/035-mosaic-sheets` | **Complete (7/7)** — small tile ordered by the mesh-backed sheet: pieces per sheet, size and sheets per box per product, suggested at 4 in or less and never switched on by itself; enough sheets for the pieces and for the area, rounded once per product over floor, walls and niches; one resolver for every order surface; prices charge whole sheets. Stored in `Project.ordering` (**no `db:push`**); older orders and captured options unchanged. Not run against Postgres | — | — |
| 036 | [safe-updates](036-safe-updates/) | `feat/036-safe-updates` | **Complete** — a tab opened before a deploy keeps working (the worker keeps the last three versions' files); "Loading…" and "could not start" depend on no script, stylesheet or font; each lazy part fails on its own; "New version ready" never reloads by itself; a proposal this version cannot read is never written over. Rolling back to a release before this one brings the old worker back | — | — |
| 037 | [ai-whole-job](037-ai-whole-job/) | `feat/037-ai-whole-job` | **Complete, live model answer not checked** — every material line of the estimate is the app's own, for the whole job; the model gives labour, sundries and missing prices; briefs for wall runs; a number the app did not supply is named and that brief is not printed. New request fields are optional: old tabs still get an answer | — | — |
| 038 | [wall-accent-band](038-wall-accent-band/) | `feat/038-wall-accent-band` | **Complete** — one level band of another tile round a wall run: its own order line, cuts (b1…), ticks, and height on the set-out sheet; the field restarts above it. In proposals it is a surface of its own (no new schema keys). A server or tab from before it drops `band` on save | — | — |
| 039 | [benches-and-curbs](039-benches-and-curbs/) | `feat/039-benches-and-curbs` | **Complete** — tiled shower benches (top, front, ends; optional slab) and curbs (top and both faces) in every count, list, sheet and picture; a new bench starts on a wall joint within an inch. A tab from before it drops both on save | — | — |
| 040 | [setting-materials](040-setting-materials/) | `feat/040-setting-materials` | **Complete** — backer board, waterproofing, primer, spacers, clips, sealant and trim, counted from the layout and switched on per job; rates from the makers, sources in its design.md. A server or import from before it refuses `ordering.setting`; an older tab drops it on save | — | — |
| 041 | [tile-baseboards](041-tile-baseboards/) | `feat/041-tile-baseboards` | **Complete** — a row of tile along a room's walls, cut from the floor tile or its own; walked wall by wall, bought with the floor's tile, with cuts (s1…), ticks and set-out pages. An older tab drops a single room's on save | — | — |
| 042 | [stairs](042-stairs/) | `feat/042-stairs` | **Complete** — straight flights, treads and risers, in every count, list, sheet and picture; saved in `mix.stairs`. An older tab drops them on save, and opens a job of stairs alone as its default floor. Later: winders, tiled stringers | — | — |
| 043 | [sloped-walls](043-sloped-walls/) | `feat/043-sloped-walls` | **Complete** — a wall's top level, sloped or a peak, angled cuts marked by length and angle; a tiled cap on a half wall. An older tab drops both on save: it orders a slope high and leaves a cap out | — | — |
| 044 | [heated-floors](044-heated-floors/) | `feat/044-heated-floors` | **Complete** — electric cable and mats from makers' size tables that fit inside the zone; keep-outs, load, materials, sheet and Job mode. Not covered: water heating, cable routes, circuits. An older tab drops a single room's on save | — | — |
| 045 | [doorway-strips](045-doorway-strips/) | `feat/045-doorway-strips` | **Complete** — a strip at each door of a plan, or by its width; four kinds, counted in 2.5 m lengths or stone by the piece; materials, sheet, Job mode. An older tab drops them on save | — | — |

Update the Status column as specs complete. `/spec-status` reports unchecked tasks across all of
them.

Every spec is built on its own branch, never on `main` — see
[Constitution VIII](CONSTITUTION.md#viii-every-feature-is-built-on-its-own-branch). The branch name
matches the spec directory name, and each spec's **T0** creates and switches to it. `main`
auto-deploys the live demo, so it stays clean.

## Next: the improvement plan

See [`IMPROVEMENT-PLAN.md`](IMPROVEMENT-PLAN.md) (2026-12-11) — wave 1: 015, 019, 021 in parallel; wave 2: 018, then 022. Wave 3 (2026-12-12): 023 guided layout and 024 3D visuals, in parallel. Wave 4 (2026-12-13): 025 wall check, 026 fast measure, 027 proposal pricing, 028 polish, in parallel. Wave 6 (2026-12-22): 030 projects on the device, 031 plan-room borders and showers, 032 niche interiors, in parallel. Wave 7 (2026-12-22): 033 undo and reopening, 034 border and rug cuts, 035 mosaic sheets, in parallel. Wave 8 (2026-12-22): 036 safe updates, 037 AI for the whole job, 038 accent bands, in parallel. Wave 9 (2026-12-25): 039 benches and curbs, 040 setting materials, 041 tile baseboards, in parallel. Wave 10 (2026-12-25): 042 stairs, 043 sloped walls, 044 heated floors, in parallel.

## Earlier: from the competitive analysis

See [`COMPETITIVE-ANALYSIS.md`](COMPETITIVE-ANALYSIS.md) — 11 competing tools compared for tile
installation. Recommended order: 011 → 012 → 013 → 014 → 015 → 016 → 017 → 018 → 019. 011–014 are done.

## Feature summaries

**002 — Photo/sketch → room outline.** Upload a phone photo of a floor plan or a napkin sketch.
Gemini vision returns boundary vertices in millimetres; the client ghosts the proposed outline on
the Konva stage, validates it with the existing `validateShape()`, and applies it through
`setRoomShape()` on confirmation — which means undo, normalization and recompute all work for free.
The highest-impact demo, and the one that best shows the engine/model split.

**003 — Layout assistant.** A chat panel whose tools are the store's own actions. The server
returns requested calls; the client executes them against a whitelist and reports results back.
Shows agentic tool-use over a real application API rather than a toy.

**004 — Installation brief.** Streams a plain-English brief from the computed layout: where to
strike the first line, the cut list, a warning when the smallest cut is a sliver, why the order
includes 10%. Every figure is quoted from the input, never derived.

**005 — Cost estimator.** Material takeoff with editable unit prices. The model picks coverage
rates and waste factors and assembles line items; the client does all the arithmetic.

## Milestone 6 — Demo narrative

The engineering is only half of the point. These tasks make the work legible to someone scanning
for 90 seconds.

- [x] Create the branch first: `git switch -c feat/006-demo-narrative` from an up-to-date `main`.
      (Constitution VIII)
- [x] Add an **AI** section to `README.md`: the architecture diagram from
      `001-ai-foundation/design.md`, the engine-computes/model-narrates rule, and one line per
      feature with the Gemini capability it uses (vision, tool calling, structured output,
      streaming).
- [x] Add the four AI routes to the API endpoint table in `README.md`. *(All five are documented:
      health, room-from-image, assistant, brief, estimate — plus the Features and AI sections.)*
- [x] Update the Tech Stack table with `@google/genai` and Vercel Functions.
- [x] Record a short screen capture of photo → outline → optimized layout → brief; embed as a GIF
      near the top of `README.md`. *(`docs/demo.gif`, 0.24 MB, recorded in headless Chromium from
      `docs/kitchen-plan.png` against the dev server.)*
- [x] Write `docs/DEMO.md`: a 3-minute walkthrough script — what to click, what to say about the
      architecture at each step, and the two questions to expect ("why not let the model do the
      math?", "what stops a malicious image from driving your app?" — the answers are
      Constitution I and II).
- [ ] Confirm the deployed demo works end-to-end with `GEMINI_API_KEY` set in Vercel project
      settings, and that it falls back to demo mode rather than erroring when the cap trips.
      *Checked 2026-11-08. First run **failed**: the deployed fast model, `gemini-3.8-flash`, opened
      the brief stream and wrote nothing for 60.8 s. After the default moved to
      `gemini-3.5-flash-lite` (`1bd4995`), the `docs/DEMO.md` walkthrough **passed end to end on
      the live site**: plan photo → 15.70 m² outline → assistant (60 × 30 cm, ½ offset) → brief →
      estimate, no page errors. One defect surfaced: once, the assistant reset the drawn outline
      to a rectangle without being asked (0 of 15 reproductions since) — since guarded: a reset
      now needs the user's click (`client/src/ai/tools.ts`, `reset_to_rectangle`).
      Still open: the cap trip on the deployment itself (verified in dev with
      `AI_DAILY_CALL_BUDGET=0`; tripping it live means spending the day's budget).*
- [ ] Confirm the deployed demo still works with the key *removed* — the planner must be fully
      functional for a visitor who arrives after the budget is spent.
      *Needs Vercel project access to remove the key. The equivalent was verified in dev for every
      AI feature (key set to a blank value): controls disabled with a reason, planner untouched.*

## Conventions

- `requirements.md` — EARS phrasing (`WHEN <trigger> THE SYSTEM SHALL <response>`), numbered
  acceptance criteria (`AC-n.n`) that tasks can be traced back to.
- `design.md` — data flow, exact schemas, file paths, error taxonomy, and the decisions with their
  reasons. Anything an implementer would otherwise have to guess.
- `tasks.md` — checkboxes. Every task names the file it touches and how to prove it works.
- All rules in [`CONSTITUTION.md`](CONSTITUTION.md) apply to every spec without restatement, except
  where a spec restates one deliberately for emphasis.
