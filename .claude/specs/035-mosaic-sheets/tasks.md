# 035 — Mosaic sheets: tasks

- [x] **T0 — Branch and spec.** `feat/035-mosaic-sheets` from `main` (001b136). Orders of the shower example, with
      and without a niche in the mosaic, written down from `main` in `client/tests/fixtures/before035.json`.
- [x] **T1 — Engine.** `sheets/`. *Verify:* pieces from a size, both halves of the rule, shares add up.
- [x] **T2 — Setting saved.** `orderStore`, `parseOrderSettings`, `OrderingSchema`. *Verify:* round trip through a
      project file; bad values dropped / refused; an old project unchanged.
- [x] **T3 — Resolver, options, prices, supplier.** `captureSurfaces`, `utils/sheets.ts`, `math`, `fill`, `supplier`, schemas.
      *Verify:* covers pieces and area; floor + niche rounded once; every price unit; `before035.json` unchanged.
- [x] **T4 — The field**, in the tile step, border / rug and niche; attic stock in sheets.
- [x] **T5 — Every surface.** Cards, plan totals, takeoff, sheet, phone, options, prices.
- [x] **T6 — Gate.** Tests, builds, `typecheck:api`, browser at 360 / 820 / 1280 without a key.
      *Verified 2026-12-22: 703 geometry, 297 client, 101 server tests; builds and `typecheck:api` clean; leak grep
      empty. Headless Chromium without a key at 1280, 820 and 360: the shower example 575 tiles → 17 sheets, with its
      niche in the same mosaic 21 (16.5 + 4.4) on the card, print, phone, option and supplier order; an option captured
      before stays 819 tiles at $367; prices per sheet, area, piece and box; two rooms and a niche 145 sheets on the
      card, plan totals, takeoff, project page, phone and supplier; a rug in metric; reload. No sheet page overflows.*
      *Review follow-up: a shared page said "21 sheets" as if to buy; it now leads with its need. The field keeps its
      boxes when only its rug is on sheets.*
      *Not run: Postgres round trip, slow 3G, a real phone.*
