# 036 — Safe updates: tasks

- [x] **T0 — Branch, spec, reproduction.** `feat/036-safe-updates` from `main` (8593525). *Verified: two builds, blank page for 3D and the proposal; blank start in six cases.*
- [x] **T1 — Worker.** Old shells kept, bounded. *Verify:* worker unit tests; two-build test, old release → new and new → newer.
- [x] **T2 — Unread proposal.** *Verify:* tests through `offline/projects.ts`; browser.
- [x] **T3 — Start.** *Verify:* each file stalled and missing in turn, first paint measured, `/p/` too.
- [x] **T4 — Boundaries.** *Verify:* unit tests; each part's chunk withheld in the browser.
- [x] **T5 — Notice and Reload.** *Verify:* unit tests; browser: first visit, fresh page, old tab, unsaved field, full storage.
- [x] **T6 — Gate.**
      *Verified 2026-12-22: 703 geometry, 446 client, 101 server tests; builds and `typecheck:api` clean; leak grep empty. Headless Chromium on production
      builds served as the host does (a missing file is a 404), API stood in for, no key: the release before this → this one and this → a newer one, old tab
      online and offline (3D floor and walls, set-out cards, proposal with pictures, sheet, Job mode); five deploys; each file stalled or missing at the start; at
      1280 / 820 / 360 px every message, the notice, full storage, an app that throws, an unreadable proposal; 030's suite. First paint 24–60 ms with fonts,
      stylesheet or scripts stalled; slow 3G starts in 10 s, "Loading…" from 0.5 s.*
      *Not run: Safari, Firefox, a phone, Vercel itself.*

## Found on the way

- Google Fonts' stylesheet held back the whole app: when it did not answer, the page stayed blank with no error. A possible cause of the blank phone start seen
  after a deploy; not proven to be it.
- Clearing an extra's name in the proposal saved a proposal that could not be read back: all options lost on the next visit. Fixed.
