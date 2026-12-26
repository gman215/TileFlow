# 042 — Tiled stairs: design

## 1. What the numbers mean
All sizes are **finished**, tile to tile, because that is what a tape measures on the finished job and the only way
every riser can be equal.

| Field | Meaning |
|---|---|
| riser height | top of one step's tile to the top of the next |
| total rise | all risers added up; typing it sets the riser height |
| run | nose to nose, level |
| overhang | how far a nose stands out past the finished riser under it |
| tread tile thickness | what is on top of the riser tile (tile, or the board of a wooden tread) |
| tread depth | run + overhang: nose to the riser behind |
| riser tile height | riser height − tread tile thickness: the riser tile stops under the tread tile |
| step fronts | the number of risers |

- **Risers and treads.** If the top step is the upper floor, treads = risers − 1 and the top riser meets that floor,
  whose tile is counted with its room. If it is tiled with the flight, treads = risers. Either way there is one
  front to finish per riser: the upper floor's edge is the last.
- **Bottom riser.** On a bare stair the first riser is often different, because the floor below gets its own build-up.
  The app cannot know it, so there is one optional field: "bottom riser, if different", finished to finished.
- **Thickness is stored**, from `defaultThickness` when the flight is made. Taken live from the tile it would change the
  riser area with every tile tried, and `geometrySig` would call each other proposal option out of date. The panel
  offers the new tile's usual thickness when it differs.
- **Riser below, tread on top** is the trim makers' order: Schluter sets the riser tile flush with the stair's tread
  surface, then the profile, then the tread tile flush with the profile's top (S1, S2). Mortar under the tread is in the
  same measure if the user adds it to the thickness; the default is the tile alone.
- Sizes are face to face, as everywhere in the app: the perimeter joint is not taken off a cut.

## 2. Where it is kept
`stairs: StairFlight[]`, a store field of its own, saved as `mix.stairs`. The server writes `mix` whether or not there is
a plan, so it is there for a room, a plan and walls alone. With a plan `mix` was always null; it stays null without
stairs. It is not the store's `mix`: that feeds the room's layout. No column. Not a `WallRun` or a `Room`: an older
app would tile those as something else; this one it refuses or does not know (section 9). Overage goes in the existing
`ordering.runs` record, under the flight's id.
Caps: 5 flights, 30 risers, width 300–6000 mm, riser 50–400, run 100–1000, overhang 0–100, thickness 0–60. Tiles are
counted against the import check's `MAX_TILES`.

## 3. Laying it
One tread, one riser and (if different) the bottom riser are laid and multiplied: every other step is the same. That is
small enough to do on the spot, once per flight object, with no worker and no second copy in the store.
- **Across**: from the middle of the width. Tile-centred or joint-centred, by the narrowest *side* cut (the depth cut is
  the same either way); if equal, by fewer tiles, then tile-centred. The user can choose, and slide it.
- **Joint line**: risers take the treads' line when tile width, joint and pattern are the same; otherwise they choose
  their own, and the panel says the joints do not line up.
- **Tread**: tile's own edge at the nose, cut at the back. **Riser**: own edge at the top, cut at the foot.
- **Offcuts**: where a face is one course deep, up to two pieces come from the length of a tile, since only its two
  edges can go at a nose or a riser's top (041's rule), and narrower pieces go side by side. Never between treads and
  risers. A face several courses deep, and any pattern without straight strips, counts a tile per cut, as floors do.
  Saw kerf 3 mm. Ours.
- **Thin** is 023's third of a tile side. Side cuts, tread backs and riser feet are named apart.

## 4. Surfaces
`<id>:tread` (kind floor) and `<id>:riser` (kind wall), always two. In one tile they are bought together: the riser's
order is what the two come to less the treads' own, so the product is rounded once (041's way). `:tread` and `:riser` are
in `REGION_SUFFIX`. `trimMm` is on the risers, or on the treads when no riser is tiled.
A separate riser tile takes its own pattern's overage; one tile takes the flight's.

## 5. Trim
Fronts = risers × width, whatever the top is. Each open side adds every tread's depth and every riser tile's height.
With "tile edge" (bullnose or mitred tile) the length is shown but no trim is counted.
**A front is one piece.** From an 8 ft length come two 36 in pieces and a 2 ft offcut, so 13 fronts need 7 lengths,
where 39 ft + 10 % would say 6. For lengths, each front takes `stock ÷ whole pieces per stock`; the larger of that and
length + 10 % is bought. A front longer than the stock is joined and counts its length.
Schluter lists its stair profiles at 8 ft 2½ in / 2.5 m (S3), the lengths 040 has.

## 6. Setting materials
A flight is one place to tick. Tests: `packages/geometry/src/__tests__/stairs.test.ts` and `client/tests/stairs042-count.test.ts`.

| | Treads | Risers | Both / edges |
|---|---|---|---|
| backer board | floor board, by area, with mortar under it | wall board, by area | 10 % waste (040) |
| screws, board tape | 040's floor rate | 040's wall rate | |
| membrane | only if the flight is ticked | same | the corners below, once |
| primer | by area | by area | |
| spacers | by pieces set, not tiles bought | same | none for sheets |
| clips | if the tread tile is large | if the riser tile is large | |
| sealant | — | — | foot of each riser, and the sides against a wall |
| trim | — | — | section 5 |
| thinset, grout | by area and tile | by area and tile | one product rounded once (029) |

- **Foot of a riser**: where riser tile meets the tread (or the floor) below: risers × width. Treads only: the back of
  each tread that has a riser behind it, (risers − 1) × width. A riser's top is under the tread tile, not a corner.
- **Bottom riser and the floor below**: the flight's. If that floor is in the job and its outline runs along the stair,
  its own edge there is counted too: the app does not know they touch. It errs long; the panel says so.
- **Sides against a wall**: each tread's depth and each riser tile's height. Tiled walls beside a stair are not linked to
  it: a wall run standing on the steps has its own bottom edge counted. Said in the panel.
- Sealant starts ticked for a flight; the membrane does not.

## 7. The third view
`view: 'stairs'` with `activeStairId`. Everything that asked "walls or floor?" is given its third answer, so no
control edits the floor behind an open flight (test: every tile setter leaves room, tile and plan as they were).
The assistant is given the floor and is not offered while stairs are open.

## 8. Unusual steps (ours, not a code)
Bottom riser more than 6 mm (¼ in) from the others; riser over 200 mm or under 100; run under 230 mm; overhang over
40 mm. Words: "Steeper than most stairs…", never "allowed" or "complies"; the user is told to check local rules.

## 9. Older app
Run on be79d56's own code with two projects saved by this version (stairs alone; two rooms, a shower and stairs; a room with a tiled border and stairs):

- **Importing the file, and the server:** refused whole (`mix: Unrecognized key(s) in object: 'stairs'`). Nothing is changed.
- **Opened from the device by a tab still on the old version:** opens without the stairs, and nothing is tiled as something else.
  Its next save has no stairs: they are lost. A border saved in the same place stays.
- **Stairs alone, opened that way:** the old version always counts a floor when there are no wall runs, so it shows the
  floor every new project has (8 × 10 ft, 88 tiles to order). No saved field stops it: `floorLeftOut` there reads the
  choice only when there is a run.

## 10. Limits
Straight flights; every step alike but the bottom riser; the tiled side of a closed stringer, skirting that follows the
slope, and tread sides that overhang are not planned. Tread and riser tile only: no border or strip on a tread.

## Sources
- S1 Schluter TREP-SE/-S/-B, installation (riser tile flush with the tread surface; tile flush with the profile; a joint
  of 1/16–1/8 in): https://www.schluter.com/schluter-us/en_US/Profiles/For-Stairs/Slip-resistant-Treads/Schluter%C2%AE-TREP-SE-S-B/p/TREP_SE-S-B
- S2 Schluter TREP-S/-B data sheet (riser tile first): https://www.specifiedby.com/schlueter-systems/schluter-trep-s-b/schluter-systems_Schluter-TREP-S-B_Specifications_Data-Sheet.pdf
- S3 Schluter stair-nosing data sheet (8 ft 2½ in, 2.50 m): https://assets.schluter.com/asset/570120892212/document_ri8veom7l915n2t2a86c824i77/stair-nosing-profiles-data-sheet-1.pdf
  S1–S3 were read through search extracts, not in full.
- Waste, offcut, thin-cut and unusual-step figures are ours.
