# 037 — AI brief and estimate for the whole job: requirements

*2026-12-22. The brief and the estimate say what the rest of the app says.*

**Why.** Both were built (004, 005) for one floor in one tile. Wall runs, niches, borders, rugs, shower
floors, computed thinset and grout, and mosaic sheets came later. `design.md` records where they disagree.

## R1 — The estimate's materials are the app's

- **AC-1.1** THE SYSTEM SHALL take tile, sheets, boxes, attic stock, thinset, grout and My prices' materials
  from the supplier order (027, 029, 035), every product in it, each marked "engine".
- **AC-1.2** The same goes for what else the app computes: a shower's drain, deck mud and (when joints are
  shown) sealant, and a wall run's edge trim.
- **AC-1.3** The model supplies labour, sundries, and a unit price for an app line that has none. WHEN it
  returns a line for something the app counts THE SYSTEM SHALL leave that line out.
- **AC-1.4** The client does all the arithmetic. A line without a price is shown without one, is not in the
  total, and is said to be missing.
- **AC-1.5** A product or material with a price in My prices takes it.

## R2 — The brief states the app's figures

- **AC-2.1** WHEN a brief is asked for THE SYSTEM SHALL give the model, for the room or run on screen, each
  product with its size, count, order and own overage, sheets or boxes as the card words them, thinset and
  grout, a shower's slope and drain, a run's walls, ledger, niches, trim and holes.
- **AC-2.2** A brief can be written for a wall run.
- **AC-2.3** WHEN a finished brief has a number that was not in its input THE SYSTEM SHALL say so, name it,
  and keep that brief off the printed sheet.

## R3 — Scope is said

- **AC-3.1** The estimate is for the whole job, names what it covers and what is not laid out yet, and
  follows 029 R4 for the floor of a walls-only job.
- **AC-3.2** The brief is for the room or run on screen, says so, names the rest of the job, and says when
  its floor is not counted in the job.
- **AC-3.3** Either is called out of date when any figure it was given changes.

## R4 — The assistant

- **AC-4.1** It is told every product of a floor and what is bought by the sheet. No new tools.

## R5 — Compatibility and safety

- **AC-5.1** A request from an open tab of the old app gets the answer it got before, and a request from the
  new app is accepted by the old routes.
- **AC-5.2** WHEN an old route cannot answer for a wall run THE SYSTEM SHALL ask to try again, not show a
  floor's brief.
- **AC-5.3** Every new field is bounded, printable text or a finite number; the 32 KB limit stays.
- **AC-5.4** Without a key everything degrades as before.

## Out of scope

Regional prices; labour rates from My prices (they are per area, not per hour); a brief for the whole job at
once; the assistant working on walls.
