# 035 — Mosaic sheets: design

## Counting

For each room or run using the product, per colour:

    need = max( pieces ordered ÷ pieces per sheet ,  area × (1 + overage) ÷ sheet area )

Needs are added up over the job and rounded up **once** (2.0000001 is 2).

**Why not pieces alone.** Every cut tile counts as a whole piece, so pieces cover cut edges and are the
larger figure in small or narrow places. But they are counted at the joint drawn. A 2 in tile drawn with a
1/8 in joint has a 2 1/8 in pitch, while 36 of them on a 12 in sheet are at 2 in: the sheet covers less
than 36 drawn tiles do, and pieces alone order short on an open floor.

**Why not area alone.** A 2 in strip along a wall uses a whole tile for each cut piece.

**Why once per job.** What is left of the floor's last sheet does the niche. Order of rooms does not matter
to the total.

**Leftover strips.** Assumed usable: a sheet is cut between its tiles and what is left goes elsewhere. Pieces already
include the overage.

Limits, not modelled:
- An installer who will not patch in strips or loose pieces needs more. The overage is theirs to raise.
- The sheet's own pattern is not checked against the pattern laid: a straight-joint sheet does not make a
  ½ offset. Nor is pattern repeat, or the interlocking edge of a hexagon sheet.
- A checkerboard is counted as two single-colour sheets, a mixed sheet is not. The same goes for blends.
- "The same product" is the same size and tile colour (012's key, 019's look). Two materials of one size
  and one colour would be added together: give them different colours.

## Starting values

Our choices, shown to be checked against the product, not trade claims: suggested at 4 in or less; sheet
12 × 12 in / 300 × 300 mm; sheets per box blank. Pieces per sheet = round(side ÷ (tile + joint)) each way; for
a pattern that is not rows and columns, sheet area ÷ the pattern's cell (029's `jointFraction`). On a long
sheet this can read low (66 where 72 are mounted at a 2 in pitch), which orders more, not less; count them.

Sheets do differ, so both figures are editable: Mosaic Art Supply lists 225 pieces of 3/4 in on a sheet of
1.15 ft² (https://mosaicartsupply.com/?p=3915), which is also why a price by the area uses the sheet's area
and not the faces of its tiles (225 faces are 0.88 ft²).

## Engine — `packages/geometry/src/sheets/`

`sheetPieces`, `sheetArea`, `suggestSheet`, `smallTile`, `sheetsFit`, `sheetNeed`, `shareWhole`. Without a sheet size its area
is pieces × cell.

`shareWhole(needs)` gives each surface ⌈running total⌉ − ⌈total before it⌉, so whole sheets per
surface add up to the job's. A surface can get 0: its tile comes out of sheets already counted.

## Storage

`Project.ordering.sheets[productKey] = { pieces, width?, height?, perBox? }` (`perBox` is sheets). Not in
`boxes`, so switching off brings the old box size back. Like materials, `newProject` keeps it.

An older app opens such a project and ignores the setting. Its schemas are strict, though, as for every field
added since 022: it reads a proposal with an option counted in sheets, or a price per sheet, as empty, and
refuses to import the project's file.

## Client

- `captureSurfaces` is the resolver's one entry: it puts `sheets: { pieces, areaMm2, perBox, needs, counts }` on each
  surface whose product is on sheets, and nothing on the rest, so older options and fingerprints stand.
  `perBox`/`boxes` on the surface stay in pieces and boxes.
- `utils/sheets.ts` — `sheetLines(surfaces, only?)` adds up the counts per product. Every surface reads it
  through `useSheets(id?)`. Never `rowOrders`, which rounds pieces per row and can differ by one.
- Whole-sheet pricing in `math.ts`: per piece = sheets × pieces, per area = sheets × sheet area.
- `fillOption` with a box size from My prices: a box holds ⌊pieces per box ÷ pieces per sheet⌋ sheets, or
  the coverage ÷ sheet area (1 % slack for a rounded label); boxes are shared out as above.
- Attic stock typed as "2 sheets" is stored as tiles, so the saved format does not change.
- A room or run that shares its sheets leads with its own need, "16.5 of the job's 21 sheets", so that nobody
  adds the pages up and buys twice (029 had the same trap with bags).
- A walls-only job leaves its floor out (029 R4); the floor's own card then counts that floor alone.
