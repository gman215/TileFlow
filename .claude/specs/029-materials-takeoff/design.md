# 029 — Materials takeoff: design

## Sources

| Figure | Source |
|---|---|
| Notch by tile size, coverage per 44–50 lb bag: 3/16 × 1/4 V 150–175 ft² (tiles to 4 in); 1/4 sq 75–90 and 1/4 × 3/8 55–65 (all sides under 15 in); 1/2 sq 38–45 and 1/2 × 3/4 25–30 (any side over 15 in) | Mapei Mortars Selection Chart, 11/23 — https://www.lowes.com/pdf/Lowes_Mortar_Selection_Coverage_Chart_Update2024.pdf |
| Cross-check: 1/4 sq 85–100, 1/4 × 3/8 60–67 ft² | Custom VersaBond family SS215 9/26 — https://www.custombuildingproducts.com/wp-content/uploads/VersaBond_Family_SS215_9-26_WEB.pdf |
| Grout kg/m² = (A + B) ÷ (A × B) × C × D × 1.6, with a table | Mapei Ultracolor Plus datasheet — https://www.tilemountain.co.uk/pdf/Ultracolor_Plus_Datasheet.pdf |

Our choices, not from a source, shown to the user as assumptions: 1/4 sq up to 8 in and 1/4 × 3/8 up
to 15 in; thickness 6 / 8 / 10 mm (to 4 in / to 15 in / over); 10 % grout waste.

## Engine — `packages/geometry/src/materials/`

`jointFraction(tile)` = 1 − tile face ÷ cell, over one repeat of the pattern. (A + B) ÷ (A × B) × D is
its first-order form; the exact one does not count joint crossings twice. `groutKg`, `defaultNotch`,
`defaultThickness`, `materialNeeds(surfaces, settings)` → groups with unrounded needs, and
`groutBags(kg, system)`.

Closed form rather than Σ tile areas of the layout, because a proposal option keeps its tile and area
but not its layout; the test compares it with real layouts for every pattern. The chevron angle is not
kept on an option; 45° is used, a difference under 1 % of the grout.

Grout bag: the smallest usual bag that holds it all (10 / 25 lb; 5 / 20 kg), else as many of the largest.

Small tile goes in the large-tile bags when what is left in them does it: the Mapei chart ticks its
large-tile mortar for mosaic, and nobody buys 50 lb for a 15 ft² shower floor.

## Client

- `orderStore.materials`: by `productKey`, `{ thickness?, notch? }`. A fact about the product, like
  attic stock: kept by `newProject`. Not on `TileConfig`: that would re-lay the tiles.
- `utils/materials.ts` — `materialLines(surfaces, settings, list, system)`: My prices first by kind and
  `on`, computed for the rest. Input is 022's captured surfaces, so options and the live design match.
- `MaterialsPanel` (step 5, All controls); `supplierOrder({ materials })`; rows on `RoomPage`,
  `WallRunPage` and `ProjectOrderPage`. With several rooms or runs a page's rows are that page's
  unrounded need, and the last page adds the job up and rounds once.
- An open wall run shows its own bags first, then the job's: a project always has a floor (as 027's
  supplier order), which a walls-only job may not be tiling.
