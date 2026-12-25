# 041 — Tile baseboards: design

## Sources

- Factory edge up, cut edge down against the floor; joints lined up with the floor's; a 6 mm gap at the floor, sealed
  and not grouted; strips of 80–100 mm: <https://bromleytilers.co.uk/tile-skirting/>.
- The same source counts six or seven strips from a 600 mm tile, so using the middle strips is common too: hence the switch.
- Outside corners mitred at 45° or covered with a corner piece, inside corners sealed:
  <https://dgfloors.com/tile-baseboard-trim/>.

## Data

`Baseboard<W>` is what is saved; `W` is an edge index in the single room and a `WallRef` in a plan room. The single
room's is saved inside `Project.mix` (a JSON column, as 017's angle and seed are), a plan room's in the room.
`RoomBase` is that resolved to lines: per edge, its ends left to right as you face the wall, and the gaps on it.
`deriveFloors` makes it for a plan (it has the openings), `roomBase` for the single room.

`LayoutResult.base` holds the result, apart from `regions`: those are taken out of the field's area and drawn flat.
`withMix`, the last step of every layout, attaches it, so the worker is unchanged.

## Counting

`productLines` gains a `base` line. Cut from the floor tile it carries the *remainder*:
`order(field + base) − order(field)` at the floor's overage, and its boxes the same way. The field's figures are
untouched and the sum rounds once. A checkerboard's come from the light tile. Its own tile: 10 %, a product of its own.
The surface is `<room>:base`, `kind: 'floor'`: no new key or enum value. `geometrySig` skips it.

## Decisions the owner may change

Height 4 in / 100 mm; own tile 12 × 3 in / 300 × 75 mm; mitred outside corners; factory edge up; joint = the floor's;
thickness by tile size, as materials do; gaps at a plan's doors are the rough opening, casing not added.
