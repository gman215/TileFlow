# 022 — Customer Proposal · Requirements

**Status:** Complete — verified 2026-12-12 (see tasks.md)
**Depends on:** 005-cost-estimator (prices, Constitution I arithmetic), 012-installer-output (printing
via the browser), 015-ordering-accuracy (buffer per room/run, boxes, `utils/order.ts`), 019-visuals
(tile looks, Finish view), 020-wall-3d-view (off-screen 3D picture of a run)

## Purpose

Everything TileFlow prints today is for the installer. The homeowner — the installer's client — gets
nothing they can read: the cost estimate (005) has session-only prices, cannot be printed, branded or
shared, and the set-out sheet (012) is full of start lines and cut letters. Homeowners' top reason
for not hiring a contractor is an unclear quote ([Modernize survey]); the field leaders (Housecall
Pro, Jobber, Houzz Pro) send good / better / best options with a *Recommended* badge, line items
grouped by room, optional items the client can tick, a deposit, a written timeline (NARI), a
"preview what the client sees" step, and an online approval that is cleared or marked when the
proposal changes.

022 adds that: options A/B/C captured from the engine's own layouts, the installer's prices saved
with the project, a branded customer view that prints to PDF, and a share link the client can open
on a phone to accept an option or ask for changes.

Every quantity is the engine's; every money figure is client arithmetic on the installer's prices
(Constitution I). No model call is added. No payments, accounts or email.

[Modernize survey]: https://modernize.com/homeowner-guides/choose-contractor

---

## R1 — Options A / B / C

**WHEN** the installer captures the current design as an option
**THE SYSTEM SHALL** keep a named snapshot of the engine's figures for every tiled room and wall run,
with a Finish picture, as option A, B or C.

- **AC-1.1** At most 3 options per project, lettered A, B, C by position. "Capture current design"
  adds one; "Recapture" on a card replaces that option's figures and pictures with the current
  design's; an option can be renamed, given a one-line note, deleted, and moved.
- **AC-1.2** Per room and per run an option keeps: name, floor or wall, area, tile size, pattern,
  grout width, tile and grout colours (019), tiles placed, the order with its buffer (015's
  `bufferOf` + `layoutOrder` — per colour for a checkerboard), boxes when the box size is known
  (`boxesForOrders`), and the engine's waste %. Rooms or runs without a finished layout are left
  out and the capture says how many.
- **AC-1.3** Capture is refused, with the reason shown, while a layout is computing or when nothing
  is tiled.
- **AC-1.4** Each option card shows a Finish-view picture (plan of the floor, tiles in their colours,
  no cut letters or start lines), total tiles placed, order, boxes, waste and the option's price
  (R2). Exactly one option may be marked *Recommended*; marking another moves the badge.
- **AC-1.5** An option captured before the rooms or runs changed shape (area, rooms added or
  removed) is marked "The design has changed since this was captured — recapture", in the app.
- **AC-1.6** Where a wall run is tiled and WebGL is there, the capture adds a 3D picture of up to two
  runs in the Finish look (020's off-screen renderer); without WebGL the option has the plan picture
  only and says nothing is wrong.

## R2 — Pricing

**WHEN** the installer enters prices
**THE SYSTEM SHALL** cost each option with them, entirely in the browser, and save them with the
project.

- **AC-2.1** Per option: a tile price per product (per tile, per m²/ft² of tile ordered, or per box
  when the box size is known) and a labour rate per m²/ft² of tiled area. Per proposal: extra line
  items (name, quantity — fixed, or "per area" taking the option's tiled area — unit, unit price),
  each either included or *optional* (off or on by default), a tax %, a deposit %, a currency.
- **AC-2.2** Line items are grouped by room / run (tiles and labour of that surface), then "Other
  items". Each line shows quantity × unit price = amount.
- **AC-2.3** All arithmetic in integer cents: line = round(qty × unit price); subtotal = Σ lines +
  Σ optional items ticked; tax = round(subtotal × tax %); total = subtotal + tax;
  deposit = round(total × deposit %). Quantities are rounded to what is shown (2 decimals for areas)
  before they are multiplied, so the client can check every line by hand.
- **AC-2.4** The proposal's prices, extras, terms and options are saved with the project
  (`Project.proposal`) and restored on load — no longer session-only. A project saved before 022
  loads with an empty proposal.
- **AC-2.5** "Add lines from the cost estimate" copies the last AI estimate's non-tile lines
  (adhesive, grout, labour, other) as extra line items with their quantities and unit costs, marked
  "from the estimate", editable. Totals stay client arithmetic; no model total is used.
- **AC-2.6** A missing price is a visible gap ("no tile price — not costed"), never a placeholder
  shown to the client.

## R3 — Customer view and PDF

**WHEN** the installer opens *Preview as client*
**THE SYSTEM SHALL** show exactly the page the client will get, and print it to PDF.

- **AC-3.1** Business name, logo and contact (phone, email, website, address) are kept in this
  browser's local settings and copied into every proposal. The logo is downscaled to ≤ 256 px in the
  browser (PNG/JPEG/WEBP in, ≤ 60 000 characters out) or refused with a reason.
- **AC-3.2** The page shows: business block, client name and address, the date and valid-until
  date, the options side by side (stacked on a phone) with picture, Recommended badge, figures and
  total; the chosen option's line items grouped by room / run; optional items with tick boxes; tax,
  total and deposit figure; included / not included / allowances lists; the estimated timeline;
  notes; and "Colours on screen and in print are a guide — check a real tile and grout sample."
- **AC-3.3** It never shows installer-only detail: start lines, cut letters, cut counts, smallest
  cut / sliver warnings, buffer percentages, set-out anchors.
- **AC-3.4** *Print / Save PDF* prints every option with its line items via `window.print()`
  (as 012), without the app chrome, the tick boxes or the accept form.
- **AC-3.5** Sharing is reached from the preview: the installer sees the client's page before the
  *Share with client* button.

## R4 — Share link

**WHEN** the installer shares a proposal
**THE SYSTEM SHALL** save an immutable snapshot on the server and give a link only that snapshot
can be read by.

- **AC-4.1** *Share with client* (project saved first) posts the snapshot; the server validates it
  with Zod (size and field caps), stores it with a token of ≥ 128 bits from `crypto.randomBytes`,
  a SHA-256 of its canonical JSON, the next version number for the project, and status `sent`, and
  returns `/p/<token>`, which the app shows with *Copy link*.
- **AC-4.2** `GET /api/proposals/:token` returns only the snapshot and what the page needs (version,
  date, status, acceptance record, latest link) — never the project, its id, or another proposal's
  content. Unknown or malformed tokens are 404. Responses carry `X-Robots-Tag: noindex` and
  `Cache-Control: no-store`; the page sets `<meta name="robots" content="noindex">`.
- **AC-4.3** The public page is read-only, mobile-first (single column at 390 px, sticky total bar),
  and loads none of the planner (no store, worker, canvas or 3D code).
- **AC-4.4** Sharing again creates a new version with a new token. An older link shows "This
  proposal has been updated" with a link to the latest, and can no longer be accepted.
- **AC-4.5** The first public view moves `sent` to `viewed`. The installer sees each version's status
  (sent / viewed / accepted / changes requested) in the app.

## R5 — Accept or request changes

**WHEN** the client accepts an option or asks for changes
**THE SYSTEM SHALL** record it against the exact snapshot they saw.

- **AC-5.1** Accept: the client picks an option, types their name, ticks "I accept this proposal" →
  the server records name, timestamp, option id, ticked optional items and the snapshot's hash;
  the page shows the record, labelled *an acceptance record, not a legal e-signature*.
- **AC-5.2** Request changes: a text box (≤ 2000 characters) → status `changes requested` with the
  text and time. The client may still accept afterwards; after acceptance neither can be sent again
  (409).
- **AC-5.3** Accepting or requesting changes on a superseded version is refused (409) and the page
  points to the latest.
- **AC-5.4** The installer sees the accepted option, name, time and total (recomputed from the
  snapshot with the same arithmetic) and the change request text. When the proposal or the design
  has changed since the shared version, the acceptance is shown "for an earlier version (vN)".

## R6 — Security and privacy

- **AC-6.1** Every body is validated with Zod; the share body is capped at 3 MB, accept / changes
  at 8 KB; pictures are `data:image/jpeg|png;base64` with per-picture caps.
- **AC-6.2** The public POST endpoints (and the public GET) are rate-limited per IP with a simple
  in-memory window; over the limit is a 429 with `Retry-After`.
- **AC-6.3** Tokens are never logged: public routes check the token's format before any query,
  never use it in a `where` that can throw, and catch their own errors.
- **AC-6.4** No payments, accounts or email sending.

## R7 — Routing and deployment

- **AC-7.1** `/p/<token>` serves the SPA in dev (Vite's fallback) and on Vercel (a rewrite in
  `vercel.json`, with `X-Robots-Tag: noindex`); `/api/proposals*` reaches Express in dev through the
  existing `/api` proxy. No router dependency.
- **AC-7.2** The new Prisma model and column need `npm run db:push` on every real database — stated
  in the README and here.

## Out of scope

Payments and deposits collection, accounts and auth, email/SMS sending, legal e-signatures, change
orders on an accepted proposal (v2 of an accepted job), re-running the engine for an option that is
not the current design ("Load option into the canvas"), hosting the Express API on Vercel.
