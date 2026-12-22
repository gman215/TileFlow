# 029 — Materials takeoff: tasks

- [x] **T0 — Branch and spec.** `feat/029-materials-takeoff` from `main`; baseline 606 geometry, 201
      client, 78 server.
- [x] **T1 — Engine.** `materials/`: joint fraction, grout weight, notch, coverage, grouping, bags.
      *Verify:* the Mapei table, and real layouts of every pattern.
- [ ] **T2 — Settings saved.** `orderStore`, `parseOrderSettings`, `OrderingSchema`.
      *Verify:* save → load round trip; an old project loads; bad values dropped / refused.
- [ ] **T3 — One resolver and the supplier order.** *Verify:* My prices wins by kind and `on`; text and CSV.
- [ ] **T4 — Materials panel** in step 5 and All controls.
- [ ] **T5 — Set-out sheet** rows and project total.
- [ ] **T6 — Gate.** Tests, build, `typecheck:api`, browser at 360 / 820 / 1280, no key, slow 3G; ROADMAP.
