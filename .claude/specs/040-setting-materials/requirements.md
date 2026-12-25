# 040 — Setting materials: requirements

*2026-12-25. The other things a tile job buys: backer board, waterproofing, primer, spacers, levelling clips,
sealant and edge trim, counted by the engine and switched on per job.*

**Why.** 029 counts thinset and grout. The rest was a length (trim, 027; sealant, 016) or a guess from the
AI estimate.

## R1 — Quantities from the engine

- **AC-1.1** Each need is added up over the job, unrounded, and rounded up once per product bought.
- **AC-1.2** WHEN an item is on THE SYSTEM SHALL count: board in sheets, with its screws and tape;
  waterproofing in pails or rolls, with corner tape for a sheet membrane; primer in pails; spacers and clips
  in bags; sealant in tubes; trim in stock lengths.
- **AC-1.3** Coverage rates come from a maker's sheet cited in `design.md`, at the low end. A figure that is
  ours is marked so there and in the app.
- **AC-1.4** Clips are counted for large tile only; neither clips nor spacers for tile on sheets.

## R2 — Nothing twice

- **AC-2.1** No board where a floor-plan wall has it in its build-up, nor under a sloped shower floor's mud bed.
- **AC-2.2** A material in My prices wins over the computed line for the same thing, where it is used.
- **AC-2.3** WHEN sealant is on THE SYSTEM SHALL say it in tubes and leave out 016's length for the same
  joint; WHEN trim is on, pieces replace the length in the estimate.
- **AC-2.4** A joint between a floor and the wall standing on it is counted once.

## R3 — The user decides

- **AC-3.1** Every item is off until turned on. An existing project's lists do not change.
- **AC-3.2** WHEN the job looks like it needs an item THE SYSTEM MAY say "Suggested" with the reason, outside
  the list and the order.
- **AC-3.3** Waterproofing covers only the places ticked as wet. A shower that is not ticked is named as not
  counted. The app says these are quantities to buy, not a guarantee, and to follow the product's instructions.
- **AC-3.4** Choices are saved with the project; a new project starts without them.

## R4 — One list

- **AC-4.1** The panel, the sheet's job page, the supplier order (copy, CSV, email) and the AI estimate read
  `materialLines`. Filling a proposal prices what My prices has a price for, and names the rest.
- **AC-4.2** The AI estimate leaves out a model line for an item the app counts, and keeps it otherwise.
- **AC-4.3** For a proposal option whose rooms have since changed, items that need the present geometry are
  left out, and the order says so.

## R5 — Packages and screen

- **AC-5.1** Metric and imperial packages; whole ones only.
- **AC-5.2** Readable at 360 px with everything on; touch targets at least 48 px.

## Out of scope

Prices; uncoupling mats; pan liners; preformed corners and pipe collars; self-levelling; sealers.
