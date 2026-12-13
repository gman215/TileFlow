# 027 — Proposal Pricing · Tasks

Pure modules first (tested), then schemas, then the UI, then the browser runs and the gate.

- [x] **T0 — Branch and spec.** `feat/027-proposal-pricing` from `main` (7d28fe0); requirements,
      design, tasks.
      *Verify:* `git branch --show-current` prints `feat/027-proposal-pricing`; `npm test` baseline.
      *Verified 2026-12-13: branch `feat/027-proposal-pricing` at 7d28fe0; `prisma generate`; baseline
      `npm test` = 473 geometry + 119 client + 46 server.*

### Pure modules

- [ ] **T1 — Price list and arithmetic.** `priceList.ts`, `math.ts` (wall labour, items, job group),
      `types.ts` additions, `client/tests/proposal-pricing.test.ts`.
      *Verify:* parse drops bad fields and caps; a 022 option and snapshot cost exactly as before;
      wall labour rate; items under their surface and under "Materials and other work"; a worked
      total equals hand arithmetic to the cent. `npm test`. (AC-1.1, 1.2, 2.9, 5.2)
- [ ] **T2 — Fill and edges.** `fill.ts`, `capture.ts` (`trimMm`, `niches`), tests.
      *Verify:* tile price by product key; boxes from pieces per box (= `boxesForOrders`) and from
      coverage; project box size wins with a note; floor / wall labour; trim length of a run with a
      step and an outside corner; niche count; materials ⌈area ÷ coverage⌉; ft² → m² rate converted
      to the cent; edited lines kept, list lines replaced; old option skips trim / niches with a
      note. `npm test`. (AC-2.1–2.8)
- [ ] **T3 — Supplier order.** `supplier.ts`, tests.
      *Verify:* lines per product and colour, attic added, boxes, area; materials; CSV quoting;
      `mailto:` encoded and capped. `npm test`. (AC-3.1, 3.2)

### Server and data

- [ ] **T4 — Schemas.** client `types.ts` Zod and `server/src/proposalSchemas.ts`; server tests.
      *Verify:* the 022 fixture still parses on both sides; a draft with a price list, items, wall
      rate, trim, niches and a before photo parses on both; a snapshot with `priceList` is refused;
      bad photo / over caps refused; `fingerprint` ignores the price list and the photo. Server `tsc`,
      `npm test`. (AC-1.3, 1.4, 4.1)

### UI

- [ ] **T5 — My prices and filling.** `priceListStore.ts`, `MyPricesTab.tsx`, `PricesTab.tsx`,
      `OptionsTab.tsx` (fill on capture).
      *Verify (browser):* enter products, rates, materials, supplier; reload → kept; capture → lines
      filled with the engine's quantities; override a line, refill → kept; Save / Load on a
      disposable Postgres → list in the project; another browser profile adopts it. (R1, R2)
- [ ] **T6 — Supplier order.** `SupplierTab.tsx`, `ProposalButton.tsx` tab, `JobMode.tsx` button.
      *Verify (browser):* lines equal the option's figures; Copy → clipboard; CSV downloaded and
      parsed; mailto href decoded equals the text; email disabled without an address; opened from
      job mode. (R3)
- [ ] **T7 — Before / after and wording.** `BeforeAfter.tsx`, `ProposalDocument.tsx`.
      *Verify (browser):* upload a photo → shown beside the plan / 3D picture in preview at 390 px
      and 1280 px; printed PDF has it; shared `/p/` page shows it and requests no planner chunk;
      wording reviewed on screenshots. (R4, R5)

### Close-out

- [ ] **T8 — Review gate.** README / ROADMAP rows.
      *Verify:* `npm test`, `npm run typecheck:api`, `npm run build:client`, client and server
      `tsc --noEmit`; key grep empty; no-key run; slow-3G run of the public page and fill.
