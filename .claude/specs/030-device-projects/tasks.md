# 030 — Projects on this device: tasks

- [x] **T0 — Branch and spec.** `feat/030-device-projects` from `main` (aa0fc3d); baseline 639 geometry, 214 client, 82 server.
- [x] **T1 — Server answers.** `ApiError`, `NoBackendError`, timeouts. *Verify:* a test per row of the table.
- [x] **T2 — Storage.** Entries, atomic write, `rev`, adoption, honest failures. *Verify:* unit tests, 018's included.
- [x] **T3 — Actions.** Save, open, copy, rename, delete, start new, sync all. *Verify:* switch during a Save; failed
      write then retry; A → B → A with nothing mixed; two tabs.
- [x] **T4 — File.** Export, validate, import. *Verify:* every example round-trips; bad files change nothing.
- [x] **T5 — Interface.** Dialog, messages, entry points, badge, wording, ticks.
- [x] **T6 — Gate.** All tests, builds, `typecheck:api`, leak grep; browser at 1280 / 820 / 360 with no key: 404
      backend, working backend, offline, reload, two projects, export → import, corrupt file, 018 upgrade.
      *Verified 2026-12-22: 639 geometry, 246 client, 82 server tests; builds and `typecheck:api` clean; leak grep
      empty. Headless Chromium on the production build with no key, API mocked, at 1280 / 820 / 360: all of the above,
      plus full storage at 360 and 1280. The upgrade ran on a real 018 copy: the build of aa0fc3d wrote it, this build
      opened and listed it, and the old build still opened it afterwards. Import also ran on the dev server.
      `plan-perf` failed once under load and passed alone. Not run: a real Express and Postgres, Safari.*
      *Review follow-up: a synced project opened from the server in a later visit was taken for another tab's and
      split off, without its server id; its regression test fails without the fix. An example that was only named is now
      listed when left, waiting Saves are sent at the start of a visit, and the tile limit was measured and lowered.*
