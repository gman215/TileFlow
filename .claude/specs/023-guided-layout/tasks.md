# 023 — Guided Layout · Tasks

Engine first (tested), then the steps shell, hint and Start card, the set-out picker, the check and
job actions, the shells, the close-out. Browser checks: headless Chromium at 1280 × 800 mouse,
820 × 1180 touch, 390 × 844 touch, against `vite --port 5301`.

- [x] **T0 — Branch, baseline, findings, spec.** `feat/023-guided-layout` from `4170837`.
      *Verify:* `git rev-parse --abbrev-ref HEAD`; `npm test` baseline; findings and spec written.
      *Verified 2026-12-12: branch at 4170837; `npm test` 442 geometry (plan-perf flaked once under
      load, passes alone at 4.19 ms) + 104 client + 46 server = 592. Walkthrough of tasks (a)–(c)
      at three sizes, screenshots in `shots/`, findings ranked in `findings.md`.*

- [x] **T1 — `layoutQuality` in the engine.** `cuts/quality.ts`, `SLIVER_FRACTION`, exported;
      worker message types; `api.ts` `sliverRisk` uses the constant.
      *Verify:* tests — a 10 × 12 ft room, 12 × 24 tile: centre-joint smallest cut equals the
      hand-computed half-remainder and both sides match; a layout with a 1 in strip is thin at the
      named side; a corner piece's cut size is its smaller short side; shaves are not cuts; a
      no-cut layout has no smallest cut and is centred; pieces next to a cut-out are "around
      cut-out n"; area-rule pieces are thin; diagonal layouts report no sides. `npm test`.
      (AC-4.1, AC-4.4)
      *Verified 2026-12-12: 10 tests in `quality.test.ts` pass — 10 × 12 ft / 12 × 24 joint-centred
      edge cuts equal the hand formula (left = right, top = bottom), 50 mm strips thin on all four
      named walls, an anchor at x = 480 gives 30 / 70 mm and `centred.x` false, a no-cut layout has
      no smallest cut, 30 mm L's round an island land on "cut-out 0", diagonal → no sides;
      `measureCut` straight/corner/shave/area-rule cases; `evaluateSetOut` equals the placed layout
      and Least waste ≤ fixed waste. `sliverRisk` uses `SLIVER_FRACTION` (same arithmetic). Worker
      answers `setout-options`; the main hook ignores that type. `npm test` 452 + 104 + 46;
      `typecheck:api` and client `tsc` clean. Noted: a tile notched on all four sides round a small
      cut-out is reported by 012's `cutPieces` as a full-area "shave" (its ring's hole is not
      subtracted) — pre-existing, left alone.*

- [x] **T2 — Guide store, step model and words.** `guideStore.ts`, `utils/guide.ts`
      (`STEPS`, `stepLine`, `qualityWords`), `components/Guide/setout.ts` (`setOutVariants`,
      `matchVariant`, `chooseFixes`); `client/tests/guide.test.ts`.
      *Verify:* step lines for each step/kind, touch lines name no key; words for fine / thin /
      off-centre / high waste; variants for a rectangle (4 walls), an L (axis walls only) and cut-
      outs (≤ 2); point anchors sit inside the floor (`anchorIssue` null); matching; fixes pick the
      engine-better option and return none when nothing is better. `npm test`. (AC-2.1, AC-2.2,
      AC-3.1, AC-3.3, AC-4.2, AC-4.3)
      *Verified 2026-12-12: 14 tests in `client/tests/guide.test.ts` pass — 15 step lines (3 kinds ×
      5) start "Step n of 5 · ", touch lines and touch sentences match no key pattern; Next labels;
      stored guide sanitised; rows/headline/card verdict for fine ("Smallest cut 5 1/2 in, at the
      left wall — fine"), thin (count, 1 3/4 in, "the left wall and cut-out 1"), off-centre (2 in /
      9 in) and 24 % waste; rectangle → 3 + 4 wall cards top/right/bottom/left; L → 6 wall cards,
      the two biggest cut-outs, islands skipped and renumbered; every wall anchor passes
      `anchorIssue`; an angled reference wall → no wall cards; matching and the "current"/"turn"
      variants; on a 1 m room with 300 tiles the engine shows Centred has thin cuts and the chosen
      fix has none; a worse-on-every-count alternative gives no fix. `npm test` 452 + 118 + 46.
      Added `wallSides` and `measureCut` to the geometry exports.*

- [x] **T3 — Steps in the sidebar.** `GuidedPanels`, `StepRail`, `StepNav`, `StartChoices`;
      `SidebarPanels` switch; `.guided .step` CSS; Show all / Guided toggle.
      *Verify:* Playwright 1280: rail with 5 steps, step 2 shows the size fields, Next/Back walk all
      five, a rail click jumps, "Show all controls" shows today's sidebar text identical to the
      baseline and survives a reload; a selected plan wall shows above the step. `npm test`,
      `build:client`. (AC-1.1–AC-1.6)
      *Verified 2026-12-12 (Playwright 1280 × 800, `t3.cjs` 11/11 PASS): rail has 5 steps; a rail
      click jumps to 1; Next walks The space → The tile → Where the tiles start → Check & take it
      to the job; no Next on 5; Back; step 2 shows the size fields and no `.step` badge is visible;
      Show all controls renders 1 Room · Room shape · 2 Tile · 3 Layout · Walls · … · Project and
      survives a reload, as do Guided steps and the step. Two rooms example: clicking the top wall
      puts *Selected W1* above the rail. Screenshot `t3-step2` looked at. Step 4 and 5 bodies are
      today's panels until T6/T7. `npm test` 452 + 118 + 46; `build:client` OK.*

- [x] **T4 — Hint line and Start card.** `HintBar` step line + Next; `StartCard` uses
      `StartChoices` and the five steps; picking moves to step 2; `CompactShell` opens panels on
      request.
      *Verify:* Playwright: after "Tile one room" the hint reads "Step 2 of 5 · The space…";
      Next in the hint advances; on 390 touch the line names no key and Next opens the sheet at the
      step; drawing/selection hints unchanged; `?` still opens help with shortcuts. (AC-2.1–AC-2.4)
      *Verified 2026-12-12 (`t4.cjs` 12/12 PASS, `t3.cjs` re-run PASS): 1280 — after "Tile one room"
      the hint reads "Step 2 of 5 · The space — type the room size · D draws a shape · C adds a
      cut-out" with Next, the W field has focus; hint Next → step 3 in both rail and hint; D shows
      the unchanged drawing hint with no Next; `?` opens help with shortcuts; an example from the
      card lands on step 2. 390 touch — the line names no key, the card's choice opens the sheet at
      step 2 (W/H visible at the sheet's first stop after dropping the sentence on phones), hint
      Next with the sheet closed opens it at step 3. 820 touch — the drawer opens at step 2.
      Screenshots `t4-card`, `t4-phone-step2`, `t4-tablet` looked at. The Next button needed
      `pointer-events-auto` (the hint sits in a pass-through overlay). Client tests 118 pass;
      `build:client` OK.*

- [ ] **T5 — Set-out options in the worker.** `setout-options` in `layout.worker.ts`;
      `useSetOutOptions` (debounced, step 4/5 only, latest wins).
      *Verify:* Playwright: on step 4 the worker answers for every card; on step 2 no request is
      sent; least-waste card waste equals the stats card's when Least waste is current. (AC-3.2,
      AC-3.4)

- [ ] **T6 — Set-out picker.** `SetOutStep`, `SetOutCard` (SVG preview, verdict), wall choice,
      cut-out cards, Pick a spot, Current card, More set-out options (`CentreOn`, `FineTune`), group
      and wall-run fallbacks.
      *Verify:* Playwright 1280 on task (a) and (b): cards render pictures; clicking one changes the
      canvas and the stats card and Ctrl+Z undoes it; the island card centres on the island; the
      marked card follows; screenshots looked at. (AC-3.1–AC-3.6)

- [ ] **T7 — Check and job actions.** `QualityCheck`, `JobActions` in step 5.
      *Verify:* Playwright: a layout with thin cuts shows "Worth a look" and a fix; clicking the fix
      changes the settings and the row turns fine; Print opens the sheet, Job mode opens, Proposal
      opens. (AC-4.1–AC-4.3, AC-5.1, AC-5.2)

- [ ] **T8 — Shells.** Tablet drawer and phone sheet show the rail and steps; targets ≥ 48 px on
      touch; no horizontal overflow at 390.
      *Verify:* Playwright at 820 and 390 touch: rail, step body, Next; `scrollWidth` ≤ width;
      screenshots looked at. (AC-1.6, AC-2.3)

- [ ] **T9 — Close-out.** Re-run tasks (a)–(c) and count actions and dead ends; after screenshots;
      review gate (`npm test`, `typecheck:api`, `build:client`, key grep, no-key run, slow 3G).
      *Verify:* the counts recorded in `findings.md`; every gate item reported.
