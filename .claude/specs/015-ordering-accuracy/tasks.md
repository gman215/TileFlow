# 015 — Ordering Accuracy · Tasks

The engine comes first (pure and tested), then the one order module and its persistence, then
every surface that reads it, then the AI inputs.

- [x] **T0 — Branch.** `feat/015-ordering-accuracy` from an up-to-date `main` (ca9a93c).
      (Constitution VIII)
      *Verified 2026-12-11: `git rev-parse --abbrev-ref HEAD` → `feat/015-ordering-accuracy`;
      baseline `npm test` 398 geometry + 7 client + 4 server = 409 passing.*

### Engine

- [x] **T1 — Offcut reuse.** `packages/geometry/src/cuts/reuse.ts`: `offcutReuse`,
      `layoutOffcutReuse`, `runOffcutReuse`, `DEFAULT_KERF_MM`; exported from the package index.
      *Verify:* unit tests (`reuse.test.ts`):
      - complementary straight cuts (w₁ + w₂ + kerf ≤ W) pair min(n₁, n₂);
      - with kerf pushing them over, they pair none;
      - a corner piece is taken from a strip it fits;
      - notched, angled, shave and split-tile pieces never match;
      - a hexagon layout and a checkerboard across colours give 0 matches across colours;
      - a square tile matches turned, a rectangular tile does not;
      - no tile is both donor and receiver;
      - the same input gives identical matches;
      - a real 2000 × 1000 room of 300 × 300 grid tiles from `computeLayout` reports
        `cutTiles = cutTileCount` and the expected saving;
      - a run across two panels matches between panels.
      Then `npm test`. (AC-4.1–4.4)
      *Verified 2026-12-11: 12 new tests in `reuse.test.ts`, all passing. Results:*
      - *4 + 3 complementary cuts pair 3; 180/119 pair at kerf 0 and not at 3 mm;*
      - *a corner piece comes from a 300 × 497 strip;*
      - *notched, angled, shave and split tiles give and take nothing; a hexagon gives 0;*
      - *checkerboard matches stay within a colour (`savedByVariant` [1, 0]);*
      - *a quarter turn is allowed only in a square tile; no tile is used twice (13 → 6 pairs);*
      - *a reversed input gives equal output;*
      - *a real 2000 × 1000 grid room: `cutTiles` 20 = `cutTileCount`, saved 7 (4 corners plus
        3 row pairs, the optimum); a 45° diagonal room saves 0;*
      - *a two-wall `layoutRun` matches across the walls.*

      *Receivers that cannot donate go first. Largest-first alone found 5 of 7 in the real room;
      design.md is updated. Geometry suite 410/410, client 7, server 4; geometry `tsc` clean.*

### Order core and persistence

- [x] **T2 — One order module.** `client/src/utils/order.ts`: `PATTERN_BUFFER`, `bufferFor`,
      `orderQuantity(tiles, pct)`, `colourOrders`, `layoutOrder`, `rowOrders(units)`,
      `bufferLabel`, attic parse/arithmetic. `client/src/store/orderStore.ts`: settings,
      setters, `bufferOf`, `useBufferOf`; `client/src/hooks/useOrder.ts`: the on-screen room's
      and a run's buffer. `planHelpers.tileTotals`/`wallTotals` take `bufferOf` and carry
      `units`/`buffers`. Every caller of the order functions passes the resolved buffer. The pct
      argument is required, so the compiler finds them all. Labels are left to T4/T5.
      *Verify:* client unit tests (`client/tests/order.test.ts`):
      - `orderQuantity` equals exact integer math for 0…5000 tiles at 0, 7, 10, 15, 33 and 50 %;
      - defaults by pattern;
      - override over the legacy pin over the default;
      - a mixed-buffer row rounds once and equals the old `⌈Σ × 1.1⌉` with one buffer;
      - checkerboard colours apart;
      - attic parse ("1 box", "2 boxes", "10", "10 tiles", "", junk) and box arithmetic, with
        and without a box size.
      Then `npm test` and client `tsc --noEmit`. (AC-1.1, 1.3–1.5, 2.2, 2.4)
      *Verified 2026-12-11: `client/tests/order.test.ts`, 11 tests, all passing:*
      - *the 0…5000 × {0, 7, 10, 15, 33, 50} % sweep equals integer math;*
      - *nine pattern defaults;*
      - *override > legacy pin > default, with 12.5 and 99 ignored;*
      - *checkerboard 51/50 at 15 % → 59 + 58;*
      - *a 55 + 45 row at 10 % → 110 (per-room ceilings would give 111); at 10 % and 15 % →
        113, labelled "10–15 %";*
      - *attic parse and box/tile arithmetic, with and without a box size;*
      - *a stored null reads as the legacy pin, and junk entries are dropped.*

      *Found while wiring: four call sites did `colourTiles(x).map(orderQuantity)`. With a
      second parameter, `map` would have passed the index as the percentage. All four now call
      `colourOrders(l, pct)`. `npm test` 410 + 18 + 4; `typecheck:api` clean; client build
      clean.*
- [x] **T3 — Saved with the project.** Prisma `Project.ordering Json?`, server Zod and routes,
      `client/src/api/client.ts` DTO, `useProjectActions` save/load (legacy pin, set after the
      plan is accepted).
      *Verify:*
      - server tests: a valid `ordering` parses; bad pct, key or unit give 400s; an absent value
        is fine;
      - client tests: a legacy herringbone project loads at 10 %, a 015 project follows the 15 %
        default, a rejected load leaves the settings alone;
      - `npx prisma validate`;
      (AC-5.1–5.4)
      *Verified 2026-12-11:*
      - *`server/test/ordering.test.ts`, 10 tests: a well-formed value parses; null and absent
        are accepted; empty maps default and the pin is kept. A fractional buffer, one over 50 %,
        a negative buffer, a non-product attic key, a third colour, a bad unit, zero stock, an
        unknown field and 201 rooms each fail on `ordering`.*
      - *`load-project.test.ts`, +3 tests and 1 extended. A pre-015 herringbone room → 10 %. A
        015 one → 15 %, with its run override and attic stock. A save sends the settings pruned
        to existing rooms and runs. A rejected plan leaves the settings untouched.*
      - *`prisma validate` (dummy URL) valid, `prisma generate` OK, server `tsc` clean.*
- [x] **T3b — Postgres round trip.** `prisma db push`, then save, reload and load against a real
      database, keeping overrides and attic stock; an old row loads pinned.
      *Verified 2026-12-12 on `integrate/wave-1` (015 + 019 + 021 merged) against a disposable
      Postgres 16 after `prisma db push` (both `ordering` and `finishes` columns created), in headless
      Chromium, 10 checks: Bathroom → herringbone → buffer 20 %, attic 6 tiles, a tile colour →
      Create stores `{"rooms":{"room":20},"attic":{"304.8x609.6":{"unit":"tiles","count":6}}}` and
      the look; a fresh page → Load shows 20 %, attic 6 and the order; a pre-015/pre-019 payload
      (no `ordering`, no `finishes`) saves 201 and a herringbone project loads pinned at
      "10 % auto"; no page errors.*

### Surfaces

- [x] **T4 — Cards, tile step, plan totals, takeoff.**
      - `BufferControl.tsx` on `StatsPanel` and `RunStatsPanel`;
      - single-room attic and To-buy lines;
      - `TilePanel` Attic stock field;
      - `PlanPanel` totals and attic rows;
      - `TakeoffPanel` rows, CSV and attic, with Sheet waste relabelled.
      *Verify:* `npm run build:client`, `npm test`.
      In the browser (headless Chromium):
      - herringbone reads "incl. 15 %" and grid "incl. 10 %";
      - choosing 12 % changes the order, and Auto restores it;
      - "1 box" with 8 per box shows "+1 box (8 tiles)" and To-buy;
      - a plan with two rooms of one product at 10 % and 15 % shows "incl. 10–15 %" and the
        exact sum;
      - the takeoff CSV says the same.
      (AC-1.2, 1.4–1.6, 2.1–2.4, 3.1, 3.4)
      *Verified 2026-12-11 in headless Chromium (Vite dev, no key), 22 checks, 0 page errors.
      Bathroom example:*
      - *grid shows "10 % auto" with 24 → 27; herringbone shows "15 % auto" with 26 → 30;*
      - *30 % → 34, without recomputing the layout (same `layout` object), stored as
        `{room: 30}`; it survives a switch to diagonal, and Auto gives 15 % again;*
      - *Per box 8 + "1 box" → "Attic stock +1 box (8 tiles)", "To buy 38 tiles · 5 boxes";*
      - *"junk" is refused with the hint.*

      *Apartment:*
      - *Bath set to Living's 24 × 24 merges into one row; Bath at 15 % gives
        "incl. 10–15 %" and 98 = ⌈(64·110 + 24·115)/100⌉;*
      - *the override is keyed by Bath's id;*
      - *2 boxes of attic stock show once in the plan totals;*
      - *the takeoff says "Sheet waste" and has the attic row;*
      - *the downloaded CSV has `"98","tiles (incl. 10–15 %)"`, attic rows in tiles and boxes,
        and no "incl. 10%".*

      *Screenshot reviewed. `npm test` 410 + 21 + 14; client build clean.*
- [x] **T5 — Sheet and cut lists.**
      - `SetOutSheet` RoomPage order block and project order page;
      - `WallRunPage` order row;
      - `CutListPanel` and the run cut drawer reuse line.
      *Verify:* `npm run build:client`, `npm test`.
      In the browser:
      - the sheet's order says the room's buffer;
      - the project page shows per-row buffers and attic rows;
      - the run page shows the run's buffer;
      - the reuse line equals `layoutOffcutReuse` for the layout;
      - `git grep -nE "10 ?%" client/src` finds no order label.
      (AC-2.3, 3.1, 4.5)
      *Verified 2026-12-11 in headless Chromium (fresh Vite dev, no key), 16 checks, 0 page
      errors.*

      *Bathroom, herringbone, 26 tiles:*
      - *the drawer's reuse line equals `layoutOffcutReuse` (no saving: every cut is angled) and
        says the order is not reduced;*
      - *the sheet reads "30 tiles incl. 15 %", "+1 box (8 tiles)", "To buy 38 tiles · 5
        boxes", and an Offcuts row with no "incl. 10 %".*

      *A centred grid room: the drawer shows "25 tiles (10 fewer)", equal to the engine.*

      *Apartment, Bedroom at 20 %:*
      - *the room page reads "114 tiles incl. 20 %";*
      - *the project page's Overage column says 20 % for that row;*
      - *the attic section shows "+12 tiles (2 boxes)" once, and no room page carries it.*

      *Shower run at 18 %:*
      - *the card shows 77 → 91 and the run page reads "incl. 18 %";*
      - *the run drawer's reuse line equals `runOffcutReuse` (28 fewer across the walls).*

      *`git grep -nE "10 ?%" client/src` leaves only comments about pre-015 projects and the
      two estimate strings T6 replaces. Screenshot reviewed. `npm test` 410 + 21 + 14; client
      build clean.*

### AI inputs

- [x] **T6 — The brief and the estimate quote the buffer.**
      - `formatted.orderBuffer` in types, schemas and `statsDto`/`formatForBrief`;
      - `BRIEF_V4` and `ESTIMATE_V2`, with the routes switched to them;
      - demo brief and demo estimate;
      - `EstimateContext.orderBuffer` and `atticTiles`, plus the attic line;
      - the EstimatePanel stale check.
      *Verify:*
      - `npm run typecheck:api`, `npm test`, client build;
      - a unit test that `overrideEngineQuantities` adds the attic line and keeps the tile
        quantity;
      - `git grep -nE "10 ?%" api` matches only V1–V3 prompts;
      - the demo estimate quotes the buffer.
      (AC-3.2, 3.3, 6.2, 6.3)
      *Verified 2026-12-11: `client/tests/ai-order.test.ts`, 6 tests, all passing.*
      - *A herringbone room's brief request has `formatted.orderBuffer` "15%" and order 30
        (⌈26 × 1.15⌉), and `BriefIn` accepts it. With a 20 % override the estimate request says
        "20%" with order 32, and `EstimateIn` plus `demoEstimate` quote "20%" beside 32.*
      - *A request without `orderBuffer` is refused.*
      - *`systemInstruction('brief'|'estimate')` contains the new wording and not "includes a
        10% allowance".*
      - *`overrideEngineQuantities` puts "Tile — attic stock" (8, engine, the tile's unit cost)
        after the tile line, keeps the tile at 30, and adds nothing at 0.*

      *`typecheck:api` clean. `git grep -nE "10 ?%" api client/src` leaves only the V1–V3 prompt
      text and comments about pre-015 projects. `npm test` 410 + 27 + 14; client build clean.*
- [x] **T6b — A live brief and estimate quote the buffer.** With `GEMINI_API_KEY` set, for a
      herringbone room: the brief says the order includes "15%", and the estimate's tile line is
      the engine's order with the attic line beneath it.
      *Verified 2026-12-12 on `main` after the wave 1 merge, live on `gemini-3.5-flash-lite` through
      the dev server, in headless Chromium: Bathroom → herringbone, attic 6 tiles → the card shows
      30 at "15 % auto", "To buy 36 tiles"; the streamed brief quotes 15 % and never 10 %; the
      estimate's tile line is "30 tiles — engine order quantity including 15% buffer", with
      "Tile — attic stock · 6 tiles" beneath it; no page errors.*

### Close-out

- [x] **T7 — Full verification.**
      - every AC;
      - `npm test`, `npm run typecheck:api`, client and server builds;
      - the key-leak grep;
      - with `GEMINI_API_KEY` unset, the order surfaces work (AC-6.3);
      - slow 3G (this spec adds no request beyond saving one more field);
      - README features and ROADMAP status.
      *Verified 2026-12-11:*
      - *`npm test`: 410 geometry + 27 client + 14 server = 451, up from 409. `typecheck:api`,
        client and server `tsc`, the client and server builds are all clean.*
      - *The key-leak grep prints nothing.*
      - *Headless Chromium, Vite dev with no key, the whole session throttled to slow 3G (400 ms,
        500 kbit/s; the dev bundle loads in 94 s):*
        - *the Bathroom example lays out;*
        - *the buffer control sets 20 % with no request;*
        - *Brief is disabled with "AI features are not configured on this deployment.";*
        - *the sheet reads "incl. 20 %";*
        - *no spinner is left and there are 0 page errors.*
      - *This spec adds no network request beyond one more field on save.*
      - *ACs by task: R1 (T2, T4), R2 (T2, T4, T5), R3 (T4–T6), R4 (T1, T5), R5 (T3, apart from
        the database round trip in T3b), R6 (all 398 pre-015 geometry tests unchanged and
        passing; V1–V3 prompts untouched; no-key run above).*
      - *README: three feature bullets plus the `ordering` column. ROADMAP status updated.*
      - *Open: T3b (Postgres) and T6b (live model), each needing a credential this agent may
        not read.*
      - *Found at review: the order settings outlived their project. After a legacy load, a new
        example stayed pinned at 10 % and saved that pin. `loadTemplate` and `startEmptyPlan` now
        call `useOrderStore.newProject()`, which drops overrides and the pin and keeps attic
        stock. A test covers it: legacy load → example → herringbone 15 %, no `fallback` in the
        save, and an empty plan clears too. Client tests 28.*
