# 036 — Safe updates: tasks

- [x] **T0 — Branch, spec, reproduction.** `feat/036-safe-updates` from `main` (8593525). *Verified: two builds, blank page for 3D and the proposal; blank start in six cases.*
- [x] **T1 — Worker.** Old shells kept, bounded. *Verify:* worker unit tests; two-build test, old release → new and new → newer.
- [ ] **T2 — Unread proposal.** *Verify:* tests through `offline/projects.ts`; browser.
- [ ] **T3 — Start.** *Verify:* each file stalled and missing in turn, first paint measured, `/p/` too.
- [ ] **T4 — Boundaries.** *Verify:* unit tests; each part's chunk withheld in the browser.
- [ ] **T5 — Notice and Reload.** *Verify:* unit tests; browser: first visit, fresh page, old tab, unsaved field, full storage.
- [ ] **T6 — Gate.**
