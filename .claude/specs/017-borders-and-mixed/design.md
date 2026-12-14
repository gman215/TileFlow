# 017 — Borders & Mixed Materials · Design

## Engine — patterns (`patterns/index.ts`)

`PatternType` gains `'chevron' | 'windmill' | 'versailles' | 'random-plank'`. `TileConfig` gains
optional `angle` (chevron, degrees, default 45) and `seed` (random plank, default 1). Every
generator keeps 013's rule: the lattice-origin tile's box is [O, O + (w, h)], so Centre a tile is
(−w/2, −h/2) and Centre a joint (g/2, g/2) — with the two exceptions noted.

| pattern | generator | period |
|---|---|---|
| chevron | ℓ = long side, h = short, θ: column width c = ℓ cos θ, end e = h / cos θ, rise c tan θ, pitch p = (h + g)/cos θ. Left column: parallelograms with vertical ends rising to the right; right column mirrored, c + g further; pairs every 2(c + g). Portrait tiles turn the whole pattern a quarter (x ↔ y). | (2(c + g), p) |
| windmill | L = long, S = short, L′ = L + g, S′ = S + g: rects at (0,0) L×S, (L′,0) S×L, (S′,L′) L×S, (0,S′) S×L, square (S′,S′) side L − S − g; blocks every L′ + S′. Portrait: transposed. | (L′ + S′)² |
| versailles | U = m + g; bands on lattice (6U, 0), (U, 3U): S (0,0), S (1,0), 2×1 (2,0), 2×3 (4,0), 2×2 (0,1), 2×2 (2,1) in units; a k × l piece is kU − g by lU − g. Found by exhaustive search: of the one-set repeats, this one has no unbroken vertical joint. | (6U, 3U) |
| random-plank | rows like an offset bond; row j's shift s_j = s_{j−1} + d_j (mod W′), d_j drawn from a seeded integer PRNG keyed by (seed, j), walking out from row 0 both ways; joint distance in [min(152.4, W′/3), W′/3 if w > 457.2 else W′ − that]; s_0 = 0. Portrait: transposed. | (W′, H′) |

- **Exceptions to the alignment rule.** Chevron: Centre a tile = (−c/2, −(c tan θ + e)/2) (its box);
  Centre a joint = (−c − g/2, 0), the V's point. Both swap for portrait.
- **Parts.** `TilePolygon.part` / `PlacedTile.part` index `patternParts(config)` — chevron Left /
  Right (one size), windmill Rectangle / Square, Versailles four sizes. `LayoutResult.partCounts`
  ({ full, cut } per part). Checkerboard keeps `variant` (colour) — parts never change the colour.
- **Waste** for windmill and Versailles is against Σ original area (pieces differ in size);
  `tileFaceArea` stays w·h (chevron's parallelogram is ℓ·h too). Other patterns unchanged.

## Cuts

- `tileAxes`: a 4-vertex original with a non-right corner is a parallelogram — axes along its long
  edge and across it; full extents are its own; face area is its polygon area.
- `CutPiece.part`, `CutGroup.part` (grouping key) and `CutPiece.full` (the uncut tile's extents,
  which `measureCut` prefers over the config — Versailles sizes differ).
- Chevron: set-out from the point (like herringbone); offcut reuse refuses chevron, windmill and
  Versailles (more than one size or handed); full-tiles-from-an-edge: random plank along the rows.

## Engine — border and rug (`mix/`)

`Room.mix?: RoomMix` — `border?: { width, height, rows, inset, corners }`,
`inlay?: { x, y, width, height, tile, alignment, frame? }`. Coordinates are the room's.

- `mix/geometry.ts` (no clipping import): `insetPolygon` (mitred offset of a simple outline,
  null when it crosses itself), the band ring, and `fieldExclusion(room)`: border ring grown by one
  grout joint either side, rug (+ frame) grown by one joint. `prepareClipShape(room)` with a mix
  clips to room − exclusion (polygon-clipping difference, a MultiPolygon: the field may be two parts,
  outside and inside the border). The box stays the room's, so the lattice, the frame, the
  optimizer, set-out cards and the check are unchanged; they simply see the field.
- `ClipShape.parts` (several outlines): the no-edge fast path tests the centroid against each.
- `mix/index.ts`: `layoutMix(room, fieldTile)` → `RegionLayout[]` (`{ id: 'border'|'inlay'|'frame',
  name, tileConfig, result, outline }`) and `floorArea`. A band is cut per wall into pieces (mitre:
  the quad between the two offset lines; butt: rectangles in the wall's frame, the longer wall
  through), tiles laid from each piece's middle, clipped to piece ∩ room. The rug is laid by
  `computeLayout` on a room the rug's size (own pattern, field grout, its set-out), moved into place
  and clipped to rug ∩ room − border. Regions are placed, never searched.
- The worker attaches `regions` and `floorArea` to the single-room result (`withMix`).

## Client

- Store: `mix: RoomMix | null` beside the room (single room only), `setMix`; `layoutRoom(state)`
  attaches it to the room for the worker, the set-out cards and the check.
- `utils/order.ts`: `productLines(layout, tile, pct)` → `{ id, region, name, tile, key, placed,
  pct, order }[]`; `lineNames(tile)` replaces `COLOUR_NAMES[i]` (Light/Dark, Left/Right, sizes).
  Region default overage: border/frame 10 % butt, 15 % mitred; rug by its pattern.
- Canvas: region tiles drawn after the field in their own tone (Cuts) or look (Finish); 3D: one
  `FloorRoomScene` per region (`room:border` …) with its own palette.
- Cut list: a section per product, labels prefixed per region (b1, r1, f1).
- Proposal: one `OptionSurface` per product (`room:border` …); the field's area is the floor area
  less the regions', so areas add to the room; `orders` up to 4 (Versailles).
- Save: `Project.mix` (Json, **needs db:push**) holds `{ angle?, seed?, border?, inlay? }`; plan and
  wall-run tile configs carry `angle`/`seed` in their JSON (schemas accept them).
