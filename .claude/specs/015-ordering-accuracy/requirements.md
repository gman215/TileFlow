# 015 — Ordering Accuracy · Requirements

**Status:** In progress (see tasks.md)
**Depends on:** 012-installer-output (cut pieces, boxes, the sheet), 013-patterns-and-shapes
(checkerboard colours ordered apart), 014-wall-tiling (wall runs and their order),
005-cost-estimator (the estimate quotes the order)

## Purpose

The order figure is a rule of thumb: `ORDER_BUFFER = 1.1` in `client/src/utils/order.ts`, and the
words "incl. 10 %" are typed out separately on the stats card, the run card, the plan totals, the
takeoff and its CSV, the set-out sheet (room page, run page, project order page), the AI brief
prompt and the estimate. An installer laying herringbone orders more than 10 % extra; one leaving
a box with the owner for repairs orders that as well; and one who saves offcuts wants to know how
many tiles that saves. A client paying for the tile wants one number that every page agrees on.

Four gaps:

1. **The overage is fixed.** Herringbone, diagonal, basketweave and hexagon lose more to cuts
   than a straight lay, and every common guide says to buy more for them.
2. **No attic stock.** Spare tiles or boxes left with the owner are a separate, deliberate buy,
   not breakage allowance.
3. **No one source.** The percentage is a constant, but its label is typed in about a dozen
   places, two prompts and two server demo texts. Changing it means hunting.
4. **Every cut costs a whole tile.** A wall cut that leaves a 197 mm strip could make another
   wall's 150 mm cut; the cut list does not say so.

Every figure stays the engine's or the client's arithmetic (Constitution I). The model is told the
percentage as a string and quotes it.

---

## R1 — A choosable order buffer

**WHEN** a room or wall run is laid out
**THE SYSTEM SHALL** order its tiles with an overage (the *buffer*) chosen for its pattern, which
the user may override for that room or run.

- **AC-1.1** Default buffer by pattern: 10 % for grid, ½, ⅓ and ¼ offset and checkerboard; 15 %
  for 45° diagonal, herringbone, basketweave and hexagon. The table is one constant, with its
  sources in design.md.
- **AC-1.2** The stats card's and the run card's order label is a control: "incl. 15 % ▾". It
  offers **Auto (the pattern's default)** and whole percentages 0–50. Choosing one sets the
  override for that room (in a plan, the active room) or that run; choosing Auto clears it.
- **AC-1.3** Order quantity = ⌈tiles × (100 + buffer) ÷ 100⌉, in integers, so no count is off by
  one through floating point (the 012 bug). A checkerboard orders each colour with the room's
  buffer, rounded apart (013 AC-1.3).
- **AC-1.4** A plan total row that sums rooms with different buffers orders
  ⌈Σ tilesᵢ × (100 + bufferᵢ) ÷ 100⌉ — exact, rounded once — and its label shows the range
  ("incl. 10–15 %"). With one buffer the figure is unchanged from before 015.
- **AC-1.5** Changing the pattern of a room that follows Auto changes its buffer; a room with an
  override keeps its override.
- **AC-1.6** The buffer is not a layout input: changing it never recomputes the layout.

## R2 — Attic stock

**WHEN** the user enters attic stock for a tile product
**THE SYSTEM SHALL** add it to the order as its own line, apart from the buffer.

- **AC-2.1** The tile step has an **Attic stock** field under **Per box**: a whole number of tiles
  (`10`, `10 tiles`) or boxes (`1 box`, `2 boxes`). Empty clears it. It belongs to the product
  (its size), like the box size. A checkerboard keeps that much of each colour.
- **AC-2.2** The order shows it separately: "Attic stock +1 box (8 tiles)". Boxes for attic stock
  in boxes are that many boxes; attic stock in tiles is ⌈tiles ÷ per box⌉ boxes when the box size
  is known. **To buy** = order + attic stock, in tiles and in boxes.
- **AC-2.3** Single room: on the stats card and the sheet's order block. Floor plan: once per
  product on the plan totals, the takeoff (and CSV) and the sheet's project order page — never
  per room, never once per surface.
- **AC-2.4** Attic stock in boxes with no box size known says "set Per box to count tiles" and
  adds no tile count it cannot know.

## R3 — One source of truth

**WHEN** any surface shows, exports or sends an order figure
**THE SYSTEM SHALL** read the buffer, the order and the attic stock from `client/src/utils/order.ts`
and the order settings, never from a literal.

- **AC-3.1** Surfaces: stats card, run card, plan totals, takeoff rows and CSV, set-out sheet
  (room page, wall-run page, project order page), boxes, the brief request, the estimate request
  and its tile line. After 015, `git grep -nE "10 ?%" client/src api` finds no order label.
- **AC-3.2** The brief and the estimate receive the buffer as a formatted string
  (`formatted.orderBuffer`, "15%"). New prompt versions (`BRIEF_V4`, `ESTIMATE_V2`) tell the
  model to quote it; they never ask the model to compute with it (Constitution I, VI). The
  demo estimate quotes the same string beside the engine's quantity. The demo brief, which by
  design carries no figures (004), drops its "10%" and points at the overage on the stats card.
- **AC-3.3** The estimate's tile quantity is still the engine order, overridden client-side
  whatever the model says. Single-room attic stock adds a separate engine line ("Attic stock") in
  the client; the model never sees or prices it.
- **AC-3.4** The takeoff's **Waste** input is the framing takeoff's sheet-goods waste (drywall,
  sheathing), not tile. It is relabelled **Sheet waste** and stays separate from the tile buffer.

## R4 — Offcut reuse, counted conservatively

**WHEN** a layout has cut tiles
**THE SYSTEM SHALL** count how many cut pieces could be cut from another cut's offcut, and report
the tiles needed with that reuse beside the tiles needed without it.

- **AC-4.1** In the engine (`packages/geometry`), pure and deterministic: same input, same
  matches, in the same order.
- **AC-4.2** Only a **straight** cut leaves a usable offcut: a rectangle of the tile's full side ×
  (the other side − the piece − saw kerf). Kerf defaults to 3 mm. One offcut serves at most one
  piece; a piece cut from an offcut leaves nothing more that is counted.
- **AC-4.3** A **straight** or **two-cut (corner)** piece may be cut from an offcut it fits in,
  same orientation (either way round only for a square tile). Notched, angled and shave pieces,
  pieces of a tile split in two, and hexagons neither give nor take offcuts.
- **AC-4.4** Same product only: within one room's layout, or one wall run across its walls. Never
  across a checkerboard's colours, never between rooms.
- **AC-4.5** The cut list drawer, the run cut list and the sheet's order block show "With offcut
  reuse: N tiles (M fewer)" with the rule in words. The order is **not** reduced by it — the
  buffer already covers offcuts and breakage, and a reuse count is a plan the installer may not
  follow. (Deducting it is a user decision; see design.md.)

## R5 — Saved with the project

- **AC-5.1** Overrides, attic stock and a legacy marker are saved as `Project.ordering` (a new
  nullable JSON column) and loaded with the project; server Zod refuses malformed values (400).
- **AC-5.2** A project saved before 015 (`ordering` null) loads with every room and run at 10 % —
  its order does not change. A project saved after 015 keeps following the pattern defaults.
- **AC-5.3** The settings are not part of shape undo history (like box sizes). A new project
  (an example, an empty plan) drops the overrides and the legacy pin and keeps the attic stock,
  which is a product fact like box sizes.
- **AC-5.4** A rejected load (a plan from a newer version, a broken plan) changes no order
  setting.

## R6 — Nothing else regresses

- **AC-6.1** The engine's layouts, counts and cut list are unchanged.
- **AC-6.2** Old prompts stay in `prompts.ts` unchanged; only the routes' prompt choice moves.
- **AC-6.3** Every order surface works with `GEMINI_API_KEY` unset.

## Out of scope

- Reuse across rooms, chains of offcuts (an offcut of an offcut), offcuts of angled or notched
  cuts, and deducting reuse from the order.
- Combining floor and wall orders of the same product into one box count (they stay apart, 014).
- Prices (019/022).
