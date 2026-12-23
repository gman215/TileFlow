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

- Geometry 672 passed, client 228, server 94; client and server builds, `typecheck:api` and the leak grep clean.
- Browser, no key, shower example. At 1280, 820 and 360: inside off and on, depth, own tile and pattern, Ctrl+Z,
  reload from the device copy, sheet, 3D, an option and its supplier order with the niche's tile. At 1280 also
  shelves, hexagon, cut list and 3D tips; at 820 and 360 also Job mode and the phone sheet. No sheet page
  overflows and no page scrolls sideways. The production build opens the example.
- The wall view has no undo button on a touch screen (as before 032): undo there was checked with the keyboard.
  A tile's colour and box size are not in the undo history anywhere in the app, so a niche's are not either.
- The client's copy of a proposal costs what the installer's does, through both schemas.
- Found on the way: Ctrl+Z did nothing while a tick box or list kept the focus (`WallRunView`); a wall page whose
  side column was already full would have clipped its drilled holes once rows were added, so they move on.
