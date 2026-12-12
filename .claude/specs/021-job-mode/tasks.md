# 021 — Job Mode · Tasks

Engine first (pure, tested), then the job view piece by piece, then the browser checks.
`npm test` runs every workspace (geometry vitest, client vitest, server node:test).

- [x] **T0 — Branch.** `feat/021-job-mode` from an up-to-date `main`. (Constitution VIII)
      *Verify:* `git rev-parse --abbrev-ref HEAD` prints `feat/021-job-mode`; `npm test` baseline.
      *Verified 2026-12-11: branch at `main` (ca9a93c); baseline `npm test` = 398 geometry + 7
      client + 4 server = 409 passing.*

### Engine

- [x] **T1 — Floor joint marks.** `packages/geometry/src/cuts/joints.ts`: `jointMarks`; one export
      line in `src/index.ts`.
      *Verify:* `__tests__/joints.test.ts` — grid 3000 × 2000, centre-grout: line A/B marks are every
      joint between the walls, spaced exactly by tile + grout, `fromNeg + fromPos` = the room size,
      0 is in the list, ascending; marks agree with `setOutLines`' `toNeg`/`toPos`; offset ½ line A
      continuous, line B `course` with its side, and its marks are joints of that course only;
      basketweave lists block lines only and counts `broken`; diagonal-45 marks are spaced by
      (tile + grout) and flagged `diagonal`; herringbone and hexagon `none` with a reason; an L-room
      keeps marks within the walls. `npm test`. (AC-3.1–3.5, AC-3.7)
      *Verified 2026-12-11: 7 floor tests in `joints.test.ts` pass — grid 3000 × 2000 gives 7 / 9
      marks 303 apart, ascending, 0 included, `fromNeg + fromPos` = 2000 / 3000 and the 0 mark equals
      `setOutLines`' distances; no placed tile crosses any mark (400 × 200, 2 mm grout); ½ offset rows
      continuous, cross joints `course` beside line A with 0 included and 603 apart, none crossed by a
      tile of that course; basketweave block lines 300 apart with `broken` > 0; diagonal 303 apart,
      flagged, line at 45°; herringbone / hexagon `none` with the reason; L-room marks inside the walls.
      Found while testing: the staggered course must be one in which the start line is itself a joint
      (the line can sit on the far course's head joint) — `courseThrough` searches outwards for it.
      `npm test` 408 + 7 + 4; geometry `tsc --noEmit` clean.*
      *Re-verified 2026-12-11 after review: in a floor plan the walls are the finish faces, an
      expansion gap beyond the tiled edge, and a full tile ending on that edge produced a phantom
      "joint" 6 mm from the wall. Joints are now kept inside the tiled surface (distances still to the
      walls); new test — 3000 × 2400, tiles ending on the edge, finish faces 6 mm out: no mark within
      7 mm of a wall, first joint 306 mm in. The Small apartment's Marks now start 8 13/16 in or more
      from the walls. `npm test` 410 + 17 + 4, `typecheck:api`, `build:client`, key grep clean; T7/T8
      browser scripts re-run, all pass. The phone sheet's "incl. N %" now reads `ORDER_BUFFER`.*
- [x] **T2 — Wall-run joint marks.** `runJointMarks` in the same file.
      *Verify:* unit tests — a grid run with a ledger: heights are every course joint, `fromLedger`
      0 at the ledger, ascending; across marks include the plumb at 0 and `fromLeft + fromRight` =
      the wall width; ⅓ bond across is `course` with `courseAt` on the ledger course; herringbone /
      hexagon / diagonal give `none` with reasons. `npm test`. (AC-3.6)
      *Verified 2026-12-11: 3 wall tests pass — grid run (1000 + 1500 wide, ledger 400): heights 303
      apart, the ledger course at 400 reads 0 from the ledger, across marks include the plumb at 0 and
      `fromLeft + fromRight` = the wall; ⅓ bond (ledger 600): `course` at a course bottom 600 + k·303
      (k < 3) with the plumb at 0, joints 603 apart; herringbone, hexagon and diagonal give `none` both
      ways with reasons. Heights are course bottoms (what sits on a ledger), not joint centres.*

### Job view

- [x] **T3 — Ticks.** `client/src/components/Job/ticks.ts` + `client/tests/job-ticks.test.ts`.
      *Verify:* client unit tests — signature changes with a size, count or letter change and not
      with object identity; key carries project, scope and system; bump clamps to [0, count];
      stale ticks are detected and not applied; storage failures do not throw. `npm test`.
      (AC-1.3, AC-1.5, AC-1.6)
      *Verified 2026-12-11: 10 tests in `client/tests/job-ticks.test.ts` pass — equal lists built
      afresh share a signature; each of size, count, letter, kind, colour, notch and row removal
      changes it; keys differ by project / scope / system and fall back to the unsaved name; bump
      clamps (−5 → 0, +99 → 5, all, none); progress caps over-ticks; ticks on a different list are
      stale with none applied, an untouched one is not; storage round-trips, drops garbage, and
      blocked / full storage never throws. `npm test` 408 + 17 + 4; client `tsc --noEmit` clean.*
- [x] **T4 — Overlay, entry and data.** `JobMode.tsx`, `useJobData.ts`; **Job** buttons in
      `StatsPanel` and `RunStatsPanel`; `export` on `useSheetRooms`, `setOutLength`, `sideWord` in
      `SetOutSheet`.
      *Verify:* `npm run build:client`, `npm run typecheck:api`, `npm test`; in the browser the
      button opens a full-screen view, Exit and Esc close it, canvas shortcuts do not fire under it.
      (AC-5.1, AC-5.2)
      *Verified 2026-12-11 in headless Chromium (Playwright, 1280 × 800), 9 checks: the L-shaped
      kitchen's stats card has **Job**; it opens a dialog covering 0,0–1280×800; `[` pressed inside
      does not toggle the sidebar; Esc and Exit close it; the Shower example's run card has **Job**
      and opens "Shower · walls · 0 / 65 cut"; no page or console errors. Tabs render placeholders
      until T5–T8. `typecheck:api` clean, `build:client` built, `npm test` 408 + 17 + 4.*
- [x] **T5 — Tick-off rows.** `CutRows.tsx`, progress, stale banner, reset.
      *Verify:* in the browser: rows match the cut drawer (letters, sizes, counts); +1/−1/All and
      progress "n / N cut"; a reload keeps ticks; a grout change shows the older-layout banner and
      no ticks; Clear starts again; a wall run lists cuts and holes. (AC-1.1–1.8)
      *Verified 2026-12-11 in headless Chromium (1280 × 800), L-shaped kitchen + Shower: 16 rows whose
      letters, sizes and counts equal the cut drawer's; progress "0 / 28 cut" = the drawer's 28
      pieces; +1 +1 −1 → "1 of 6"; All → "4 of 4", its +1 disabled, progress 5 / 28; reload and reopen
      the same example → still 5 / 28; a grout preset change → the older-layout banner, rows read
      "6 to cut", +1 disabled; Clear → 0 / 28; Reset (confirm) clears; Enter on a focused +1 ticks;
      the Shower lists A–P and "Hole 1"; no page errors. (The 390 px check is T9.)*
- [x] **T6 — Locate a cut.** `LocateThumb.tsx`.
      *Verify:* in the browser: tapping a row shows the thumbnail with exactly that group's count of
      highlighted pieces; side-by-side at ≥ 768 px. (AC-2.1–2.3)
      *Verified 2026-12-11 in headless Chromium: at 1280 px the thumbnail sits beside the list; the
      kitchen's A lights 6 pieces = its row's 6, the Shower's A lights 6 = 6 on the unfolded walls;
      screenshots reviewed (letters on the pieces, island and valve drawn). Below 768 px it opens
      under the row — checked at 390 px in T9.*
- [x] **T7 — Marks tab.** `MarksView.tsx`.
      *Verify:* in the browser: the line distances shown equal the sheet's; imperial reads to 1/16;
      an offset bond names its course; herringbone says not available; a wall run shows heights and
      across per wall. (AC-3.1–3.7)
      *Verified 2026-12-11 in headless Chromium, 15 checks: on the Bathroom example both lines'
      distances read exactly as the printed sheet's ("4 ft 6 3/8 in from the top wall · 3 ft 5 5/8 in
      from the bottom wall", "5 ft 4 7/16 in from the right wall · 0 ft 0 in from the left wall");
      imperial marks are ft-in to 1/16; each line lists itself; Grid continuous ×2, ½ offset
      continuous + a course "beside line A, on its bottom side", herringbone and hexagon "not
      available", diagonal "along the pattern’s own axes", basketweave continuous; metric whole mm;
      the Shower shows 3 wall cards each with heights and across tables; no page errors; screenshots
      reviewed. Found and fixed here: the Bathroom's least-waste layout puts line B on the left wall,
      where nothing crosses it even in a ⅓ bond — B read "continuous" with only itself, then "none".
      The line's own joint no longer counts as evidence, and the course search may find the line on a
      wall; a new unit test runs ½/⅓/¼ bonds in that room under all three alignments.
      `npm test` 409 + 17 + 4.*
- [x] **T8 — Phone sheet.** `PhoneSheet.tsx`.
      *Verify:* in the browser: start-line distances, order and cut rows equal the printed sheet's;
      the print preview is unchanged. (AC-4.1, AC-4.2)
      *Verified 2026-12-11 in headless Chromium against the print preview's own DOM: Bathroom, L-shaped
      kitchen and the Small apartment's active room — both start lines, every cut row (10 / 16 / 10)
      and the order ("30 / 47 tiles incl. 10 %") equal the printed sheet's; the Shower's three plumb
      lines and its run cut rows equal its printed wall page; no page errors. Print is untouched: the
      only change under `components/Print/` is `export` on four SetOutSheet declarations (diff: 4 +/4 −),
      and the preview still opens with 1 / 2 / 4 pages for those examples.*

### Close-out

- [x] **T9 — Phone, no-key and slow 3G.** Headless Chromium at 390 × 844 and 820 × 1180.
      *Verify:* no horizontal scroll at 390 px; every button ≥ 48 px; works with `GEMINI_API_KEY`
      unset; on throttled slow 3G Job mode opens and ticks with no request and no unhandled
      rejection. (AC-1.1, AC-1.2, AC-5.3)
      *Verified 2026-12-11 in headless Chromium with touch (390 × 844 mobile, 820 × 1180), 60 checks:
      for the L-shaped kitchen and the Shower, every tab (and Cuts with a row open) has nothing past
      the screen edge, no horizontal scroller, every button ≥ 48 × 48; smallest text 13 px (labels;
      sizes and distances 16–19 px); the locate drawing opens under the row at 390 px and beside the
      list at 820 px; after Exit the canvas is back at the same zoom; the card's Job button is
      reachable at both sizes. First run **failed** at 390 px: the desk app behind is wider than the
      phone, so mobile Chrome widened the layout viewport and the view ran off the right edge (tabs
      clipped) — fixed by hiding `#root` while Job mode is open. No key: `/api/ai/health` →
      `"configured":false` (no `.env.local` in the worktree, `GEMINI_API_KEY` unset) and Job mode is
      unaffected. Slow 3G (CDP, 400 ms / 400 kbps): opens in ~170 ms, ticks 2 / 28, tabs switch; the
      only request while open is an IBM Plex Mono woff2 the app's CSS links (AC-5.3 reworded to say
      so); no unhandled rejection, no page errors.*
- [x] **T10 — Close-out.** README feature line, ROADMAP row; review gate (`npm test`,
      `npm run typecheck:api`, `npm run build:client`, the key grep).
      *Verify:* the gate's commands are clean.
      *Verified 2026-12-11: `npm test` 409 geometry + 17 client + 4 server (baseline 398 + 7 + 4; +11
      engine, +10 client; 410 geometry after the T1 review fix); `npm run typecheck:api` clean; `npm run build:client` built (main chunk
      886 kB, as before plus Job mode); `git grep --untracked -iE "AIza|AQ\.Ab" -- . ':!*.lock'
      ':!.claude/'` printed nothing (exit 1); branch `feat/021-job-mode`. Browser scripts T4–T9
      re-run after the last change: all pass. README has a Job Mode section; ROADMAP row 021 updated.*
