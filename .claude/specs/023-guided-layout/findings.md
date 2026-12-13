# 023 — Guided layout · Findings

*Walkthrough 2026-12-12 on `4170837` (main with 015/018/019/021/022), headless Chromium via
Playwright against `vite --port 5301`, no Gemini key. Screenshots in `shots/` (`before-*`).*

The owner's words: **"How to do the layout is kinda confusing."** A first-time user — an installer
or a homeowner — should know at every moment what to do next, and understand the set-out choice
(where the tiles start) without already being a tiler.

## Method

Three newcomer tasks, at 1280 × 800 (mouse), 820 × 1180 (touch, tablet shell) and 390 × 844
(touch, phone shell):

- **(a)** Tile a 10 × 12 ft bathroom floor with 12 × 24 tile and print what to take to the job.
- **(b)** An L-shaped kitchen with an island, the layout centred on the island.
- **(c)** A shower's three walls.

**Counting rule** (used before and after): one *action* is a click or tap, a committed field (type
a value and Enter/Tab), or a scroll needed to bring the next control into view. Separately, a
*dead end* is a moment where nothing on screen says what to do next (the hint, the panel and the
card all silent or wrong about the next step).

| Task | Actions (before) | Dead ends (before) |
|---|---|---|
| (a) bathroom → print | 5 (Tile one room · W · H · 12×24 · Print) | 2 — after the tile is picked nothing points at the layout or at Print; Print is a small button in the stats card |
| (b) L + island, centred on island | 18 (Tile one room · Draw shape · 7 corners · Add cut-out · 5 corners · scroll to Layout · Pick a feature · click island) | 3 — after closing the outline; after the cut-out (nothing says "now choose where the tiles start"); after anchoring (waste jumps 14.9 → 27.1 %, no reason or fix) |
| (c) shower, three walls | 4 (Tile one room · scroll to Walls · + Shower · scroll back up to the wall sizes) | 2 — the sidebar is left scrolled at the bottom (Project) after + Shower; 43.3 % red waste with no explanation |

## Confusion points, ranked

1. **The hint never moves on.** After the size is typed and the tile picked, the line under the
   toolbar still says *"Type the room size in step 1, or drag its edges · D draws an L-shape · then
   pick a tile"* (`before-a3-12x24.png`). It never mentions the layout, the check or printing,
   though the Start card promises *"The line under the toolbar always says what to do next."*
2. **No answer to "is this layout good?".** Nowhere shows the smallest cut or whether there are
   slivers. The engine's `smallestCutPiece` is an area and is not shown; the only judgement is the
   waste figure turning red (14.9 % on the L, 43.3 % on the shower, `before-b3-island.png`,
   `before-c1-shower.png`) with no reason and no fix. In (a) *Least waste* trims every edge tile by
   about ½ in (28 cuts of 60, `before-a4-print.png`) — the newcomer cannot tell what the other
   choices would give.
3. **The set-out choice is jargon with no picture.** *Least waste / Centre a tile / Centre a joint*
   are three small segmented buttons with a one-line blurb; *Centre on · Pick a feature* is a grey
   box below them (`before-b4-anchored.png`). The labels describe a mechanism, not a result; there
   is no preview of what each does in *this* room.
4. **Picking a feature silently changes things.** Anchoring on the island switched *Least waste* →
   *Centre a tile* (an amber notice explains the switch, not the consequence); waste went from
   14.9 % to 27.1 % and thin strips appeared beside the island and down the right wall
   (`before-b3-island.png` → `before-b4-anchored.png`). The anchor is named *"Cut-out 1 — centre"*,
   not "the island".
5. **The step numbers are broken.** Sidebar order: **1 Room** · *Room shape* (no number) · **2 Tile**
   · **3 Layout** · *Walls* (no number) · *Ask the assistant* · *Cost estimate* · *Project*
   (`before-a2-after-start.png`). In a wall run, Layout says *"A full tile sits on the set-out point
   (Walls step)"*, but there is no Walls step (`before-c1-shower.png`). The Start card lists
   *"The three steps"*; printing is not a step at all.
6. **What to take to the job is hidden.** Print, Cuts and Job mode are three 11-px outline buttons
   in the floating stats card, next to a greyed *Brief*; nothing says which one a tiler wants
   (`before-a3-12x24.png`). The Proposal button sits in the app bar, far from them.
7. **Too much at once.** After *Tile one room* the sidebar holds 19 inputs and ~40 buttons; the
   Layout step is below the fold at 1280 × 800 and several screens down on a phone or in the
   tablet drawer (`before-t2-drawer.png`). 012/014/015/019 each added good controls to one scroll.
8. **Phone: the next step is behind a closed sheet and the hint speaks keyboard.** After *Tile one
   room* the sheet stays closed and the hint, truncated, says *"Type the room size in step 1, or
   drag its edges · D draws a…"* (`before-p2-after.png`) — there is no D key on a phone and step 1
   is not on screen (`before-p3-sheet.png` once opened).
9. **The view does not refit after a size change.** 10 × 8 → 10 × 12 ft leaves the bottom rows
   under the stats card (`before-a3-12x24.png`, contrary to 010 AC-7.1). *In TileCanvas, outside
   this spec's area (024 works there); recorded for the backlog.*
10. **Silent tile turn.** Picking the 12×24 preset set *Lay* to ↕ Vertical without saying so
    (`before-a3-12x24.png`). Minor.
11. **Two live regions.** The hint pill and the *Saved on this device* badge both have
    `role="status"`; a screen reader hears both, and our own test helper read the wrong one.

## What others do (research)

- **Centre-a-tile vs centre-a-joint is *the* set-out decision, and tilers try both.** Guides
  present the two as layouts to compare, switching when one gives small edge cuts
  ([DIY Tile Guy, centred layout](https://www.diytileguy.com/centered-tile-layout/),
  [quartering for offsets](https://www.diytileguy.com/quartering-tile-layout/)); TilePro lets you
  choose "grout line at centre or tile at centre"
  ([TilePro](https://apps.apple.com/us/app/tilepro/id603395106)).
- **The rule of thumb is the smallest cut, in plain words:** adjust the line if the partial tile is
  under half ([JLC, Layout for tile floors](https://www.jlconline.com/how-to/interiors/layout-for-tile-floors_o/));
  [tile layout without sliver cuts](https://www.floortrendsmag.com/articles/111018-tile-layout-without-sliver-cuts);
  a full tile at the doorway ([Fine Homebuilding](https://www.finehomebuilding.com/project-guides/tiling/floor-layout)).
  The centre is not always the focal point — a shower wall, island or entry may matter more
  ([Coohom](https://www.coohom.com/article/how-to-layout-tile-in-a-room)).
- **Planners flag slivers.** A browser planner "shows every tile and cut, flagging thin slivers"
  ([Herron tile layout planner](https://herron-e0e.pages.dev/tools/tile-layout-planner)); TilePlan
  lets you move the start point to cut waste ([TilePlan](https://apps.apple.com/us/app/id6757448714));
  Blocklayer exposes the start as a checkbox, "start at the edge or one joint in"
  ([Blocklayer](https://www.blocklayer.com/tile-fit-floor)) — a mechanism, not a result, which is
  the trap we are in too.
- **Steppers.** 3–6 steps, a compact "Step 2 of 5" on small screens
  ([UXPin, progress trackers](https://www.uxpin.com/studio/blog/design-progress-trackers/)); a
  progress indicator only where it clarifies the journey
  ([Baymard](https://baymard.com/blog/progress-indicator-ui-ux)); let people move back and forth
  between steps ([USWDS complex forms](https://designsystem.digital.gov/patterns/complete-a-complex-form/progress-easily/),
  [Visa wizard](https://design.visa.com/patterns/wizard/usage/)).
- **Progressive disclosure** — defer advanced, rarely used controls to a secondary place
  (Nielsen 2006, via [IxDF](https://ixdf.org/encyclopedia/progressive_disclosure.html);
  [LogRocket](https://blog.logrocket.com/ux-design/progressive-disclosure-ux-types-use-cases)).
  Experts need a way out: here, today's full sidebar, remembered per browser.

## What this means for the spec

- One flow with five visible steps, the same in all three shells, the step's controls up front and
  the rest tucked away; today's sidebar one toggle away for experts.
- The hint pill becomes the step line on every viewport (it is the only guidance a closed phone
  sheet leaves on screen), without keyboard-only wording on touch.
- The set-out choice as pictures of *this* room computed by the engine, each with its smallest cut
  in words; a plain-words check with one-click fixes the engine has shown to be better.
- Taking it to the job is the last step, each action labelled by what it is for.

## Baseline

`npm test`: 592 tests (442 geometry, 104 client, 46 server). `plan-perf.test.ts` (median derive
under 8 ms) failed 1 of 442 in the full parallel run with other agents loading the machine and
passes alone (4.19 ms) — a load flake, re-checked in isolation each time.

## After (T9, 2026-12-12, same rule, same machine)

| Task | Actions before → after | Dead ends before → after |
|---|---|---|
| (a) bathroom → print | 5 → **8** on the guided path (Tile one room · W · H · Next · 12×24 · Next · Next · Print the set-out sheet); the 5-action path through the stats card's Print still works | 2 → **0** — every screen names the step and its Next; step 4 shows four pictures with their smallest cut and waste; step 5 says "Good to go · Waste 1.4 % — normal · Smallest cut 11 3/8 in — fine · No thin cuts · cuts match" (`after-a-start.png`, `after-a-check.png`) |
| (b) L + island, centred on island | 18 → **17** (… 12 corner clicks · Start in the rail · *Centred on cut-out 1*) | 3 → **0** — the island card shows *before* it is picked that it gives "Thin cuts (2 1/2 in) at the top wall · waste 27.1 %", next to cards that do better (`after-b-island.png`); on the island-centred kitchen example step 5 says "Worth a look: thin cuts at the right wall and wall W4" and offers an engine-checked fix (T10, `after-b-check.png`) |
| (c) shower, three walls | 4 → **2** (Start card · Tile walls · Shower) | 2 → **1** — the walls open at the top of step 2 (`after-c-shower.png`); the 43 % waste on the run is still not explained (wall runs have no picture cards or check — out of scope, R3/R4) |

Found while building, recorded for the backlog:

- **"Least waste" is not always the least waste.** On the L-shaped kitchen example the search
  (score = α·smallest cut − β·waste) gave 24.5 % against 18.7 % for the island-centred layout. The
  card is labelled *Engine's best fit* and shows its figure; the 003/004 label is unchanged.
- **A tile notched round a small cut-out on all four sides** comes out of 012's `cutPieces` as a
  full-area "shave" (the hole in its ring is not subtracted).
- **Undo after an example** brings the room back but not the tile the example set, and a new
  floor plan (`startEmptyPlan`) is not undoable at all — both pre-existing; step 1 keeps them
  under "Start something new — replaces what is on screen".
- `vite preview` answers `/api/ai/health` with 500 (the AI routes are dev-middleware only); the app
  copes, but a preview run logs a console error.
