# 034 — Border and rug cuts on site: tasks

- [x] **T0 — Branch and spec.** `feat/034-border-rug-cuts` from `main` (001b136); the field's letters and tick
      signature of a bordered room pinned from the code before any change.
- [x] **T1 — One source of letters**, on the plan and in 3D too. *Verify:* pieces per letter against the engine
      for the border, rug and frame, on a single, plan and grouped room.
- [x] **T2 — Job mode data and ticks.** *Verify:* old field ticks apply; a new rug tile refuses only the rug's;
      ticks move with the project.
- [x] **T3 — Job mode rows, locate and phone sheet.**
- [x] **T4 — Set-out sheet**: letters on the drawing, hands and sizes, order rows, no clipped column.
- [x] **T5 — Gate.** Tests, builds, `typecheck:api`, browser at 1280 / 820 / 360 with no key, slow 3G.
      *Verified 2026-12-22: 696 geometry, 296 client, 101 server tests; builds and `typecheck:api` clean; leak grep
      empty. Headless Chromium without a key at 1280, 820 and 360, single and plan room (a pattern group at 1280)
      with a border, rug and frame: CSV, tick, locate, reload, a new rug tile refusing the rug's ticks only, no page
      or side column overflowing. Ticks written with the signature from before 034 show. A Versailles field, chevron
      and mosaic rugs in both units and looks. 3D names rug and frame pieces r1, f2. Slow 3G ready in 9 s.
      A shower run with a niche in its own tile and a drilled hole: ticks, locate, reload and pages, at 1280 and 360.*
