# 039 — Benches and tiled curbs: design

1. **The bench is on its panel** (`WallPanel.bench?`), so it follows the wall's width; no `width` is the full wall. The
   panel schema strips what it does not know: the live version opens the project without the bench.
2. **It is cut out of the walls in `runSurfaces`**, before the features: its rectangle from its own panel, and depth ×
   height from the neighbour it meets at an inside corner. Field, band and check then need no rule of their own.
3. **The wall's lattice carries on over it.** The front is the lattice in place; the ends are it folded round. The top is
   the course that would come next above the front, moved so its lower joint is the front edge: a full tile where it
   shows, the cut at the wall. If one tile stood on end reaches the wall in fewer tiles, that is used. A tile of its own is
   centred, with a full course at the front's top edge.
4. **Every cut costs a tile**, as on walls. The curb's strips share tiles as a niche's do (032): same code.
5. **Products.** In the run's tile a bench is part of the walls' product, as a niche is; in another it is a product of its
   own after the band (or more of a niche's or the band's, if that is its tile). The curb is always its own:
   `LayoutResult.curb`, attached by `withMix`, with the shape of a region but *not* in `regions`: everything that draws
   regions draws them on the floor, and the curb is not on it. `laidWith` in `utils/order.ts` is the one list of both,
   for counting. `floorArea` leaves the curb out and nothing comes off the field for it.
6. **The curb's tile is stored beside `shower`** (`Room.curbTile`, `PlanRoom.curbTile`): `shower` and `curb` are strict
   schemas in the live version, which would refuse the whole file. Its height is the one the drain rules use, both sides.
7. **The curb stands outside the pan**, on its wall line, as 031 has the floor stop at the wall. Nothing comes off.
8. **Footprint.** `DerivedRoom.benches`, worked out from plan and runs in one function and kept by one subscription;
   `toLayoutRoom` adds them after the room's own cut-outs, so hole anchors and edge numbers do not move.
9. **Letters** s and c: b, f, n and r are taken. **Ids** `<run>:bench`, `<room>:curb` fold in `geometrySig`.

## Sources and choices

- Slope of seats and thresholds: ANSI A108.01 3.8.2, and curbs "normally … about 5" wide … sloped 1/8" from outside to
  inside", both in the Ceramic Tile Education Foundation's
  [Everything must slope to the drain](https://www.ceramictilefoundation.org/blog/everything-must-slope-to-the-drain).
- Bench slope of 1/4 in per ft away from the wall, on a frame 14 1/2 in deep: [JLC, Quick tiled shower bench](https://www.jlconline.com/products-tools/kitchen/quick-tiled-shower-bench_o/).
- New curb 5 in / 125 mm wide (above). New bench 18 in / 450 mm high: inside the 17–19 in Tile Redi gives for its benches.
  Depth 15 in / 380 mm, near JLC's frame. A slab of 3/4 in / 20 mm: **our choice, no source found**.

## Known limits

- A curb's inside face is laid and counted for its whole length, also where a bench stands against it. A new curb is not put on a bench's wall, and the panel says how much is behind one (`curbBehindBenches`).
- The pan's slope is worked out from the room's outline, bench or not.
- The plan floor's 3D shows a linked bench as a plain block 450 mm high; the wall run's 3D has its real size and tile.
