# 033 — Undo everywhere, and reopening on the work: tasks

- [x] **T0 — Branch and spec.** `feat/033-undo-and-reopen` from `main` (001b136).
- [x] **T1 — History core.** `store/history.ts`, the store's actions wrapped. *Verify:* table test over every action.
- [x] **T2 — One press, one step.** Set-out cards, sketch, assistant message, size fields. *Verify:* store tests.
- [x] **T3 — Between projects.** Examples, new plan, open, import, copy. *Verify:* tests through `offline/projects.ts`.
- [x] **T4 — Buttons and keys** in the wall view and 3D. *Verify:* browser, 1280 / 820 / 360 px.
- [x] **T5 — Reopen on the work.** `offline/lastView.ts`. *Verify:* tests, browser reload.
- [x] **T6 — Gate.** Tests, builds, `typecheck:api`, leak grep, browser with no key.
      *Verified 2026-12-22: 696 geometry, 388 client, 101 server tests; builds and `typecheck:api` clean; leak grep empty.
      Headless Chromium, no key, dev server at 1280 / 820 / 360 px (clicks, taps, keys): border, rug, tile size, pattern, slider, a
      rectangle's edge, a niche moved and changed, undo and redo flat and in 3D, a switch between two projects, reloads of
      a walls-only job and a floor job. At 1280 px also a plan corner, a drawn outline, a colour, Ctrl+Z in Job mode.
      Touch buttons measure 48 px (56 on the phone). Drawing an outline by tap from an empty history: Undo takes back a corner. Production build: a walls example reopens on its walls, also on slow 3G (ready in 10 s).*
      *Not run: a live assistant message (no key), Safari, the Postgres round trip (nothing saved changed).*

## Found on the way

- Leaving a size field wrote its rounded text back (an empty step, or a tiny change). Fixed for every size field.
- With the Wall tool on, undo switched drawing off while the tool still looked chosen, and Ctrl+Z did nothing. Fixed; while
  drawing, undo takes back the last corner.
- A wall run deleted and brought back within the worker's 150 ms was never laid again. Fixed.
