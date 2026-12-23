# 035 — Mosaic sheets: requirements

*2026-12-22. Small tile ordered the way it is sold: by the mesh-backed sheet.*

**Why.** Shower-floor, niche and rug mosaics come on sheets, but the order says "594 tiles". The
installer has to turn that into sheets by hand, allowing for joints, overage and the other places the
same mosaic is used.

## R1 — A product sold on sheets

- **AC-1.1** A tile product (012's key) can be marked as sold on sheets: pieces per sheet, the sheet's
  size, and optionally sheets per box. Typing a size works out the pieces; both can be corrected.
- **AC-1.2** WHEN a tile's longest side is 4 in or less THE SYSTEM SHALL suggest it, with a 12 × 12 in
  (300 × 300 mm) sheet to start from. It is never switched on by the app.
- **AC-1.3** It is saved in `Project.ordering` (**no `db:push`**), on the device copy and in a project
  file. A project without it orders exactly as before.
- **AC-1.4** Switching it off restores the order, box size included. It never re-lays the tiles.
- **AC-1.5** It is offered wherever a product's box size is: the tile step, a border or rug, a niche.
  Not for windmill and Versailles, which are several sizes.

## R2 — How many sheets

- **AC-2.1** Enough sheets to hold every piece ordered **and** to cover the area with its overage.
- **AC-2.2** Rounded up once per product over the job: the same mosaic, in the same colour, on the floor
  and in a niche is one order. A checkerboard's colours are ordered apart, as boxes are (013).
- **AC-2.3** Boxes, when sheets per box is known, are counted on the job's whole sheets.

## R3 — One answer everywhere

- **AC-3.1** One resolver: stats card, run card, plan totals, takeoff and its CSV, set-out sheet, phone
  sheet, supplier order (table, text, CSV, email), captured options. Pieces stay as a second figure.
- **AC-3.2** Where a product is shared with other rooms or walls, that room's own need is shown
  unrounded beside the job's total. A takeoff of one room shows its need, not a purchase.
- **AC-3.3** Attic stock can be typed in sheets, and is counted apart from the order's spare.
- **AC-3.4** Thinset and grout (029) do not change.

## R4 — Options and prices

- **AC-4.1** An option keeps the sheets it was captured with; its lines add up to the job's sheets.
- **AC-4.2** Prices per piece, per box, per area and per sheet charge what is bought: whole sheets.
- **AC-4.3** An option captured before is unchanged — its order, price and fingerprint — whatever the
  project's setting is now, and is not called out of date.

## Out of scope

Drawing sheet joints or a sheet-by-sheet layout; sheets of mixed colours or sizes counted as mixed;
the AI brief and estimate, which stay in pieces.
