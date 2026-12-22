# 029 — Materials takeoff: tasks

- [x] **T0 — Branch and spec.** `feat/029-materials-takeoff` from `main`; baseline 606 geometry, 201
      client, 78 server.
- [x] **T1 — Engine.** `materials/`: joint fraction, grout weight, notch, coverage, grouping, bags.
      *Verify:* the Mapei table, and real layouts of every pattern.
- [x] **T2 — Settings saved.** `orderStore`, `parseOrderSettings`, `OrderingSchema`.
      *Verify:* save → load round trip; an old project loads; bad values dropped / refused.
- [x] **T3 — One resolver and the supplier order.** *Verify:* My prices wins by kind and `on`; text and CSV.
- [x] **T4 — Materials panel** in step 5 and All controls.
- [x] **T5 — Set-out sheet** rows and project total.
- [x] **T6 — Gate.** Tests, build, `typecheck:api`, browser at 360 / 820 / 1280, no key, slow 3G; ROADMAP.
      *Verified 2026-12-22: 639 geometry, 208 client, 81 server tests; builds and `typecheck:api` clean;
      leak grep empty. Headless Chromium without a key: single room, border, two rooms (127.5 ft² ÷ 55 =
      2.3 → 3 bags, one order for both), shower with a floor; no page overflows on the sheet; changing
      thickness and notch did not re-lay and survived a reload from the device copy; production build on
      slow 3G ready in 11 s. App chunk +6.9 KB gzip. Not run: the Postgres round trip — the local database
      has no `Project.mix` / `Room.shower` (016 / 017 need `db:push`); the server schema is unit-tested.*
      *Review follow-up: each sheet page rounded its own bags up, so a shower job printed 1 + 3 where 3 are
      bought. Pages of a job with several rooms or runs now print the unrounded need, and the last page the
      job's bags (floor-and-walls jobs too). Checked on shower, backsplash, two rooms and one room: page
      totals match the panel, no overflow. A captured option keeps its own materials when the design changes.*
