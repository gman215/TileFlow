# 041 — Tile baseboards: tasks

- [x] **T0 — Branch, spec, values before.** `client/tests/fixtures/before041.json`: 15 jobs' counts, cuts, ticks,
      orders, options, fingerprints and saved data at dacaddb. *Verify:* `baseboard041.test.ts`.
- [x] **T1 — Engine.** Walls, corners, gaps, set-out, strips, cuts, 3D. *Verify:* geometry tests (28 new, all 799); the values before.
- [x] **T2 — Store and saving.** Edit, undo, outline edits, plan rooms, convert; schema, import check, round trip.
      The live version (dacaddb), run on these files: a single room opens from the device without it and drops it at the
      next save, and an exported file with it is refused; a plan's is kept on the device, and an import leaves it out.
- [x] **T3 — One count.** Card, takeoff, boxes, sheets, materials, supplier, prices, brief, estimate agree.
- [x] **T4 — Cuts, Job mode, set-out sheet.**
- [x] **T5 — Controls and plan line.**
- [x] **T6 — 3D and pictures.**
- [ ] **T7 — Gate.** All tests, types, builds, leak grep, browser at 1280, 820, 360.
