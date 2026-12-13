# 025 — Wall Check · Design

## Shape of the change

```
packages/geometry/src/walls/quality.ts (new)
  runQuality(run, layout, surfaces?) → RunQuality         R1 (pure, tested)
  runVariants(run, { grouts }) → RunVariant[]              R2 candidates (cards + fix-only)
  applyRunChange(run, change) / isCurrentChange(run, change)
  evaluateRunOption(id, run, config) → RunOption           layoutRun + runQuality + preview
  chooseRunFixes(current, candidates) → RunFix[]           R2 "better" rules

client/src/workers/layout.worker.ts   ── 'run-options' → evaluateRunOption per variant
client/src/hooks/useRunOptions.ts     ── debounced 300 ms, latest wins, step 4/5 + walls only
client/src/utils/runCheck.ts          ── words: rows, headline, reason, card text (pure, tested)
client/src/components/Guide/RunCheck.tsx  ── step 5 for walls
client/src/components/Guide/RunCards.tsx  ── step 4 for walls
client/src/components/Controls/RunStatsPanel.tsx ── one "why" line
client/src/store/tileFlowStore.ts     ── applyRunChange(runId, change): one editRun = one undo step
```

## Decisions

**D1: read the run per panel and name places by the wall run's own terms.** `runQuality` walks
each panel's `LayoutResult` and its `PanelSurface` (room coordinates, y down from the panel
top). It does not reuse the floor's `CutSpot` from `layoutQuality`. `runSurfaces` turns a feature
touching an edge into a notch and leaves drilled features out, so hole indices are not feature
indices. A piece's place comes from its tile's clipped box: cut short at the panel's top or bottom
edge, at its left or right edge (a **corner** when another panel is on that side, typed from
`panel.corner`, else a **run end**), or within 1 mm of a feature's outline (by id and kind).
The smallest cut and thin cuts reuse 023's `measureCut` and `SLIVER_FRACTION`.

**D2: why the waste, by lost area.** For a cut tile, lost = tile face − clipped area (the same
sum `computeLayout`'s waste is built from). Its clipped box (w × h) inside the tile (W × H) splits
the loss exactly: `(H − h)·W` up the wall, `(W − w)·h` along it, `w·h − area` inside the box (a
notch round a feature). The vertical part goes to the top or bottom row, the horizontal part to
the side it was cut on (half each when cut on both, a wall narrower than a tile), and anything not
at an edge goes to features. The three cause totals add up to `Σ lost`, which is tested. The
reason carries numbers only (widths, tile size, row heights, shares); the client words them.

On the Shower (Centre a tile): sides 70 %, rows 28 %, features 3 %, which gives "Most of the
waste is at the sides of walls 1 and 3: 36 in is 1 ½ tiles of 24 in, so every row is cut at both
ends. Centring also leaves 5 ¾ in rows at the top and bottom."

**D3: rows from the pieces, not the lattice.** The top row's height is the narrowest piece cut in
height whose box touches the panel top, across panels (the bottom row likewise). This reads what
was laid (ledger, drilled valves and notches included) and agrees with 014's `bottomCourse`.
Patterns with no level row (`coursesOf` refuses them) report `rows: null`.

**D4: variants are changes, applied in one step.** A `RunChange` is a partial set of
`alignment`, `anchor` (null = run centre), `startHeight` (null = none), `continuity` (every corner)
and `tile` (`{ width, height }` or `{ grout }`). `applyRunChange` is pure. The store's
`applyRunChange(runId, change)` wraps it in one `editRun`, so a fix that restarts three corners is
one undo step. A card is current when `isCurrentChange(run, change)`, meaning applying it changes
nothing.

| Variant | Group | Change |
|---|---|---|
| Centre a tile | along | `center-tile`, anchor run centre, wrap |
| Centre a joint | along | `center-grout`, anchor run centre, wrap |
| Engine's best fit | along | `optimize`, wrap |
| Best fit on each wall (≥ 2 walls) | along | `optimize`, restart |
| Centred on the niche / valve / window (≤ 2, niche and valve first) | along | `center-tile`, `feature-centre`, wrap |
| Rows from the set-out | up | no ledger |
| Full tiles from the floor | up | ledger 0 |
| Full row at the top (courses only, when ≠ floor) | up | ledger at `(H − bottom) mod pitch` |
| Other continuity (≥ 2 walls) | fix | flip every corner |
| Turn the tile (not square, not hexagon) | fix | swap width/height |
| Grout g (each usual width ≠ current) | fix | `{ grout }` |

Variants are built from the **resolved** run (linked plan walls give their widths), and the change
is applied to the stored run. The two differ only in widths and plan openings, which no change
touches.

**D5: one worker answer serves both steps.** `useRunOptions` sends `{ id: 'current', run }` plus
every variant's changed run to the set-out worker (023's instance, a new `run-options` case). The
weights are the run's and the search budget is the app's, exactly as `dispatchRuns` does. With an
optimize alignment each layout takes about 0.25 s, and at most about 12 variants means about 3 s
off the main thread. The cards show "working out…" and the check says "Comparing other set-outs…"
until the answer comes. Preview polygons are in run engine space, shifted by each panel's origin,
and capped like 023's.

**D6: "better" is the engine's numbers, per problem.** `chooseRunFixes(current, candidates)`:

- **thin** (current has thin cuts): candidates with fewer thin cuts, a smallest cut more than 1 mm
  bigger, and waste ≤ current + 2. Sorted by no thin cuts first, then fewer, then waste.
- **waste** (current > 10 %): waste ≤ current − 2, thin count ≤ current, smallest cut ≥ current
  − 1 mm. Sorted by the lowest waste. Dropped when the thin fix already saves 2 points (one
  button, as 023 T8).
- **rows** (the top or bottom row is thin): both rows fine, thin count ≤ current, waste ≤ current.
  Dropped when an earlier fix is the same variant.

The smallest-cut guard matters on the Shower. Turning the tile cuts waste to 32 % but leaves a
⅛ in strip at the wall ends, because three 12 in tiles plus grout are wider than 36 in. The engine
sees that and does not offer it.

**D7: words are a pure function.** `utils/runCheck.ts`: `runRows`, `runHeadline`, `wasteReason`,
`spotWords`, `runCardText`, `runFixText`, lengths through `formatCut` / `formatWaste`. "1 ½ tiles"
rounds to the nearest quarter, with "about" when it is not exact.

**D8: what stays.** Step 2 (WallRunPanel) keeps its notes and "Set out from" / "Start height". Step
4's old segmented control and weights move under **More set-out options**. The stats card keeps
every button and gains one line.

## Files

| File | Change |
|---|---|
| `packages/geometry/src/walls/quality.ts` (new) | R1, R2 engine |
| `packages/geometry/src/__tests__/walls-quality.test.ts` (new) | tests |
| `packages/geometry/src/index.ts`, `types/index.ts` | exports; `RunOptionsRequest/Response` |
| `client/src/workers/layout.worker.ts` | `run-options` case |
| `client/src/hooks/useRunOptions.ts` (new) | worker dispatch |
| `client/src/utils/runCheck.ts` (new) | words |
| `client/tests/run-check.test.ts` (new) | words, variants for the presets |
| `client/src/components/Guide/RunCheck.tsx`, `RunCards.tsx` (new) | step 5 / step 4 for walls |
| `client/src/components/Guide/CheckStep.tsx`, `SetOutStep.tsx` | route walls to the above |
| `client/src/components/Controls/RunStatsPanel.tsx` | reason line |
| `client/src/store/tileFlowStore.ts` | `applyRunChange` action |
