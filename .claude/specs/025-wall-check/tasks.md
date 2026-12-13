# 025 — Wall Check · Tasks

The engine first, with tests. Then the words, the check, the stats line, the cards, the shells
and the close-out. Browser checks run in headless Chromium against `vite --port 5321`: 1280 × 800
with a mouse, and 820 × 1180 and 390 × 844 / 360 × 740 by touch.

- [x] **T0: Branch, baseline, spec.** `feat/025-wall-check` from `7d28fe0`.
      *Verify:* `git branch --show-current`; `npm test` baseline; Shower baseline in the browser.
      *Verified 2026-12-13: branch `feat/025-wall-check` at 7d28fe0. `npm test` gives 473 geometry,
      119 client and 46 server. The Shower example at 1280 shows Centre a tile, **44.6 %** waste,
      13 full, 64 cut and 1 hole. Step 5 says only "The wall run's own warnings … are with its walls
      in step 2". Step 4 is the old segmented control (`shots/before-shower-step4/5.png`). The engine
      breakdown of the lost area is sides 70 %, top/bottom rows 28 % and features 3 %.*

- [x] **T1: `runQuality` in the engine.** `walls/quality.ts`: smallest cut, thin cuts, places,
      rows, corners, warnings, the waste breakdown and its cause; exported.
      *Verify:* tests. Shower (Centre a tile): waste equals `layout.total`, rows 5 ¾ in top and
      bottom, the cause is sides on walls 1 and 3 with 1.5 tiles across and rows second. The cause
      parts sum to the lost area. A grid on a wall a whole number of tiles wide with a full-tile
      height has no cuts and no cause. A thin strip at a corner is named as that corner. A notch
      round a niche is "around the niche". Herringbone has no rows. `npm test`. (AC-1.1–1.8)
      *Verified 2026-12-13: all 12 tests in `walls-quality.test.ts` pass. On the Shower the check
      matches the layout: 44.6 %, 13 full and 64 cut. The top and bottom rows are 5.75 in. Sides
      cause 70 % of the waste and rows 27 %. Walls 1 and 3 are 1.5 tiles across. With a joint down
      the middle the waste is 37.4 %, the rows are over 11 ½ in and the sides are the only cause.
      The parts add up to the lost area, which matches the waste %. Other cases: whole-tile wall,
      a 1 in strip at corner 0 (1 in and 11 in either side), an open run end and an outside
      corner, an L round a niche, a 2 in thin top row, a drilled valve with no cut, herringbone
      with no rows. Geometry 485 tests (473 + 12); `tsc` clean.*

- [x] **T2: Variants, changes, evaluation and fixes in the engine; worker message.**
      `runVariants`, `applyRunChange`, `isCurrentChange`, `evaluateRunOption`, `chooseRunFixes`;
      `run-options` in the worker union and `layout.worker.ts`.
      *Verify:* tests. The Shower's variants (cards, flip, turn, grouts). `applyRunChange` sets every
      corner and removes the ledger or anchor. Current matching. `evaluateRunOption('current')`
      equals `layoutRun`. On the Shower the waste fix is engine-better and turning the tile is not
      offered (⅛ in strip). A run with nothing better gets no fix. `npm test`. (AC-2.1, AC-2.2)
      *Verified 2026-12-13: 9 more tests (21 in the file) pass. The Shower gets 14 variants. A
      one-wall square herringbone gets only the three along cards. The top-row ledger lands a
      course top on 96 in, and the even-rows ledger gives equal rows (7 in / 7 in on a 26 in wall;
      over 11 ½ in on the Shower). `applyRunChange` sets every corner, drops the anchor or ledger
      and leaves the input alone. `isCurrentChange` holds. `evaluateRunOption` equals
      `layoutRun`, with wall 3 drawn out to 132 in. The fix on the Shower is the thin-cut one,
      "best fit on each wall": 29.0 % with the smallest cut 5 ⅞ in, against 44.6 % and 1.9 in.
      Turning the tile (32.3 %, 0.12 in) is refused. Worse or equal candidates get no fix. A thin
      top row gets a no-worse rows fix. Applying the fixes in a script goes 44.6 → 29.0 → 24.5 %
      (1/8 in grout, no thin cuts), then no more fixes. 14 variants take 0.7–2.1 s in Node, in the
      worker. Added `ledger-even` (even rows) because a single-change rows fix needs it. The worker
      answers `run-options`, and the main hook ignores it. Geometry 494, client `tsc` clean.*

- [ ] **T3: Words and the store action.** `utils/runCheck.ts`; `applyRunChange` in the store.
      *Verify:* client tests. Rows, headline and reason for the Shower in imperial and metric (the
      900/1500/2400 mm preset). "1 ½ tiles" and "about 3 tiles". The niche row. A fix's text.
      `applyRunChange` is one history entry. `npm test`. (AC-2.3, AC-3.5)

- [ ] **T4: Step 5 check for walls.** `useRunOptions`, `RunCheck`, `CheckStep` routing.
      *Verify:* Playwright 1280, Shower. The headline says "Worth a look"; the waste row gives the
      reason; a fix button with its engine figures. Clicking it changes the stats card to the fix's
      waste; Ctrl+Z restores 44.6 %. The niche row's fix lines the niche up. No requests while on
      step 2. Screenshots looked at. (AC-2.3, AC-2.4, AC-3.1)

- [ ] **T5: The stats card's reason line.** `RunStatsPanel`.
      *Verify:* Playwright. The Shower card shows the reason at 1280 and 360, with no overflow. Under
      10 % there is no line. (AC-3.3)

- [ ] **T6: Set-out cards for walls.** `RunCards` in step 4, More set-out options.
      *Verify:* Playwright. The cards draw run pictures; the current card is marked; clicking "Full
      tiles from the floor" sets the ledger (step 2 shows 0) and Ctrl+Z undoes it. A changed anchor
      shows a **Now** card. Screenshot looked at. (AC-3.2)

- [ ] **T7: Shells.** Tablet drawer and phone sheet.
      *Verify:* Playwright at 820 and 390 by touch (and 360). Steps 4 and 5 for the Shower: every
      card, fix and nav button is ≥ 48 px tall and `scrollWidth` ≤ the width. Screenshots looked
      at. (AC-3.4)

- [ ] **T8: Close-out.** Before/after for the Shower; review gate.
      *Verify:* `npm test`, `typecheck:api`, `build:client`, client and server `tsc --noEmit`, the
      key grep. Floor check scripts from 023 still pass on the floor path. (R4)
