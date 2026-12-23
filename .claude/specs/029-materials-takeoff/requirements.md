# 029 — Materials takeoff: requirements

*2026-12-22. Thinset and grout from the layout, with no AI and nothing to type.*

**Why.** The order counts every tile but no bag of anything. Thinset and grout appear only when the
installer has typed their own coverages in My prices (027), or in the AI estimate (005), which needs
a key and takes its coverage rates from a model. Both follow from figures the engine already has:
area, tile size, joint width and pattern.

## R1 — Quantities from the engine

- **AC-1.1** Grout by weight = tiled area × the pattern's joint fraction × tile thickness × 1.6 kg/L,
  plus 10 % waste. The joint fraction is the pattern's own (hexagon, windmill, Versailles, chevron,
  basketweave included) and agrees with a laid-out room.
- **AC-1.2** Thinset in bags = tiled area ÷ the low end of the published coverage for the notch.
- **AC-1.3** The notch follows the tile's longest side; the thickness has a stated default. Both can be
  changed per tile product.
- **AC-1.4** Needs are added up over the job first and rounded up once per product bought: grout per
  colour; thinset per mortar type (standard, or large-and-heavy for any side over 15 in). Small tile goes in the large-tile bags when
  what is left in them does it.

## R2 — One answer everywhere

- **AC-2.1** The Materials panel, the supplier order (table, text, CSV, email) and the set-out sheet
  read one resolver.
- **AC-2.2** A thinset or grout in My prices wins for the surfaces it is used on (`on`), and only
  those: nothing is counted twice and nothing is dropped.
- **AC-2.3** Computed lines never enter a proposal's price or the client's page: they have no price.

## R3 — In the app

- **AC-3.1** WHEN there is a layout THE SYSTEM SHALL show a Materials panel in step 5 and in All
  controls, for the whole job, with what each figure rests on.
- **AC-3.2** Thickness and notch are saved with the project (`Project.ordering`, no `db:push`), on the
  device copy too; a project saved before 029 loads with the defaults.
- **AC-3.3** Changing them never re-lays the tiles.
- **AC-3.4** It all works with no API key.

## Out of scope

The AI estimate's own lines; mortar beds and sealant (016 has them for showers); membrane, backer
board, primer, spacers, levelling clips; back-buttering; epoxy grout; prices.

## R4 — A walls-only job does not buy a floor

*Added 2026-12-22, after the build: a single-room project always has a floor, and it was counted.*

- **AC-4.1** WHEN a job has wall runs and its floor is still the one the app opened with THE SYSTEM SHALL
  leave the floor out of the materials, the supplier order, captured options and the set-out sheet.
- **AC-4.2** Changing the floor, or choosing "Tile one room", counts it. "Count the floor too" decides
  either way, is shown wherever the floor would be counted, and is saved with the project.
- **AC-4.3** A project whose proposal already has the floor in an option keeps counting it.
