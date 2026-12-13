# 027 — Proposal Pricing · Requirements

**Status:** In progress
**Depends on:** 022-customer-proposal (options, prices, snapshot, `/p/<token>`, `math.ts`),
015-ordering-accuracy (order with overage per room/run, attic stock, `boxesForOrders`),
014-wall-tiling (runs, panels, niches), 019 / 024 (Finish and 3D pictures)

## Purpose

022 made a proposal the client can read and accept, but the installer still types every price on
every option, and the order for the supplier is copied by hand from the takeoff. Installers keep a
price sheet: what a box of each tile costs them to sell, their rate per square foot of floor and of
wall, per linear foot of edge trim, per niche, drain, demo and prep, and what thinset, grout and
membrane cost per area. 027 keeps that sheet ("My prices") in the browser and with the project,
fills each option's lines from it using the engine's own quantities, turns an option into a supplier
order (copy, CSV, email draft), and adds a before / after picture to the client's page.

Every quantity is the engine's or plain arithmetic on it (Constitution I); every money figure is
integer cents through 022's `math.ts`. No model call is added. No email is sent by the server.

---

## R1 — My prices (price list)

**WHEN** the installer enters their prices
**THE SYSTEM SHALL** keep them as a reusable list, in this browser and with the project.

- **AC-1.1** The list holds, in one area unit (m² or ft²; lengths then in m or ft):
  tile products — name, size (or hexagon across the flats), price per box / per area / per tile,
  pieces per box and/or coverage per box; labour rates — floor per area, wall per area, edge trim
  per length, and per each: niche, drain, demolition, prep / levelling; materials — name, kind
  (thinset, grout, membrane, other), unit (bag, pail, roll …), price per unit, coverage per unit,
  used on floors, walls or both; a supplier name and email. Caps: 60 products, 20 materials.
- **AC-1.2** The list is saved in this browser's local settings on every edit and read on start;
  stored data that does not parse is dropped field by field (as 022's business details).
- **AC-1.3** The list last used or edited with the open project is saved with it
  (`Project.proposal.priceList`, inside 022's draft — no new column). Opening a project on a browser
  with an empty list adopts it; when the two differ, *My prices* offers "Use this project's prices".
- **AC-1.4** The price list is never part of the client's snapshot or of the proposal fingerprint
  (it is installer cost data; only the priced lines reach the client).

## R2 — Filling prices from the list

**WHEN** an option is captured, or the installer presses *Fill from my prices*
**THE SYSTEM SHALL** price the option from the list using the engine's quantities.

- **AC-2.1** Tile: a list product matches a surface by 015's `productKey` (size, sorted, hexagon
  apart). Its price becomes the option's tile price for that product, per box / area / tile.
- **AC-2.2** Boxes: when the project has no box size for a product and the list gives pieces per
  box, boxes = `boxesForOrders(orders, perBox)` (015's resolver); with only a coverage per box,
  boxes = Σ per colour ⌈order × tile face ÷ coverage⌉. When the project's box size and the list's
  differ, the project's is used and the fill says so.
- **AC-2.3** Labour: the floor rate prices floors, the wall rate walls (an option without a wall
  rate uses one labour rate for both, as in 022, and the fill says so). Edge trim is a line per wall run with the run's
  exposed edge length (top edge of every panel, steps between panel heights, each outside corner's
  height; the run's ends taken to meet a wall — an estimate to override), niches a line
  per run with the run's niche count — both captured from the wall run at capture time.
- **AC-2.4** Materials: one line per list material, quantity ⌈tiled area it is used on ÷
  coverage⌉ whole units, under "Materials and other work".
- **AC-2.5** Drain, demolition and prep have no engine count: they are added from *Add from my
  prices* with quantity 1, which the installer edits.
- **AC-2.6** Every filled line can be overridden (quantity and unit price); an overridden line is
  marked and kept by a later fill. A manual line can be added and removed.
- **AC-2.7** A list rate in another area unit than the proposal is converted once, rounded to the
  cent, and shown as the converted rate, so quantity × shown rate = amount by hand.
- **AC-2.8** An option captured before 027 has no trim length or niche count: those lines are
  skipped and the fill says "recapture to price trim and niches" — never a zero.
- **AC-2.9** Line amounts and totals keep 022's arithmetic (integer cents, rounded once per step);
  a proposal or snapshot without 027's fields costs exactly as before.

## R3 — Supplier order

**WHEN** the installer opens *Order from supplier* (proposal panel or job mode)
**THE SYSTEM SHALL** list what to order for the chosen option or the current design.

- **AC-3.1** One line per product (and per colour of a checkerboard): product name (the list's,
  else the size), size, pieces to order incl. the overage and 015's attic stock, boxes when the box
  size is known, area of those pieces; then each material with its quantity and unit.
- **AC-3.2** *Copy* puts the list on the clipboard as plain text; *Download CSV* saves it (fields
  with commas, quotes or line breaks quoted); *Email supplier* opens a `mailto:` draft to the saved
  supplier address with a subject and the list in the body (encoded; a long list is cut with a
  note to attach the CSV). No server email.
- **AC-3.3** Without a supplier email the email button is disabled with the reason; with no
  clipboard permission *Copy* says so and the text stays selectable.

## R4 — Before / after

**WHEN** the installer adds a before photo
**THE SYSTEM SHALL** show it beside the planned finish on the client's page and in the PDF.

- **AC-4.1** No room photo exists in the project today (002 keeps only the outline it read; 019's
  photos are tile textures), so the proposal gets a *Before photo* upload: JPEG / PNG / WEBP,
  downscaled in the browser to ≤ 1200 px and ≤ 022's picture cap, or refused with a reason. It is
  saved with the project in the draft.
- **AC-4.2** The "after" is the chosen option's own picture: its Finish plan, or its 3D picture
  (024) when the installer picks 3D and the option has one — 022's captured pictures, no new
  renderer.
- **AC-4.3** The client page and the PDF show "Before and after" — the photo labelled "Now" and the
  option's picture labelled "Option X — planned" — side by side, stacked on a phone; the public
  page still loads none of the planner.

## R5 — Homeowner wording and exact totals

- **AC-5.1** The client page explains in plain words: what "tiles to buy" includes, that line
  amounts are quantity × price, what a deposit is for; no trade shorthand ("LF", "thinset" is named
  "tile adhesive (thinset)").
- **AC-5.2** A worked example total (floor, wall, trim, niche, materials, an optional item, tax,
  deposit) equals the hand arithmetic in a test, to the cent.

## Out of scope

Supplier catalogues or price feeds, sending email or orders from the server, purchase-order
numbering, stock tracking, per-option material choices, more than one before photo, tax per line.
