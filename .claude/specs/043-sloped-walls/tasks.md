# 043 — Sloped and half-height walls: tasks

- [x] **T0 — Branch, values before, spec.** `client/tests/fixtures/before043.json`: 40 runs' figures at be79d56, setting
      materials, camera and painted wall included. *Verify:* `before043.test.ts`.
- [x] **T1 — The top and the outline.** `walls/top.ts`, surfaces, features, benches, band, plan openings. *Verify:* area identity; the values before.
- [x] **T2 — Cuts and check.** `slant.ts`, letters, offcuts, thin cuts, waste causes, ledgers, best fit.
- [x] **T3 — Edges and materials.** `runEdges`, corners, a test for each row of the table.
- [x] **T4 — 3D and camera.**
- [x] **T5 — Store, saving, undo.** Schema, import check, round trips.
- [x] **T6 — Controls, flat view, cards.**
- [x] **T7 — Cut lists, sheet, Job mode, AI facts.**
- [x] **T8 — The cap.**
- [x] **T9 — Gate.** All tests, types, builds, leak check, the live version, browser at 1280, 820, 360.

## What was run at the gate (T9)

- Geometry 987, client 802, server 143 tests; types, `typecheck:api`, all builds, leak check (nothing).
- The live version, be79d56, run on a project saved here (10 ft wall sloping 8 → 4 ft, and a half wall with a cap): its
  server schema, device check and project file all accept it, dropping `top` and `cap` without a word. It lays the
  sloped wall level at its tallest, 80 sq ft for 60: high, never short. **The cap is not counted there at all**, and
  saving from the old version loses both fields for good.
- Browser at 1280, 820 and 360 px: slope made by its fields, swapped, an impossible size refused; band, bench, window,
  gable beside it; undo, redo, 3D, reload, sheet, Job mode; the same for a cap. No sideways overflow, no page overflow.
