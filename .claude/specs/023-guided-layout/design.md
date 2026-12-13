# 023 — Guided Layout · Design

## Shape of the change

```
SidebarPanels (018 D2 — mounted once per shell)
  ├─ guide.mode === 'all'    → today's JSX, verbatim (AC-1.5, AC-6.1)
  └─ guide.mode === 'guided' → <GuidedPanels>
        selection panels (WallPanel / NodePanel)            AC-1.4
        <StepRail/>  1 What · 2 Space · 3 Tile · 4 Start · 5 Check
        step body:   1 <StartChoices/>   (shared with StartCard)
                     2 RoomPanel+ShapePanel | PlanPanel | WallRunPanel
                     3 TilePanel
                     4 <SetOutStep/> (floor) | OptimizationPanel (run)
                     5 <CheckStep/> = <QualityCheck/> + <JobActions/> + Estimate/Takeoff/Assistant/Project
        <StepNav/>   ← Back · Next: The tile →

store/guideStore.ts (zustand, localStorage 'tileflow.guide'): mode, step, panelsRequest
                                                     └─ CompactShell opens sheet/drawer on a bump
HintBar.useHint ── idle + guided → stepLine(step, touch)  (utils/guide.ts, pure, tested)
HintBar ── renders "Next" when the line is a step line

hooks/useSetOutOptions ── debounced, only while step 4/5 visible
   │ builds variants: setOutVariants(room, plan?)          (guide/setout.ts, pure, tested)
   └─ own Worker(layout.worker.ts) ── { type: 'setout-options', room, tileConfig, optimizationConfig, variants }
                                         per variant: optimize | computeAlignmentOffset+computeLayout
                                         → layoutQuality(result, tile, room)  (geometry, tested)
                                         → preview polygons (full / cut / thin), capped
QualityCheck ── layoutQuality(store.layout) on the main thread (memo, step 5 only)
             ── fixes = chooseFixes(current, options)      (guide/setout.ts, pure, tested)
```

## Decisions

**D1 — Steps live in `SidebarPanels`, with today's JSX one switch away.** It is mounted exactly
once per shell (018 D2), so desktop, tablet and phone all get the steps from one edit. The "all"
branch is the old component body untouched — the no-regression argument is "same JSX", not "same
look". Nested panels keep their own `1 Room` / `2 Tile` / `3 Layout` badges in "all"; inside
guided steps a `.guided` wrapper hides `.step` badges by CSS so no panel file needs editing and
the rail is the only numbering (AC-1.6).

**D2 — A small store of its own.** `store/guideStore.ts` (zustand + localStorage, like
`siteStore`): `mode: 'guided' | 'all'`, `step: 1..5`, `panelsRequest: number`. Nothing is added to
the 1,925-line `tileFlowStore`, which 022 and 024 also edit. Default `guided`; the choice is
remembered. `panelsRequest` is bumped by "Next" in the hint line and by the Start card; the
compact shell opens the sheet (stop 1) or the drawer when it changes — a 6-line edit there.

**D3 — The hint line is the step line.** On a phone or tablet the panels are closed by default,
so progress cannot live only inside them. `useHint` already ends in idle fallbacks; in guided mode
those become `stepLine(step, ctx)` (pure): "Step 2 of 5 · The space — type the room size or draw
its shape". Touch variants drop key names (finding 8). `HintBar` shows a **Next** button when its
text starts with "Step " — no edit to `TileCanvas.tsx` beyond none at all (024 owns it). The pill
gets `data-testid="hint"` (finding 11's test-helper confusion).

**D4 — Set-out options are engine layouts, computed in a worker.** Each card is a *variant*: an
alignment plus a room whose anchor is set for that card:

| Card | alignment | anchor on the layout room |
|---|---|---|
| Least waste | `optimize` | none |
| Centred on the room | `center-tile` | none |
| Joint down the middle | `center-grout` | none |
| Full tiles from a wall (wall *i*) | `center-grout` | `point` at wall *i*'s midpoint, moved `max(g/2, 0.5 mm)` into the room |
| Centred on cut-out *n* | `center-tile` | `hole-centre` *n* |

*Full tiles from a wall* uses only what 011 built: a point anchor with *Centre a joint* puts a
joint through the point both ways — along the wall (so full tiles start there) and across its
middle (so the cuts at the two side walls match). Moving the point in by half a joint keeps it on
the floor (`anchorIssue` stays quiet) and the strip beyond the joint inside the joint, so no
phantom sliver. Offered only for walls parallel to the layout's axes (an angled wall keeps the
wall table's ⌗ "square to this wall", under More set-out options).

The worker answers `setout-options` with, per variant, the `LayoutResult` summary, the
`layoutQuality`, and preview polygons as flat number arrays split into full / cut / thin, skipped
above 2,500 tiles (the card then shows only its numbers). A dedicated worker instance (same
`layout.worker.ts`) keeps the main pipeline's request bookkeeping untouched. `optimize` on the L
kitchen took 131 ms in the main pipeline — fine off the main thread, never on the render path.
Debounce 300 ms; the request id of the latest dispatch wins.

**D5 — Applying a card goes through the store's own actions.** `setAlignment` first, then
`setLayoutAnchor` (so 011's "switched to Centre a tile" notice never fires for a card that already
chose its alignment). Both are undoable and work in a plan (anchor conversion to plan space is
011's). A card is "current" when alignment and anchor equal the variant's. In a pattern group,
`setLayoutAnchor` refuses anchors (011) — the step shows the group's alignment segmented control
instead of cards (AC-3.6).

**D6 — `layoutQuality` in the geometry package.** `layoutQuality(result, tile, room)`:

- `pieces = cutPieces(result, tile)` (012's measured pieces, in the tile's own frame);
- a piece's **cut size** is its dimension(s) that are short of the full tile (straight: one;
  corner/notched: the smaller); shaves are not cuts;
- **thin** when the cut size is under `SLIVER_FRACTION` (⅓) of that tile side. The brief (004)
  applies the same fraction to the smallest piece's area; on straight cuts they agree. A first
  version also flagged by area and called a 5 ⅜ × 11 ⅞ in corner piece "thin" on the bathroom —
  true to the brief, wrong to a tiler, and the words ("thin cuts (5 ⅜ in)") contradicted
  themselves, so the check measures lengths only;
- **where**: the boundary wall or cut-out edge nearest the piece's label point; walls parallel to
  the axes get a side name (top / bottom / left / right, screen orientation);
- **sides**: for layouts whose tiles are axis-aligned, the narrowest perpendicular cut at each of
  the four sides, `null` when only full tiles meet it; **centred** per axis when both sides match
  within max(¼ in, 2 % of the tile) or both are full.

`SLIVER_FRACTION` is exported and `client/src/api/ai.ts` `sliverRisk` uses it (AC-4.4) — the
brief's arithmetic is unchanged.

**D7 — Fixes are chosen by comparing engine results, never by fixed advice.** `chooseFixes(current,
options)` (pure): for thin cuts, the option with no thin cuts and the lowest waste (ties → largest
smallest cut); for waste ≥ 2 points above the best option without new thin cuts, that option; for
an off-centre room, a centred option without thin cuts. Turning the tile is a variant with
width/height swapped (`setTileOrientation`) included when the tile is not square. Nothing better →
no button, a sentence on where cuts can hide.

**D8 — Wording is a pure function.** `qualityWords(quality, format)` returns the verdicts and rows
("Smallest cut 5 ½ in — fine", "Thin cuts (1 ¾ in) at the left wall") with lengths formatted by
the existing `formatDisplayFromMM`. Every number in them comes from `layoutQuality`
(Constitution I).

**D9 — Job actions reuse what exists.** `SetOutSheet` and `JobMode` portal to `<body>`, so step 5
can mount its own instance; the proposal opens through `openProposal()` (022). The stats card's
buttons stay.

**D10 — No new dependency.** SVG previews are plain React elements.

## Files

| File | Change |
|---|---|
| `packages/geometry/src/cuts/quality.ts` (new), `index.ts`, `types/index.ts` | `layoutQuality`, `SLIVER_FRACTION`; `SetOutOptionsRequest/Response` in the worker union |
| `packages/geometry/src/__tests__/quality.test.ts` (new) | tests |
| `client/src/workers/layout.worker.ts` | `setout-options` case |
| `client/src/store/guideStore.ts` (new) | mode, step, panelsRequest |
| `client/src/utils/guide.ts` (new) | steps, `stepLine`, `qualityWords` |
| `client/src/components/Guide/setout.ts` (new) | variants, matching, `chooseFixes` |
| `client/src/hooks/useSetOutOptions.ts` (new) | worker dispatch |
| `client/src/components/Guide/*.tsx` (new) | GuidedPanels, StepRail, StepNav, StartChoices, SetOutStep, SetOutCard, QualityCheck, JobActions |
| `client/src/components/Shell/SidebarPanels.tsx` | guided / all switch |
| `client/src/components/Shell/CompactShell.tsx` | open panels on `panelsRequest` |
| `client/src/components/StartCard.tsx` | shared choices, five steps |
| `client/src/components/Canvas/HintBar.tsx` | step line, Next |
| `client/src/components/Controls/OptimizationPanel.tsx` | export `CentreOn`, `FineTune` (no behaviour change) |
| `client/src/api/ai.ts` | `SLIVER_FRACTION` |
| `client/src/index.css` | `.guided .step { display: none }` |
| `client/tests/guide.test.ts` (new) | steps, words, variants, fixes |

## Screenshots

Before: `shots/before-*.png` (see findings). After: `shots/after-*.png`, taken in T9.
