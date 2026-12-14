# 017 — Borders & Mixed Materials · Tasks

Engine first (tested), then store/worker, UI, counts and surfaces, persistence, close-out.
Browser checks: Playwright, ports 5371–5379, 1280 desktop, 820 × 1180 and 390 × 844 touch.

- [x] **T0 — Branch and spec.** `feat/017-borders-and-mixed` from `603570a`.
      *Verify:* `git branch --show-current`; baseline `npm test`.
      *Verified 2026-12-13: branch at 603570a; baseline geometry 508 + client 176.*
- [x] **T1 — Four patterns in the engine.** Generators, parts, alignment, periods, waste.
      *Verify:* unit tests — grout 0 exact cover (Σ clipped = room area) and no overlaps; with
      grout no overlaps; Centre a tile / joint; part counts add up; random plank repeatable by seed,
      stagger rule held on every row pair; the nine old patterns hash as before. (AC-1.1–1.5, 6.2)
      *Verified 2026-12-13: 49 tests in `patterns017.test.ts` — eight configs (chevron 30/45/60°
      incl. portrait, windmill both ways, Versailles 8 in, random plank both ways) cover an
      8 × 10 ft room exactly with grout 0 and never overlap (also framed at 0.4 rad with grout);
      Centre a tile lands a tile's box centre on the anchor, Centre a joint is on no tile; part
      counts sum to placed; optimizer runs; chevron edge/angle/area; windmill square = L − S − g;
      Versailles sizes k(m + g) − g, ratio 2:1:2:1; random plank same seed → same floor, shifts
      independent of the area, every row pair within the 6 in / ⅓ band (48, 24, 12 in planks); the
      nine older patterns hash identically to 603570a (computed in a 603570a worktree). Geometry
      suite 557/557.*
- [x] **T2 — Cuts for the new patterns.** Parallelogram axes, parts in the cut key, full extents,
      set-out, reuse refusal, full-tiles rule.
      *Verify:* unit tests — chevron pieces within their tile; Left/Right are different groups;
      Versailles cuts measured against their own size. (AC-1.5)
      *Verified 2026-12-13: 4 tests in `cuts017.test.ts` — chevron pieces carry part and full
      extents (ℓ + h tan θ × h) and stay within them, reconcile with the cut count, Left/Right never
      share a group; full chevrons are not cuts and set-out is from the point; Versailles cuts
      measured against their own piece; reuse refuses chevron/windmill/Versailles. Suite 561/561.*
- [x] **T3 — Border and rug in the engine.** `mix/`, field clip, `layoutMix`.
      *Verify:* unit tests — 8 × 10 ft, 3 in border of 3 × 6 at inset 0 and 6 in, rug with frame:
      field + regions + joints = room area; no field tile overlaps a region; field reaches the far
      walls; Centre a tile still on the room centre; L-shape; mitre and butt; a too-big inset is
      refused; perf case (large room, small tiles, border) within budget. (AC-2.x, 3.x, 6.3)
      *Verified 2026-12-13: 12 tests in `mix017.test.ts` — 8 × 10 ft herringbone field with a 3 in
      border of 3 × 6 at inset 0 and 6 in: band area exact, field + band + joints = floor area to
      < 1 mm², no field piece overlaps the border, the field reaches both far walls when inset;
      bordered grid field's full tiles are the plain room's (lattice unmoved), Centre a tile on the
      room centre; butt corners square-cut, mitred angled, no overlaps; L-shape; a 14 in inset in a
      2 ft room refused in words with the field the whole room; a hexagon rug with a 2 in frame
      (areas exact, centred, nothing overlaps). Fast path: every field piece's area equals
      polygon-clipping's for herringbone, grid, chevron and hexagon. Perf: 30 × 40 ft in 4 in tiles
      optimizes in 250–370 ms with a border vs 105–490 ms plain (it was 1.9 s before the convex
      clip path; polygon-clipping's sweep-line failures are retried with a micron nudge). Suite
      569/569.*
- [x] **T4 — Store, worker, canvas, 3D.** `mix` state, worker regions, 2D and 3D drawing.
      *Verify:* browser — border and rug draw in Cuts and Finish and in 3D; screenshots.
      *Verified 2026-12-13 (Playwright 1280, `t4.cjs`): 8 × 10 ft, 12 × 24 herringbone, 3 × 6 mitred
      border at the wall, 4 × 4 ft hexagon rug with a 2 in frame — the worker returns field 46,
      border 60 + 16, rug 137 + 50, frame 28 + 8 and floorArea 80 ft²; Cuts draws border/frame
      lavender and the rug green with a legend; Finish draws each product's own colour (border
      navy); 3D shows the border and rug as their own floors. No console errors. Set-out cards and
      the check lay the same field (`layoutRoom`). Screenshots reviewed.*
- [x] **T5 — Tile panel.** New patterns with pictures, angle, Shuffle, Versailles size, windmill
      warning, Border & rug section.
      *Verify:* browser at three sizes, ≥ 48 px targets on touch; guided step 3. (AC-5.1)
      *Verified 2026-12-13 (Playwright `t5.cjs`, guided step 3, at 1280 desktop, 820 × 1180 touch
      (Panels drawer) and 390 × 844 touch (Controls sheet)): you pick Chevron from its picture, then
      30° (tileConfig.angle = 30), then + Border and + Rug; the worker lays the border and inlay
      regions. On touch every button and select in the angle row and the Border & rug section is
      ≥ 48 × 48 px. No console errors. Screenshots reviewed.*
- [x] **T6 — One resolver: order, cut list, sheet, brief/estimate, proposal.**
      *Verify:* unit tests for `productLines` and capture areas; browser — stats card lines, cut
      list sections. (AC-4.x)
      *Verified 2026-12-13: `client/tests/products017.test.ts` (9 tests: lines and overages,
      order = Σ lines, areas add up to the floor, chevron per hand, Versailles priced per size,
      capture surfaces valid against SurfaceSchema, border keeps geometrySig); the client suite
      passes 185/185. Browser (`t6.cjs`, 1280): an 8 × 10 ft room in 12 × 24 herringbone with a
      3 × 6 mitred border shows the card lines "Field 12×24 52 +15 %" and "Border 3×6 88 +15 %",
      140 to buy; the cut list has Field (A–I) and Border (b1–b3) sections. Versailles shows four
      size lines. No console errors.*
- [x] **T7 — Saved.** Payload, server schemas, Prisma column, AI enums.
      *Verify:* server schema tests; device save → reload keeps it; old payload loads. (AC-6.1)
      *Verified 2026-12-13: `server/test/mix.test.ts` (10 tests; the server suite passes 70/70);
      `client/tests/products017.test.ts` adds mix payload round-trip and old-payload tests.
      Browser (`t7.cjs`): a 6 × 24 chevron at 30° with a 2-row butt 3 × 6 border and a 4 × 4
      checkerboard rug comes back the same after a reload (restored from this device); an
      applied payload without `mix` opens with no border, no rug and no angle. `Project.mix Json?`
      is added — **needs db:push**. `npm run typecheck:api` is clean.*
- [x] **T8 — Close-out.** Review gate: tests, typechecks, build, no-key, slow 3G, key grep;
      ROADMAP.
      *Verified 2026-12-13:
      - `npm test`: geometry 573/573, client 189/189, server 71/71 (after the close-out fixes:
        the estimate prices each product at its own face, a server proposal test with a border
        surface, and attic text per hand or size).
      - `npm run typecheck:api`, client and server `npx tsc --noEmit`: clean.
      - `npm run build:client`: ok. App 260.95 KB gzip, against 254.50 KB at 603570a
        (+6.5 KB); index 46.62 KB, unchanged.
      - No key, slow 3G (2 s latency, 400 kbit/s), production preview on a 390 touch phone: the
        first layout shows in 13.7 s, and + Border lays "Border 3×6 88 +15 %". The only console
        line is the app's own `/api/ai/health` 500, with no server behind the preview.
      - Guided steps 4 and 5 with a border: the set-out cards and the check are worked out for the
        field, with no errors.
      - The key grep prints nothing.*
