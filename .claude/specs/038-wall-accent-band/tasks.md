# 038 — Wall accent band: tasks

- [x] **T0 — Branch, spec, values before.** `feat/038-wall-accent-band` from 8593525; 703 geometry, 423 client, 101 server.
      `client/tests/fixtures/before038.json` holds 28 runs' counts, cuts, ticks, marks, 3D, options and fingerprints.
- [x] **T1 — Engine.** The band laid; areas, corners, features, heights, drilled holes, marks, check. *Verify:* area
      identity over every case in both units; the values before. (67 tests, `band.test.ts`; all 28 runs as before.)
- [x] **T2 — Saved.** Server schema, `checkProject`, store edits, undo. *Verify:* round trip; what the live version does. (It opens such a file and drops the band without a word.)
- [x] **T3 — One resolver.** Card, takeoff, capture, supplier, materials, sheets, prices agree. *Verify:* one test over all;
      the proposal schemas from before 038 accept it.
- [x] **T4 — Cut list, CSV, Job mode, sheet.** Seen at 1280, 820, 360: b1… ticks, marks, phone sheet; no page of a banded
      run clipped; openings stay clear of the band. An order too long for the side column goes to the next page with the band's cuts.
- [x] **T5 — Controls and flat view.** Undo, redo, line up, reload; the band's fields and buttons 48 px on touch (not the
      shared info tip, about 14 px); no sideways overflow.
- [x] **T6 — 3D and pictures.** Cuts and Finish, the sheet's picture and a captured proposal option.
- [x] **T7 — Gate.** 771 geometry, 471 client, 113 server; api types, client tsc, three builds; leak grep empty.
