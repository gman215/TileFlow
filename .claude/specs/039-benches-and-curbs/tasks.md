# 039 — Benches and tiled curbs: tasks

- [x] **T0 — Branch, spec, values before.** `client/tests/fixtures/before039.json`: five floors and three banded runs in
      both units, beside 038's 28 runs. Written at dacaddb; passes when read back.
- [x] **T1 — Bench engine.** Cut out of the walls, faces laid. *Verify:* area identity over 25 cases in both units, with
      niche, valve, window and band (69 tests, `bench.test.ts`); 038’s and 039’s values as before.
- [x] **T2 — Bench saved and in every list.** Schema, checkProject, undo; one resolver; cuts s1…. *Verify:* one test over
      all the lists in both units; round trips. (The live version opens such a project and drops the bench without a word.)
- [x] **T3 — Curb engine, saved, in every list.** `LayoutResult.curb`, c1…. *Verify:* 25 engine tests; every list in a room
      and a plan, both units, floor's tile and its own; undo, round trips; off = the floor exactly as before.
- [x] **T4 — Floor under a bench.** Linked rooms; undo, load, delete. *Verify:* `floor-bench039.test.ts`: the area off is
      the footprint, once, round a cut-out too; nothing laid under it; other room, origin and anchors untouched.
- [x] **T5 — Controls and flat view.**
- [x] **T6 — Sheet and Job mode.**
- [x] **T7 — 3D and pictures.**
- [x] **T8 — Gate.**
