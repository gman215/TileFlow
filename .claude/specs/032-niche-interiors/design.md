# 032 — Niche interiors: design

## Sources

| Practice | Source |
|---|---|
| "It's important that the tiles on the back and side walls of the niche line up with the walls of the main shower"; the niche's tile factory edge out, or a finish strip round the opening; a niche laid out from its centre leaves no small pieces at the edges | JLC, *Tiling a Shower Niche* — https://www.jlconline.com/how-to/interiors/tiling-a-shower-niche_o/ |
| "All horizontal ledges/rims (e.g., thresholds, seats, niches, shelves, and windowsills) on tubs and showers shall be sloped such that any fluid on their surfaces flows toward the drain" (ANSI A108.01 3.8.2) | CTEF — https://www.ceramictilefoundation.org/blog/everything-must-slope-to-the-drain |

No amount of slope is given in the app: that article has none for niches, and other pages disagree.

Our choices, shown as such: 3 1/2 in (90 mm) for a new niche's depth, a 2×4 stud's; 3/4 in (20 mm) shelves;
3 mm saw kerf (015's). Sizes are the opening's; tile thickness is not taken off.

## Data

`WallFeature.interior?: { tiled, depth, tile?: TileConfig, shelves?: number[], shelfThickness? }`.
Absent = not tiled inside, which is every niche saved before this. `tiled` is a flag, not the
object's presence, so turning it off keeps the rest. `shelves` are the undersides, up from the
niche's bottom. `tile` has its own joint (a mosaic's is fixed by its sheet), unlike 017's rug.

## Engine — `packages/geometry/src/walls/niche.ts`

`layoutNiche` runs once per niche after the wall's final set-out and gives `RunLayout.interiors`
(absent when there are none). **`total` stays the wall's**: the 025 check, the offset search and the
waste figure are about how the walls are set out, and an old run's layout is the same object as before.

The niche is unfolded as a cross round the back, in the panel's own coordinates:

- **Back, run's tile: the wall's lattice, uninterrupted.** Seen face on, the joints run straight
  through the opening (source above), and 014's "Line up with the joints" then fixes the back as well.
- **Back, own tile:** centre-tile or centre-joint on the whole back, whichever leaves the larger smallest cut.
- **Sides, top, sill, shelves:** for tile laid in rows (or any pattern of plain rectangles) straight
  strips, on the back's joints along the edge and a tile edge at the front, any cut at the back. Folding the
  wall's pattern round instead would leave slivers in a 3 1/2 in return wherever the lattice happened to fall.
  When the tile's side does not reach the back but its other side does, it is turned: one piece deep.
  Herringbone, basketweave and diagonals have no joint to follow, so their strips are centred.
- Hexagon, chevron, windmill, Versailles: the pattern itself, folded round from the back.

**Counting.** A cut costs a tile everywhere else in the app. A niche's strips are the exception: 89 mm
strips from a 300 × 600 tile come several to a tile, and one tile each would add about ten tiles to
a shower. Straight strips are packed on whole tiles in rows (two saw passes, a kerf each), turned neither way,
colour by colour; the figure is a packing that works, so it is never short. The back's cuts and
patterned strips count one tile each.

**Shelf area.** W·H + 2·D·H + 2·W·D + n·(2·D·(W − t)) for n shelves t thick: each takes a band t high
off the back (W·t, given back by its front edge) and off both sides (2·D·t), and adds its top and underside (2·W·D).

`runProducts(run, layout)` — the run's tile with the insides laid in it, then each other tile once.

## Client

- `utils/runOrder.ts` `runLines`: `runProducts` + 015's buffer (the run's for its tile, the pattern's
  default for another), used by every surface in AC-3.1.
- A captured run gains `nicheMm2` (area inside, already in `areaMm2`) and other tiles are surfaces
  `<run>:niche…`, folded into the run by `REGION_SUFFIX` as 017's borders are. Areas are rounded niche by
  niche, so moving one between products moves no mm². The field is absent for a run without an inside.
- **027.** The niche rate is labour for the whole niche. Where a niche line is on the run (or the whole
  job), its inside is left out of labour by the area; with no niche line it stays in, or nobody would
  charge for it. Materials always take the full area. `runEdges` (trim, niches) is not touched: the niche's
  own edges are shown beside the trim, not added to it, since they may be in the niche rate.
- 3D: `runMeshData` puts run-tile pieces in the wall's buckets and other tiles in `RunMesh.niches`,
  each with its own palette. Picks carry `interior` so ids never meet the wall's.
