# 043 — Sloped and half-height walls: design

1. **`WallPanel.top?`** — `{ kind: 'slope', low: 'left'|'right', to, flat? }` or `{ kind: 'peak', left, right, at? }`.
   Only what `height` does not say, so the two cannot disagree: `height` is the high end or the peak. `flat` is the level
   stretch from the high end; no `at` is the middle. A side may be 0 (a wall that runs out to the floor).
2. **One module, `walls/top.ts`**, has every question about a top: its line, the height at x, the lowest and highest over a stretch,
   the outline, its length, the heights at a shared edge. Everything else asks it. `PanelSurface` and `PanelFrame` carry
   `top`, so they can be asked too. A level wall has no new key anywhere and no `room.shape`.
3. **A top that cannot be** (a plan wall that got shorter) is laid level at `height`, with an issue: high, not short.
4. **Outline = the room's shape.** The engine already lays any outline; lattice, frame and run height H do not move.
5. **Angled cuts** (`walls/slant.ts`). Only on walls with a sloped top: a piece with an edge on the slope is `angled`,
   even when the corner lost is too small for the cut list's rectangle test, and carries `slant`: the angle from level,
   and each corner cut off with its two legs. A turned or notched piece has the angle only, and is kept apart by its outline.
   The laid run says where its walls slope (`panels[].slopes`), so readers of a layout need nothing else. Same corner, legs and size: one letter. Floors keep their list as it was.
6. **Thin cuts.** A piece on the slope is measured as if the wall were a rectangle: thin only if its side, bottom or band
   makes it thin. Its loss is a new cause, `slope`. What this misses: a strip left between a window and the slope.
7. **"Best fit"** scores the smallest cut leaving out pieces on the slope: their points are there at every offset, so with them
   in, the search could not see a sliver at the floor. `optimizeGroup` takes an optional measure; without it nothing changes.
8. **The cap** is laid as a bench's top (039): whole tile edge at the front, cut at the back; strips share tiles as in 032.
   In the run's tile it is part of the walls' product, else `<run>:cap`, kind 'wall' (every run consumer expects that).

## Every use of a wall's height

Found by renaming `height` in `WallPanel`, `PanelSurface`, `RunSurfaces` and `PanelFrame` and reading the type errors in
the four packages, then by reading everything that draws `width × (bottom − top)`, which no compiler can find.

| Where | What it needs | Now |
|---|---|---|
| `surface.ts` H, `origin`, y flip; `layout.ts` anchors, ledger, H; `band.ts` H, strip, `bandHeights`; `niche.ts` box; `warnings.ts` H; `joints.ts` heights | tallest point | as it was |
| `surface.ts` room; `mesh.ts` backing; `WallRunView`, `WallRunPage`, `RunCards`, `useJobData` outlines | outline | `panelOutline` |
| `surface.ts` `featureProblem` | height at x | every corner under the top |
| `band.ts` `fits` | tallest point | on a wall that reaches its top somewhere; clipped by the outline |
| band's strip as drawn (canvas, sheet, mesh) | outline | `bandOutline` |
| `bench-plan.ts` too high, neighbour, "hides all" | height over its span | `lowestOver`, `highestOver` |
| `layoutBench` line-up | height over its span | capped at the lowest |
| `plan.ts` `planFeatures` | tallest, then height at x | above the slope altogether: left off; across it: reported |
| `plan.ts` `panelsFromPlan`, `store` `addRunFromPlan` | — | new walls are level |
| `quality.ts` top cuts, corners; `topRowLedger`, `evenRowsLedger`, wall height in "rows" | level stretch | `levelSpan`, `levelHeight` |
| `quality.ts` bottom cuts | tallest (y flip) | as it was |
| `cuts.ts` plumbs | height at x | drawn from `heightAt` |
| `fold.ts` | tallest (y flip) | carries `top` |
| `camera.ts` corners | outline | top line's points |
| `mesh.ts`, `WallRunView`, `WallRunPage` ledger | height at x | `spanAbove` |
| `mesh.ts` bounds, footprints; `room.ts` strips; `scene.ts` ceiling | tallest | as it was |
| `room.ts` `upperWall` | — | none over a sloped top (the ceiling is there) or a capped wall |
| `setting.ts` inside corners; `capture.ts` `runEdges` | heights at the shared edge | `sharedEdge` |
| `capture.ts` `runEdges` top | slant length | `topLength` |
| `job.ts`, `WallRunPage`, canvas labels | words | `wallSizeText` |
| `checkProject.ts` tile cap | tallest | as it was (high) |
| `store` `addPanel` | height at its end | `endHeights().right` |
| `store` `updatePanel` | tallest | not below a side |
| `wallRuns.ts` `defaultFeature`, `newBench` | height over its span | `lowestOver` |
| `wallRuns.ts` `newBand`, `band.ts` `bandStart` | tallest | as it was |
| `WallRunPanel` H field | tallest | replaced by the top's own fields |

## Setting materials

| | Sloped top | Cap |
|---|---|---|
| Board | true area | its area |
| Membrane, liquid and sheet | true area; corners at the shared height | its area; its joints with walls |
| Corner tape, sealant | inside corner: the lower height at the shared edge. The joint along a ceiling is not counted, sloped or level (as before) | each end against a wall: its depth |
| Primer | true area | its area |
| Spacers, clips | tiles laid | tiles laid |
| Trim | slant length of the top; steps and outside corners at the shared edge | its back edge and free ends where finished; the front is the wall's own top edge, counted once |
| Thinset, grout | true area | its area |

## The cap, as built

`WallPanel.cap` (`WallCap`), laid by `walls/cap.ts` into `RunLayout.caps`; it changes nothing of the walls' own layout.
Straight strips, sharing tiles as in 032; the wall's joints carry on unless a tile on end takes fewer. Where two capped
walls of one height meet, the first runs through and the second butts it: at an outside corner the second starts past
the first; at an inside corner the first runs on by the second's depth, so the corner is laid once either way. An end is
sealed where the user says it meets a wall, or beside a higher wall of the run; otherwise it is finished. Cuts are
lettered t1, t2 …. Both faces of a half wall in one run: the cap is turned on for one of them (the control says so).

## Small pieces along a slope

The layout leaves out pieces under 1 % of a tile. Along a slope that was a hole 3 × 2 in on a 24 × 12 tile, so there
(`slope-edges.ts`, `Room.slopes`) only pieces under 100 mm² are left to the joint. Level walls and floors are as before.

Cutting waste on board and membrane is 040's 10 % (ours), slope or not.

## Older versions (be79d56)

See tasks.md, T9: what it does was run, not assumed.
