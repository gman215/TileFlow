# 040 — Setting materials: design

## Sources (read 2026-12-25)

| Figure used | Source |
|---|---|
| Liquid membrane: 40 ft² per gallon and 140 ft² per 3.5 gal, both coats (pan-liner rate; the general rate is 55). Pails of 1 and 3.5 gal (3.78, 13.2 L) | Custom RedGard, SS178 8/26 — https://www.custombuildingproducts.com/wp-content/uploads/RedGard_Family_SellSheet_SS178.pdf |
| Corners and floor-to-wall precoated 6 in either side; 80 ft² per gallon a coat | RedGard TDS-104 (2018 copy) — https://cdn.shopify.com/s/files/1/0049/0995/7154/files/TDS-104.pdf |
| Sheet membrane: rolls 3 ft 3 in wide, 108 and 323 ft² (10, 30 m²) | Laticrete Hydro Ban Sheet Membrane — https://cdnmdm.laticrete.com/Datasheet/NA/57/Datasheet_NA_en_57.pdf |
| 2 in overlap; tape along every change of plane, lapped 2 in; set in thinset with a 1/4 × 3/16 V-notch | Its instructions, DS-043.5 — https://cdnmdm.laticrete.com/ProductAssets/Objects%20Assets/DS-043.5-0114_HB%20sheet%20membrane%20instruction%20sheet_Digital.pdf |
| Tape in 16 ft 5 in (5 m) rolls | RedGard Seam Tape, SS178 above (a 5 × 16 ft 5 in Hydro Ban tape was seen only in a search result) |
| Board: 3 × 5 and 4 × 8 ft; fasteners at most 8 in apart, both ways on a floor, on studs at most 16 in apart on a wall, 3/8 in from the edge; mortar under a floor board with a 1/4 in square notch; 2 in × 50 ft alkali-resistant tape on the joints | USG Durock system guide SA920 — https://www.usg.com/content/dam/USG_Marketing_Communications/united_states/product_promotional_materials/finished_assets/durock-cement-board-system-guide-en-SA321624.pdf; HardieBacker says the same for floors — https://www.jameshardie.com/blog/for-siding-pros/how-to-install-hardiebacker-cement-board-on-floors/ |
| Primer: 150 ft² per gallon and 525 per 3.5 gal, the low end; for non-absorbent or hard-to-bond surfaces | Mapei ECO Prim Grip — https://www.buildsite.com/pdf/mapei/ECO-Prim-Grip-Installation-Instructions-2037237.pdf |
| Clips: 2 near the ends of an edge; bag of 96 does 38.4 ft² of 12 × 24, 24 of 6 × 24; 41 of 16 × 16, 56 of 18 × 18, 68 of 24 × 24 | QEP LASH — https://images.thdstatic.com/catalog/pdfImages/c0/c07bd86d-b5aa-4fb5-9bb5-f60b311eac99.pdf and https://images.homedepot-static.com/catalog/pdfImages/59/59f1a99c-3220-49f0-a970-8295715b309e.pdf |
| 24 × 48: 3 and 5 an edge | Tuscan chart, a dealer's copy — https://www.flooringsupplyshop.com/blog/cool-tools/tuscan-leveling-system-coverage-chart |
| Sealant: 24 ft of 1/4 × 1/4 in joint per 10.1 oz (300 mL) cartridge; for corners and changes of plane | Custom Commercial 100% Silicone, TDS-100 — https://www.custombuildingproducts.com/product-pdf?id=2028 |
| Movement joints at every inside corner (EJ171, quoted) | https://www.stoneworld.com/articles/95151-when-to-use-grout-or-sealant-at-inside-corners-on-tile-installations |
| Trim: 8 ft 2½ in (2.5 m) lengths; counted as 8 ft / 2.5 m | Schluter profile brochure — https://pdf.lowes.com/productdocuments/7f321170-4d41-47d1-9cbb-3ac65e593a15/12058894.pdf |

**The two QEP sheets disagree** on 18 × 18 (72 and 56 ft² a bag) and 24 × 24 (32 and 68). The rule below
matches the second sheet, the first's other two sizes, and Tuscan.

**Ours, not a maker's:** 10 % for cuts and breakage on board, sheet membrane, tape, spacers, clips, sealant
and trim (none on liquids: the rate is already the low one); how many spacers — nobody publishes a per-tile
figure, so it is one at each joint crossing of the pattern; bags of 100 spacers and clips and boxes of 200
screws, which the user sets; screws and tape per sheet, worked out from the spacing above.

## Rules — `packages/geometry/src/materials/setting.ts`

- **Clips on an edge** `1 + ⌊edge ÷ 12 in⌋` (3 % tolerance, so 600 mm is a 24 in), each shared by two tiles:
  12 × 24 → 2 + 3 = 5 a tile. A cut tile counts as a whole one. Tile with a side over 15 in only.
- **Spacers**: four tiles meet at a point in a grid, on the diagonal, in a checkerboard and in chevron: 1 a tile.
  Elsewhere three do: 2 a tile. Tested against the corners of real layouts.
- **Board** area × 1.1 ÷ sheet, floors and walls apart (they are different thicknesses). Screws from the grid
  on one sheet; tape half the sheet's edge, since two sheets share a joint.
- **Changes of plane**: a floor's edge; a run's inside corners, the inside of a tiled niche, and its bottom edge.
- **Packages**: the small size while two or fewer do, else the large.
- **Mortar**: board on a floor and a sheet membrane are set in thinset. It goes in 029's thinset need, so the
  bags are rounded once. Where My prices has the thinset, its coverage is the user's and the line says so.

## Overlaps

| With | Resolved |
|---|---|
| Framing takeoff's cement board (009) | A panel linked to a plan wall whose room side has a cement board layer needs no board; panel by panel, `flipped` respected. The line says the framing list has it. |
| Deck mud (016) | A sloped shower floor gets no board: tile goes on the mud bed. |
| 016's sealant length | The same `movementJoints` length feeds the tubes. "Also order" and the estimate then drop the length. With sealant off nothing changes. |
| Floor's edge and a run's bottom | Linked panel: its bottom is its room's edge, so not counted when that room is ticked. Unlinked runs: taken off up to the edge of the ticked sloped showers, which shower walls stand on; other runs (tub, counter) keep theirs. |
| 027's trim length | Pieces come from the captured `trimMm` and the niche edges. The estimate's length line goes; a My prices rate per length still prices it. |
| My prices | `membrane` wins on the surfaces it is on. An `other` material named for an item ("Backer board", "Silicone") wins the same way, on the floors or walls it is used on. Only its own line goes: screws, tape and mortar are still counted. A mat such as Ditra is not waterproofing. |

## Where it applies

Places are rooms and runs (the id before `:`), so a border, a niche or any later part of one follows it. Board,
primer and clips count a place's surfaces of its own kind; waterproofing counts all of them, the safe side.

A proposal option keeps areas and counts, not walls. Board, waterproofing, sealant and trim need the present
geometry, so they are counted for an option only while its geometry signature matches.

## Saved — `Project.ordering.setting`, optional

`{ board?: { places, sheet, pack? }, membrane?: { places, kind }, primer?: { places }, spacers?: { pack? },
clips?: { pack? }, sealant?: { places }, trim?: { stock } }`. Present is on. Absent altogether when nothing is on,
so a project that does not use it is the same bytes as before. Not in undo history, like the rest of `ordering`.

Main at dacaddb: `OrderingSchema` is strict, so its file import and its server refuse a project that has it;
opening one from the device drops it, and the next save there loses it.

## Client

`materialLines(surfaces, settings, list, system, extras?)`: without `extras`, or with nothing on, 029's result.
`utils/setting.ts` reads the geometry and the suggestions from the store. The panel's one-run list and the room
and run pages stay thinset and grout; the new lines are the job's, on the sheet's own
"Job materials" page (in a plan too, where the project order page has no room for them).
