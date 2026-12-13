# 025 — Wall Check · Requirements

**Status:** Complete (T0–T8) — verified 2026-12-13
**Depends on:** 014 (wall runs: `layoutRun`, `runWarnings`, `runSurfaces`), 023 (guided steps,
`layoutQuality`, `measureCut`, `SLIVER_FRACTION`, the set-out worker), 018 (three shells) — all
merged at `7d28fe0`.
**Gemini capability:** none. No AI route, prompt or schema changes.

## Purpose

023 explains a **floor** layout in plain words with engine-checked one-click fixes. Wall runs
(showers, tub surrounds, backsplashes, niches) got none of it: the Shower example opens at
**44.6 % waste** in red, and step 5 only says "the wall run's own warnings are with its walls in
step 2". The engine already knows why. In the Shower, 70 % of the lost tile is cut off at the
sides of the walls: a 36 in wall holds 1½ tiles of 24 in, so every row is cut at both ends. The
other 28 % is the 5 ¾ in rows that centring a tile leaves at the top and the bottom. This spec
puts the 023 check, the reason and the fixes on wall runs.

## R1 — The engine reads a wall run's quality

**WHEN** a run has been laid (`RunLayout`)
**THE SYSTEM SHALL** compute `runQuality(run, layout)` in the geometry package, every figure from
the layout.

- **AC-1.1** Waste % (the run total's, so the check equals the stats card), full and cut counts.
- **AC-1.2** The smallest cut (a length, measured as 023 does with `measureCut`) and where it falls:
  which wall, and whether it is at the top, the bottom, an end of the run, a corner (inside or
  outside, between which walls) or round a feature (niche, window, valve, outlet, cut-out by id).
- **AC-1.3** Thin cuts (`SLIVER_FRACTION` of the tile side, as 023): how many, the narrowest, and
  each place they fall.
- **AC-1.4** Rows: the narrowest cut row at the top and at the bottom of the walls (null = full
  tiles) and the tile height they are cut from; none for patterns without level rows
  (herringbone, 45° diagonal, hexagon).
- **AC-1.5** Corners: for each corner, the narrowest cut on each side and whether it is thin.
- **AC-1.6** The niche and ledger warnings from 014 (`runWarnings`) are part of the result.
- **AC-1.7** Why the waste is what it is: the lost tile area split by cause, **wall sides**
  (corners and run ends), **top and bottom rows**, **features**. The biggest cause and, when it is
  at least a fifth of the loss, the second. Each cause carries the numbers behind it. For sides:
  the walls that lose most, their widths, and how many tiles span each one. For rows: the top and
  bottom row heights and the wall height. For features: which ones.
- **AC-1.8** Unit tested, including the Shower example's figures and that the cause parts sum
  to the run's lost area.

## R2 — Fixes the engine has checked

**WHEN** a run's check shows a problem
**THE SYSTEM SHALL** offer at most one one-click fix per problem, and only when the engine's
layout of that change is better than the current one.

- **AC-2.1** Candidate changes, one per variant, laid with `layoutRun` on the resolved run with the
  run's weights, as the main pipeline does: centre a tile, centre a joint, the engine's best fit,
  best fit on each wall (restart at the corners), centred on a niche / valve / window (up to two),
  rows from the setting / full tiles from the floor / a full row at the top (the ledger), the
  other continuity at the corners, turning the tile, and other grout widths within a usual range
  (1/16–3/16 in, 2–5 mm). The current settings are laid in the same batch, so like is compared
  with like.
- **AC-2.2** "Better" for each problem. **Thin cuts:** fewer thin cuts, a bigger smallest cut and
  waste no more than 2 points higher. **Waste:** at least 2 points less, no more thin cuts, and a
  smallest cut no smaller. **Rows:** neither row thin, no more thin cuts and no more waste. Nothing
  better → a sentence, no button.
- **AC-2.3** A fix is one click and one undo step (Ctrl+Z restores the run as it was). The niche fix
  is 014's "line up with the joints", shown in the check.
- **AC-2.4** Candidates are laid off the main thread, only while step 4 or 5 is shown for a run,
  debounced; a stale answer is dropped; while working the check says so; a failure leaves the
  check without fixes, never spinning.

## R3 — The check and the set-out cards for walls

- **AC-3.1** **WHEN** step 5 is shown for a wall run **THE SYSTEM SHALL** show a headline ("Good to
  go" / "Worth a look: …") and rows: **Waste** (with the reason in plain words when it is over
  10 %), **Smallest cut** (length and place), **Thin cuts** (count, narrowest, places), **Top and
  bottom rows** (heights, and the ledger's bottom row), **Corners**, **Niche** (when the run has
  one). A row with a problem shows its fix (R2) with the fix's result ("Waste 29 %, smallest cut
  5 ⅞ in").
- **AC-3.2** **WHEN** step 4 is shown for a wall run **THE SYSTEM SHALL** offer picture cards of the
  run, drawn from engine output: *Along the walls* — centre a tile, centre a joint, best fit,
  best fit on each wall, centred on a feature; *Up the walls* — rows from the setting, full tiles
  from the floor, a full row at the top. The card matching the run is marked; a setting that
  matches none shows as **Now**. The existing layout panel stays under **More set-out options**.
- **AC-3.3** The run stats card shows the plain-words reason for waste over 10 % in one line
  ("Most waste: the ends of walls 1 and 3 — 36 in is 1 ½ tiles of 24 in").
- **AC-3.4** Same in the desktop sidebar, the tablet drawer and the phone sheet; touch targets
  ≥ 48 px on coarse pointers; no horizontal overflow at 360 px.
- **AC-3.5** Lengths in the user's units through the app's formatters (`formatCut`,
  `formatWaste`); metric reads in cm/mm, imperial in fractions of an inch.

## R4 — Nothing regresses

- **AC-4.1** Floors' check and cards are unchanged; every existing test passes.
- **AC-4.2** `WallRun`, `RunLayout` and saved projects are unchanged; no new client dependency.
- **AC-4.3** Edits outside this spec's files stay minimal: one store action
  (`applyRunChange`), the worker's message switch, the geometry index.

## Out of scope

- Changing how waste counts a tile split across a corner (each piece is a tile; 015's offcut
  reuse shows what can be saved). Recorded as a decision for the user.
- Combined changes in one fix (e.g. turn the tile *and* restart). The check is re-run after each
  fix, so the next one shows if it helps.
- Moving a niche or valve (other than 014's snap), changing the pattern.
