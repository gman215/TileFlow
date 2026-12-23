# 037 — AI brief and estimate for the whole job: design

## What was found (main at 8593525)

Six jobs laid out for real (`client/tests/helpers037.ts`); what each request carried against the supplier
order and the Materials panel. The model wrote its own thinset and grout in kg or lb in every case.

| Job | The app says | The brief was told | The estimate was told |
|---|---|---|---|
| Single room, 24 × 12, attic 1 box | 61 tiles, 8 boxes; spare 8; thinset 3 bags; grout 1 × 10 lb | 61 — **right** | 61 and 80 ft² — **right**, attic added by the client; no boxes; thinset and grout by the model |
| Two plan rooms | 176 tiles; 3 bags; 1 bag | 88, this room — **right** for one room, scope not said | 88: one room, not said |
| Walls-only run, niche in mosaic | 85 + 159 tiles; 3 bags; 1 bag | nothing: the button was off | **88 floor tiles nobody is laying**, 80 ft²; no wall tile |
| Border, rug and frame | 58 + 88 + 66/66 + 37 | 315 "incl. 10%": the total is right, the overage is not (the border, frame and rug have their own); one tile size | 315 at one size |
| Shower floor, 2 × 2 | 594; 1 bag; 1 bag; drain, deck mud | 594 — right; no slope, drain or curb | 594; no drain or mud |
| Mosaic on sheets, floor and niche | 21 sheets (753 pcs), 3 boxes; 85 wall tiles | 594 tiles, no sheets | 594 tiles, no sheets, no walls |

Also: the assistant had the brief's figures, so it said 594 tiles beside a card saying sheets, and quoted a
border at the field's overage. `room area` already included border and rug, and counts already added up.
The estimate's "out of date" note watched the floor's order only. A brief printed on the sheet stayed there
when the overage changed, since the layout object had not.

## One optional block, `stats.job`

The request schemas are strict at the top and in `formatted`, `engine` and `prices`: a new key there is a
400 from an old route. `LayoutStatsIn` strips what it does not know, so the block goes inside `stats`, and
the assistant's strings inside `stats.display`.

- **No block** (an old tab): V4 / V2 prompts, the old schema and the old demo text, unchanged.
- **Block, old route**: it is stripped. The required fields hold the same scope's totals, so labour is still
  for the right area; the client leaves out the model's materials. A run's brief needs the new route: it
  answers with `X-Brief-Scope`, and without that header the client says to try again.
- **Block, new route**: `BRIEF_V5` / `ESTIMATE_V3`. The estimate's schema has labour, other, and `rates`: a
  unit price by line id for app lines that have none.

## Client

- `ai/job.ts` reads `captureSurfaces`, `materialLines`, `supplierOrder`, `productLines`, `runLines`,
  `sheetLines`, `showerCheckRows`, `runRows`, `trimText` and words them. It counts nothing. Products are iterated
  by what those lists hold, so a new one appears without a change here.
- `ai/estimate.ts` costs the app's lines and adds the model's. A tile price per area is charged on the area
  the supplier order states, not on a per-piece price rounded to the cent (a 2 × 2 at $4/ft² is 11.1¢).
  Thinset and grout keep their price per lb or kg; a bag costs that times its weight.
- `appCounts()` decides what counts as a second line: category tile, adhesive or grout, or a name that is one of
  these and not an accessory (spacers, grout sealer, backer board stay).
- `ai/numbers.ts` compares the numbers in a brief with those in its input. A net, not a proof: it cannot see a
  right number used for the wrong thing.

## Choices the owner may want to change

- The estimate is always the whole job: bags and sheets round once per job, so an estimate per room would
  buy them twice (029, 035). The brief is always one room or run.
- My prices win over the estimate's own price fields.
- A line the model did not price shows "—" and is left out of the total.
