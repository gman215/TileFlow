# 030 — Projects on this device: tasks

- [x] **T0 — Branch and spec.** `feat/030-device-projects` from `main` (aa0fc3d); baseline 639 geometry, 214 client, 82 server.
- [x] **T1 — Server answers.** `ApiError`, `NoBackendError`, timeouts. *Verify:* a test per row of the table.
- [ ] **T2 — Storage.** Entries, atomic write, `rev`, adoption, honest failures. *Verify:* unit tests, 018's included.
- [ ] **T3 — Actions.** Save, open, copy, rename, delete, start new, sync all. *Verify:* switch during a Save; failed
      write then retry; A → B → A with nothing mixed; two tabs.
- [ ] **T4 — File.** Export, validate, import. *Verify:* every example round-trips; bad files change nothing.
- [ ] **T5 — Interface.** Dialog, messages, entry points, badge, wording, ticks.
- [ ] **T6 — Gate.** All tests, builds, `typecheck:api`, leak grep; browser at 1280 / 820 / 360 with no key: 404
      backend, working backend, offline, reload, two projects, export → import, corrupt file, 018 upgrade.
