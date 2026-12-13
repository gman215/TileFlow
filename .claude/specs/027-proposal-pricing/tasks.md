# 027 — Proposal Pricing · Tasks

Pure modules first (tested), then schemas, then the UI, then the browser runs and the gate.

- [x] **T0 — Branch and spec.** `feat/027-proposal-pricing` from `main` (7d28fe0); requirements,
      design, tasks.
      *Verify:* `git branch --show-current` prints `feat/027-proposal-pricing`; `npm test` baseline.
      *Verified 2026-12-13: branch `feat/027-proposal-pricing` at 7d28fe0; `prisma generate`; baseline
      `npm test` = 473 geometry + 119 client + 46 server.*

### Pure modules

- [x] **T1 — Price list and arithmetic.** `priceList.ts`, `math.ts` (wall labour, items, job group),
      `types.ts` additions, `client/tests/proposal-pricing.test.ts`.
      *Verify:* parse drops bad fields and caps; a 022 option and snapshot cost exactly as before;
      wall labour rate; items under their surface and under "Materials and other work"; a worked
      total equals hand arithmetic to the cent. `npm test`. (AC-1.1, 1.2, 2.9, 5.2)
      *Verified 2026-12-13: 11 tests in `proposal-pricing.test.ts` — bad products / rates / materials
      dropped one by one, extra supplier field dropped, 60-product cap, garbage → empty, key-order-free
      equality; 022's fixture option still $488.75 (deposit $146.63) with no job lines; a 022 wall
      uses the single rate; wall rate 9 vs floor 6.50, null → no wall labour; items under their run,
      job lines for null / vanished runs; the worked example: 208.00 + 325.00 + 66.00 + 720.00 + 78.63
      + 175.00 + 98.97 + 49.00 + 600.00 = 2,320.60, tax 7.25 % 168.24, total $2,488.84, deposit 622.21;
      the client Zod takes the new fields, refuses an SVG before photo and an unknown list field; the
      snapshot schema has no `priceList`. Client 130 tests, `tsc` clean.*
- [x] **T2 — Fill and edges.** `fill.ts`, `capture.ts` (`trimMm`, `niches`), tests.
      *Verify:* tile price by product key; boxes from pieces per box (= `boxesForOrders`) and from
      coverage; project box size wins with a note; floor / wall labour; trim length of a run with a
      step and an outside corner; niche count; materials ⌈area ÷ coverage⌉; ft² → m² rate converted
      to the cent; edited lines kept, list lines replaced; old option skips trim / niches with a
      note. `npm test`. (AC-2.1–2.8)
      *Verified 2026-12-13: 12 tests in `proposal-fill.test.ts` + one capture assertion — key match
      either way round and hexagon; 6.50 / ft² → 69.97 / m², 4.25 / ft → 13.94 / m (once, to the
      cent); 90.00 ft² at 45 → 2 bags (an mm²-rounding 3 found and fixed: units now from the area as
      shown), 90.1 → 3; checkerboard by coverage 2 + 2 boxes; trim 1500 + 900 + 600 + 300 step + 2100
      outside corner, 1 niche (a valve ignored); a full fill: tile prices, floor boxes =
      `boxesForOrders([25], 8)`, labour 6.50 / wall 9, trim 18.5 ft, niche, thinset 3 bags on 130 ft²,
      membrane 1 roll on walls only, no notes, and the costed sum equal to the hand sum; project box
      size 6 kept over the list's 8 with a note; m² proposal: wall 96.88 / m², trim 5.64 m at 13.94;
      refill keeps an edited trim (qty 20), a typed line, a drain's count with the list's price, and
      does not duplicate materials; a pre-027 run skips trim / niches with "recapture"; an unlisted
      size named in the app's units; no wall rate → walls at the floor rate (as 022, AC-2.3) with a note
      (changed after review: it first left walls without labour); an empty list changes nothing;
      the fingerprint ignores the price list and the before photo. The capture test: the run surface
      equals `runEdges(run)`, floors carry no trim. Client 142, `tsc` clean.*
- [x] **T3 — Supplier order.** `supplier.ts`, tests.
      *Verify:* lines per product and colour, attic added, boxes, area; materials; CSV quoting;
      `mailto:` encoded and capped. `npm test`. (AC-3.1, 3.2)
      *Verified 2026-12-13: 6 tests in `proposal-supplier.test.ts` — two floors of one product: 25 + 10
      = 35 pcs, ⌈35 ÷ 8⌉ = 5 boxes (combined, as 012's takeoff), 70 ft²; a checkerboard wall split
      Light 30 / Dark 31, a separate line from the floor (as the takeoff's walls), no box size → noted;
      attic 1 box = 8 pcs on its own line; thinset 150 ft² at 45 → 4 bags; text and CSV agree; CSV
      header and a name with a comma and quotes quoted RFC 4180; without a list sizes are the names and
      no materials; `mailto:` subject / body percent-encoded and decoding back, a bad or header-injecting
      address refused, a 200-line body cut at a line under 1 800 chars with "attached CSV". Client 148.*

### Server and data

- [x] **T4 — Schemas.** client `types.ts` Zod and `server/src/proposalSchemas.ts`; server tests.
      *Verify:* the 022 fixture still parses on both sides; a draft with a price list, items, wall
      rate, trim, niches and a before photo parses on both; a snapshot with `priceList` is refused;
      bad photo / over caps refused; `fingerprint` ignores the price list and the photo. Server `tsc`,
      `npm test`. (AC-1.3, 1.4, 4.1)
      *Verified 2026-12-13: 13 server tests in `pricing.test.ts` — 022's fixture draft and snapshot
      parse on both sides; a 027 draft (list, items, wall rate, trim, niches, before photo) and
      snapshot parse on both sides and round-trip through `UpdateProjectSchema` (no new column);
      a snapshot with `priceList` refused on both; refused on both: SVG or over-cap before photo, an
      unknown "after", an unknown list field or labour key, 61 products, a negative item price, an
      unknown item ref, 61 items, a fractional niche count. The fingerprint test is in T2. Server
      59 tests, `tsc --noEmit` clean.*

### UI

- [x] **T5 — My prices and filling.** `priceListStore.ts`, `MyPricesTab.tsx`, `PricesTab.tsx`,
      `OptionsTab.tsx` (fill on capture).
      *Verify (browser):* enter products, rates, materials, supplier; reload → kept; capture → lines
      filled with the engine's quantities; override a line, refill → kept; Save / Load on a
      disposable Postgres → list in the project; another browser profile adopts it. (R1, R2)
      *Verified 2026-12-13 (`agent027/t5.cjs`, Vite :5341 → API :3053 → Postgres 16 :5473 after
      `prisma db push`), 17 / 17 PASS on the Shower example (2 in floor + 24 × 12 in 3-wall run with a
      niche): "Add the 2 sizes in this design" adds both; names, $48.50 per box of 30, $2.25 / ft² with
      10 ft² a box, floor 6.50, wall 9, trim 4.25, niche 175, drain 85, thinset 32.99 / 45 ft², supplier
      typed → in `localStorage` and back after a reload; capture A says "Priced from My prices"; the
      Prices card has trim (11 ft), niche (1), thinset (3 bags) lines; every one of 7 lines checks as
      qty × price = amount by hand and the subtotal $2,544.72 = Σ lines; trim changed to 20 → "changed
      by you", Fill again keeps 20; a drain added from "Add from my prices…"; Create → the project
      row's `proposal.priceList` and the option's items, wall rate 9, `trimMm`, `niches: 1` are stored
      (no new column); a fresh browser context Loads it and My prices adopts the project's list ("This
      browser had no prices…") into its own storage; no page errors. Screenshots looked at.
      Also: `openProposal(tab)` ignores a click event passed as the tab (CheckStep passes it to
      onClick).*
- [x] **T6 — Supplier order.** `SupplierTab.tsx`, `ProposalButton.tsx` tab, `JobMode.tsx` button.
      *Verify (browser):* lines equal the option's figures; Copy → clipboard; CSV downloaded and
      parsed; mailto href decoded equals the text; email disabled without an address; opened from
      job mode. (R3)
      *Verified 2026-12-13 (`agent027/t6.cjs`, My prices seeded in localStorage, Shower example),
      11 / 11 PASS: option A's supplier lines — "Mosaic 2x2, matte" 575 pcs = the option card's floor
      order, 20 × 30 boxes (⌈575 ÷ 30⌉), 15.97 ft²; "Porcelain 12x24 "Ash" (walls)" 85 pcs = the run's
      order, 170 ft² = 85 × 2 ft², 17 boxes by 10 ft² coverage; thinset 3 bags and Kerdi 1 roll; Copy
      → the clipboard equals the text shown; Download CSV → `Untitled-Project-order.csv` with the
      header and the quoted name; the Email button's `mailto:orders@example.com?subject=…` body
      decodes to contain the order text; supplier email cleared → button disabled with "Add your
      supplier's email in My prices."; "The design on screen now" lists 2 lines; job mode → Order
      closes job mode and opens this tab; at 390 px nothing is wider than the screen (colour column
      only when a checkerboard needs it); no page errors. Screenshots looked at.*
- [x] **T7 — Before / after and wording.** `BeforeAfter.tsx`, `ProposalDocument.tsx`.
      *Verify (browser):* upload a photo → shown beside the plan / 3D picture in preview at 390 px
      and 1280 px; printed PDF has it; shared `/p/` page shows it and requests no planner chunk;
      wording reviewed on screenshots. (R4, R5)
      *Verified 2026-12-13 (`agent027/t7.cjs`, Vite :5341 → API :3053 → Postgres :5473), 15 / 15 PASS:
      a 2400 × 1800 JPEG becomes a 1200 × 900 JPEG of 35 KB in the draft; the preview shows "Before
      and after" with the photo and option A's picture (no WebGL in this headless shell, so the plan
      picture — the 3D choice falls back to it); the client total equals the Prices tab total
      ($2,857.91); trim, niche, thinset under "Materials and other work"; "Each line is quantity ×
      price", "Deposit to book the work", "Offcuts (waste)"; no buffer / cut / supplier / price-list
      text; on the client's own figures every line checks by hand, subtotal $2,664.72 = Σ lines, tax
      7.25 % = $193.19, total $2,857.91, deposit 25 % = $714.48; print emulation shows the pair and
      `page.pdf` wrote a 223 KB A4 PDF (looked at as a print-media screenshot — no PDF rasteriser
      here); Create → Share → `/p/<token>`: the stored snapshot has the before photo, no `priceList`,
      no supplier address; opened at 390 px with touch: the pair stacked, no sideways scroll, the same
      total, and **no request** for the store, the price-list store, Konva, three, a worker, App or the
      photo editor; no page errors. Also a one-option proposal prints its card at half width (it was
      squeezed into a third by 022's print grid).*
      *3D "after" (`agent027/t9.cjs`, Chromium with ANGLE SwiftShader WebGL), 5 / 5 PASS: capture
      took 2 3D pictures (the run, then the floor room); a new before photo defaults to "3D"; the
      after is the option's first 3D picture — the shower run with its floor (it first preferred the
      ghost-walled floor picture; changed after looking at it); switching to "Floor plan picture"
      shows the plan; no page errors. `afterPicture` unit-tested. The PDF has 2 pages and 2 image
      objects (the card's plan and the after are one deduplicated image, plus the photo).*

### Close-out

- [x] **T8 — Review gate.** README / ROADMAP rows.
      *Verify:* `npm test`, `npm run typecheck:api`, `npm run build:client`, client and server
      `tsc --noEmit`; key grep empty; no-key run; slow-3G run of the public page and fill.
      *Verified 2026-12-13: README (My prices, Order from supplier, Before and after) and the ROADMAP
      row. Every AC traced to T1–T7. `npm test` 473 geometry + 148 client + 59 server = 680;
      `typecheck:api` exit 0; client and server `tsc --noEmit` clean; `build:client` clean — the public
      route is `PublicProposal` 7.9 KB + `ProposalDocument` 19.1 KB (+ `index`, `measurements`), neither
      imports zustand, Konva, three or a worker; the key grep prints nothing (exit 1). No key:
      `/api/ai/health` → `configured: false`, and every browser run (T5–T8) was without one.
      `agent027/t8.cjs` against the production build (`vite preview` :5342 → API :3053), 7 / 7 PASS:
      the shared page with its before photo loads on slow 3G (2 s latency, 400 kbps) in 13.1 s at
      390 px; capture + fill and the supplier order work throttled (both local); share shows
      "Sharing…" and completes in 9.4 s; offline share gives a plain message and the button is usable
      again; no page errors. No Prisma change — **no `db:push` for 027**.
      Phone (`agent027/t10.cjs`, 390 × 844 touch), 4 / 4 PASS: Job mode's header keeps Exit, the
      title (truncating), the 48 px Order button and "0 / 65 cut" inside 390 px, Order opens the
      supplier tab; My prices and Prices have no sideways scroll. After review, without a wall rate
      walls take the floor rate as 022 did (with a note); `npm test` 473 + 149 + 59.*
