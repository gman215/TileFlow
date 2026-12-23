# 032 — Niche interiors: tasks

- [x] **T0 — Branch and spec.** `feat/032-niche-interiors` from `main` aa0fc3d; baseline 639 geometry, 214
      client, 82 server. An old shower's counts, capture and signature written down before any change.
- [x] **T1 — Engine.** `interior`, `layoutNiche`, `runProducts`, cut lists. *Verify:* areas against the real
      surface, shelves and own tile; packing never overlaps; the old shower's figures.
- [x] **T2 — Saved.** Server schema, store edits, defaults. *Verify:* payload → parse → apply is equal; undo.
- [x] **T3 — One resolver.** Card, takeoff, capture, supplier, materials, pricing. *Verify:* they agree;
      labour is charged once; the old capture and signature.
- [x] **T4 — Controls** on the niche.
- [x] **T5 — Cut list, sheet, Job mode, flat view.**
- [x] **T6 — 3D.**
- [x] **T7 — Gate.** Tests, builds, `typecheck:api`, leak grep, browser at 360 / 820 / 1280 without a key.

## Results

- Geometry 671 passed, client 225, server 94; client and server builds, `typecheck:api` and the leak grep clean.
- Browser, no key: shower example at 1280 (off/undo, depth 4 in, 2 shelves, own mosaic, hexagon, reload from the
  device copy, 3D Finish and Cuts with tips, cut list, sheet, two options, supplier order), 820 and 360 (controls,
  Job mode, phone sheet); no sheet page overflows and no page scrolls sideways. The production build opens it too.
- Found on the way: Ctrl+Z did nothing while a tick box or list kept the focus (`WallRunView`); a wall page whose
  side column was already full would have clipped its drilled holes once rows were added, so they move on.
