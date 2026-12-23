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
- [ ] **T6 — Gate.** Tests, builds, `typecheck:api`, browser at 360 / 820 / 1280 without a key.
