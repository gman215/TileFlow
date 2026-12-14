# 016 — Shower Floors & Movement Joints · Design

## Shape of the change

```
packages/geometry/src/types/index.ts      + ShowerFloor, ShowerDrain; Room.shower? (appended)
packages/geometry/src/shower/rules.ts     data: slopes, limits, lippage, LFT, EJ171 — with sources
packages/geometry/src/shower/slope.ts     showerSlope(room) → facets, heightAt, rises, volume, flags   R2
packages/geometry/src/shower/envelope.ts  foldStep / tileSuitability / splitShowerLayout             R3
packages/geometry/src/shower/joints.ts    movementJoints(room, layout, tile, exposure)               R4
packages/geometry/src/scene3d/floor.ts    floorTiles(..., heightAt?) — optional, additive           AC-5.6

client/src/store/tileFlowStore.ts         setShower(patch|null), moveDrain(at), makeShowerFloor() — one undo step each
client/src/store/showerPrefs.ts           joints overlay on/off + exposure (per browser, like siteStore)
client/src/hooks/useShower.ts             memoised slope / suitability / split layout / joints for the screen
client/src/utils/shower.ts                plain words (pure, tested)
client/src/components/Controls/ShowerFloorPanel.tsx
client/src/components/Canvas/ShowerLayer.tsx, MovementJointLayer.tsx
client/src/hooks/useCutList.ts            uses the split layout when there is a shower
CheckStep / SetOutSheet / StartChoices / GuidedPanels / SidebarPanels / Floor3D — one-line hooks
server: RoomSchema.shower (Zod), Prisma Room.shower Json?  → needs db:push
```

## Decisions

**D1 — The shower lives on `Room`.** `Room.shower?: ShowerFloor`, in room coordinates (mm, y down,
the same space as `room.anchor`). Being on the room gives undo history, the worker request and the
set-out cards for free. The layout engine ignores it: `computeLayout` and `LayoutResult` are
unchanged, so the optimiser, 023's check and the stats card read the same layout as before (the
grate is not a cut-out of the layout, see D4). Walls are named by **edge index** of the room's
outline: `rectShape` (top 0, right 1, bottom 2, left 3) for a rectangle, `shape.boundary` for an
outline. Single room only (plan rooms are out of scope).

**D2 — Level perimeter, planes through the drain.** A mortar-bed pre-slope is screeded from a level
line round the walls down to the drain. That is the "envelope". For a centre drain D and an outline
with vertices V₀…Vₙ₋₁, facet i is the triangle (D, Vᵢ, Vᵢ₊₁). Its plane passes through wall i at
height H and through D at 0:

```
dᵢ(P) = perpendicular distance from P to the line of wall i
zᵢ(P) = H · (1 − dᵢ(P) / dᵢ(D))          on facet i
H     = s · maxᵢ dᵢ(D)                    s = the set slope (¼ in/ft = 1/48)
slopeᵢ = H / dᵢ(D)                         ≥ s, equal to s on the farthest wall
```

Adjacent facets i and i+1 both have z = H at their shared corner Vᵢ₊₁ and z = 0 at D, and both are
linear, so they agree along the segment D–Vᵢ₊₁. The **envelope lines are straight from the drain to
every corner**. This is why installers snap chalk lines from the drain to the corners.

The construction needs D to see every wall from inside: D on the inner side of every wall line (D in
the outline's kernel, i.e. star-shaped from D). Otherwise a facet would have negative or infinite
slope. That is flagged `not-star`, and the advice is a linear drain. For a rectangle it holds for
any D inside.

60 × 36 in, D at the centre, s = 1/48: d = 18, 30, 18, 30 in → H = 30/48 = 0.625 in (⅝ in). The
long walls (top and bottom, d = 18 in) slope 0.625/18 = 0.0347 = 0.417 in/ft; the short walls ¼ in/ft.

**Linear drain** on wall w at offset o from it: the drain line is wall w's line moved o inward.
z(P) = s · |n·(P − L₀)|, one plane when every corner is on one side (against a wall), two meeting at
the line when the drain is across the floor. H = s · max over corners. No envelope lines, so any
tile size works (D5).

**Rises and flags** (numbers in `rules.ts`):

| Flag | Rule |
|---|---|
| `steep` | a facet steeper than `MAX_SLOPE` (½ in/ft). The drain is too close to that wall. |
| `rise` | H above the editable limit (default 1½ in). The bed gets thick; consider a linear drain. |
| `curb-low` | curb top above the drain = curb height + rise at the curb, < 2 in. |
| `curbless` | info: recess the subfloor by the rise at the entry. |
| `outside` | the drain is not inside the floor. |
| `not-star` | the centre drain cannot see every wall. Use a linear drain. |
| `holes` | cut-outs in a shower floor are ignored by the slope. |

**Mortar volume** = ∫z dA + A·bedMin. z is linear on each facet triangle, so ∫ = area · (z₁+z₂+z₃)/3 =
area · 2H/3 per facet, which is exact. For a linear drain the outline is split by the drain line
(polygon-clipping) into one or two regions on which z is linear. They are triangulated (the walls'
ear clipper), and each triangle is area × the mean of its corner heights. Bags assume 0.5 ft³ per
60 lb bag of sand-topping / deck mix. That is a typical yield, labelled as an estimate in the UI.

**D3 — Suitability from the fold step.** A rigid flat tile spanning an envelope line rests on two
planes whose gradients differ by Δg. Across the line the surface is a "V" of slope |Δg|/2 either
side of the best-fit plane. Over the tile's extent e measured across the line, the corners stand
proud of the centre by `step = |Δg| · e / 4`. For the centred square drain, |Δg| = s√2 and a square
tile of side a placed on the diagonal has e = a√2, so step = s·a/2.

| tile | step at ¼ in/ft | result |
|---|---|---|
| 2 × 2 in | 0.021 in | mosaic: follows the slope |
| 3 × 3 in | 0.031 in | = 1/32, mosaic |
| 4 × 4 in | 0.042 in | cut on the lines |
| 12 × 24 in | 0.25 in | large format: warn, recommend linear drain or ≤ 2 × 2 mosaic |

The limit is 1/32 in, the ANSI A108.02 allowable lippage for joints under ¼ in. This reproduces the
trade rule of thumb ("mosaics up to 2–3 in take a four-way slope uncut") from geometry rather than a
lookup. The engine uses the worst adjacent pair of facets. The extent is the tile's (rotated) box
projected on the normal of that envelope line.

**D3b — The size that follows.** The step is linear in the tile's size, so one unit square gives
`maxFollowing = limit ÷ step(1)`, taken over the worst line and the 0° and 45° orientations. The
advice names the largest common mosaic under it (3, 2, 1½, 1 in; 75, 50, 25 mm). Below 1 in it
names only the linear drain. No fixed "use 2 × 2" rule: a 2 × 2 follows ¼ in/ft on 60 × 36 but not
½ in/ft.

**D4 — Split, do not re-lay (AC-3.2).** `computeLayout` stays untouched. Splitting inside the
layout would make the tiny triangles by the drain the optimiser's "smallest cut", turn 023's thin-cut
headline red, and break 012's "cut list tiles = stats Cut" invariant. Instead
`splitShowerLayout(layout, slope, suit)` walks the tiles:

1. If cuts are needed, each piece whose box meets an envelope line is clipped by every facet
   triangle (convex, so Sutherland–Hodgman `clipPolygon`, with the triangle oriented as the rect).
   Parts above 1 mm² replace the piece.
2. Each piece overlapping the drain footprint (grate square, or the channel rectangle) has it
   subtracted (polygon-clipping `difference`).

Changed tiles are marked not full, and their ids are returned as `foldTiles` / `drainTiles`. The
counts (`fullTileCount`, `cutTileCount`, waste) are copied from the input. The order is computed
from them, so a tile split in two is still one tile bought. 012's `cutPieces`/`groupCuts` run on the
split layout unchanged, so envelope pieces come out as "Angled" with a box size and share 012's
letters. Mosaics skip step 1, and with tens of thousands of pieces only the few under the grate are
touched.

**D5 — The grate set-out is 011's anchor.** "Centred on a tile" / "on a joint" = a point anchor at
the drain + `center-tile` / `center-grout`. `moveDrain` updates `shower.drain.at` and, when the
set-out is not free, the anchor, in one `set` with one history entry. With a linear drain the
set-out choices are hidden.

**D6 — Movement joints.** Rules table (`EJ171`). Field lines are computed in the pattern frame
(`patternFrameFor`, angle aware). Along each axis the room's extent L gets n = ⌈L / max⌉ bays; the
targets sit at k·L/n. Grout-line candidates come from the layout's tiles: every tile edge, offset by
half the grout, in frame coordinates. A candidate is **straight-through** when no tile's box
straddles it. The target moves to the nearest straight-through candidate within half a bay;
otherwise it stays and is `throughTiles`. Each line is clipped to the outline (edge crossings sorted
along the line, inside intervals kept). Perimeter = the outline and its holes. Total length = field
segments + perimeter, for the sealant line.

**D7 — Overlay state is per browser.** On/off and exposure live in a small store saved to
localStorage (as 018's `siteStore`). A view choice is not project content and needs no schema. A
shower floor shows the exposure as "wet" unless the user picks another.

**D8 — Persistence.** `projectPayload().room.shower` (null clears it). Server: `RoomSchema.shower`
is a strict Zod object, `.nullish()`. Prisma `Room.shower Json?` is new, so **needs db:push**.
The route maps null to `Prisma.DbNull`. A project without the field loads as before. The local
device copy goes through the same payload.

**D9 — 3D.** `floorTiles(layout, origin, opts, heightAt?)`. When given, each vertex is raised by
heightAt(x, y), and side walls follow. The client passes the split layout, so each envelope piece
is planar on its facet (exact). Unsplit mosaic tiles get per-vertex heights (an approximation within
the 1/32 in limit by D3). Absent, the floor is flat exactly as before.

**D5b — The grate set-out in force.** The stored `setOut` is what the user picked. The one in force,
`effectiveSetOut`, is tile or joint only while the anchor is on the drain with that alignment. A
step-4 card or step-5 fix that moves the layout off the drain makes it free without touching the
shared setters.

**Known limitations.** Walls are edge indices: inserting or deleting an outline corner can move a
linear drain or curb to another wall. A missing wall is flagged; a renumbered one is not.
`convertToPlan` drops the shower (plan rooms are out of scope). The rise limit (1½ in) is a product
default, not a code value.

## Rules and sources (`shower/rules.ts`)

| Rule | Value | Source | Status |
|---|---|---|---|
| Minimum shower floor slope | ¼ in/ft (2 %) | IRC P2709 / IPC 417 "not less than ¼ unit vertical in 12 units horizontal (2-percent slope)". Quoted at [thebuildingcodeforum.com](https://www.thebuildingcodeforum.com/forum/goto/post?id=160003) and [jaspector IRC 2024](https://www.jaspector.com/codes/irc-2024/ch27-plumbing-fixtures/shower-minimum-size-irc-2024/) | confirmed via secondary sources |
| Maximum slope | ½ in/ft (4 %) | same | confirmed via secondary sources |
| Drain at least 2 in below the curb top | 2 in | UPC (water depth over drain); [Albany CA curbless guideline](https://albanyca.gov/files/assets/city/v/1/community-development/building/documents/curbless-shower-guidelines.pdf), [Fine Homebuilding forum](https://finehomebuilding.com/forum/curbless-showers) | secondary; local code governs |
| Rise limit | 1½ in, editable | TileFlow default (a practical bed thickness), not a code figure | product default |
| Allowable lippage | 1/32 in for joints under ¼ in | ANSI A108.02 §4.3.8 (as commonly quoted) | from the standard, not fetched |
| Large format tile | any side ≥ 15 in | ANSI A108.02 definition of LFT | from the standard, not fetched |
| Minimum mortar bed | ¾ in | ANSI A108.1A / TCNA B415 (as commonly quoted) | not fetched; default editable in code |
| Interior field joints | 20–25 ft each way (engine uses 25 ft max) | TCNA EJ171, summarised by [Mapei "Get Moving"](https://www.mapei.com/pr/en-us/realta-mapei/article-detail/get-moving) and [Floor Trends](https://floortrendsmag.com/articles/112596-tile-expansion-joints-101) | secondary; Floor Trends says 24 ft |
| Interior in direct sun or wet | 8–12 ft each way (engine uses 12 ft max) | same | secondary |
| Exterior | 8–12 ft each way (12 ft max) | same | secondary |
| Perimeter joints | at every wall and change of plane | EJ171 | secondary |
| Deck mud yield | ≈ 0.5 ft³ per 60 lb bag | typical maker data | estimate, labelled |

The UI says "check your local code" next to code-derived flags. The EJ171 note says the design
professional specifies joints (TileLetter). TileFlow shows where they would go at the maximum
spacing.

## Words (client/src/utils/shower.ts)

All pure, all from engine figures: `riseText`, `slopeText` (in/ft or %), `flagText(flag)`,
`suitabilityText`, `jointsNote`, `showerCheckRows` (023 tones). Tested.
