# 034 — Border and rug cuts on site: requirements

*2026-12-22. A border's, rug's and frame's cuts are found, cut and ticked off like the field's.*

**Why.** 017 lists these cuts (b1, r1, f1) but the set-out drawing shows no letters on them, Job mode (021)
has no rows for them and leaves their place blank in its drawing, and 3D calls a border piece "A", which is a
field cut. The sheet's "Tiles placed 64" beside "Order 277 tiles" compares the field with everything.

## R1 — One letter per cut

- **AC-1.1** Every cut border, rug and frame piece has a letter, unique in its room, and the same in the cut
  list, CSV, plan, sheet, Job mode and 3D.
- **AC-1.2** It cannot be read as a field letter or a niche's, in either case.
- **AC-1.3** Field letters, and the letters already printed for borders and rugs, do not change.
- **AC-1.4** Pieces per letter add up to the engine's: every piece of every tile it counts as cut.

## R2 — On the drawings

- **AC-2.1** The sheet's drawing letters these pieces by the field's rule: sized to the piece, never under
  1.5 mm printed; where they would still overlap, some are left out and the drawing says so. The plan on screen does too, with "Show the letters on the plan".
- **AC-2.2** A chevron's hand or a set's size is named beside its letter, field included.
- **AC-2.3** No page is clipped or overflows, the side column included.

## R3 — In Job mode

- **AC-3.1** Rows grouped by product under its name, tile size and own count; +1, −1, All, None as for the field.
- **AC-3.2** Progress counts every product.
- **AC-3.3** Ticks saved for the field before this spec still show.
- **AC-3.4** Each product's ticks are refused only when that product's own cuts change, and cleared on their own.
- **AC-3.5** They follow the project when it gains an id and go when it is deleted (030).
- **AC-3.6** Tapping a row lights its pieces; the drawing shows the border, rug and frame.

## R4 — The counts agree

- **AC-4.1** With a border or rug, "Tiles placed" and "Order" both count every product, and each product has a
  row with its order, size, overage and tiles placed. The total does not claim one overage.
- **AC-4.2** The phone sheet has the same rows. A room without a border or rug reads as before.

## R5

- **AC-5.1** The same on a single room, a plan room and a room in a pattern group, with no API key.

## Out of scope

A set-out line for the border or rug; offcut reuse across them; letters on the proposal; ticks in the database.
