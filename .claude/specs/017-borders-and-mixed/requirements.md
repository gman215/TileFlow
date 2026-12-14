# 017 — Borders & Mixed Materials · Requirements

**Status:** In progress (see tasks.md)
**Depends on:** 012 (cut list), 013 (patterns, the alignment rule, the 33 % rule), 015 (one order
resolver, per-pattern overage), 019/024 (tile looks, 3D floors), 023 (guided steps, set-out cards,
the check), 027 (My prices) — all merged at `603570a`.
**Gemini capability:** none new. The pattern enums the assistant may set gain the four new names
(Constitution II: still a fixed whitelist).

## Purpose

COMPETITIVE-ANALYSIS §3: borders, feature strips, rugs and several tile products in one room are a
common bathroom and entry need, and competitors lay chevron, windmill, Versailles and random plank.
013 deferred all four because each needs more than one tile size or shape in a room. This spec adds
them, a border band, a rug (inlay) with an optional frame, and counts each product on its own —
order, cut list, proposal — through one resolver.

**In scope:** chevron (30°, 45°, 60°), windmill (four rectangles round a square), Versailles (the
4-size French pattern), random plank (one plank length, seeded random stagger); one border band and
one rug per single-room floor; each with its own tile product.

**Out of scope (stated):** borders and rugs on floor-plan rooms, pattern groups and wall runs (the
new patterns themselves work there); more than one border or rug; a rotated rug; mixed plank
lengths; hopscotch ("pinwheel" with two squares — the user's pinwheel/windmill is built as the
windmill); boxes for Versailles / windmill sizes (sold as sets — ordered in pieces per size); per-
region overage overrides; a grout joint at a mitre (pieces meet on the mitre line).

---

## R1 — Four new patterns

- **AC-1.1 Chevron.** Parallelogram tiles whose ends are cut at the chevron angle (30°, 45° or 60°,
  default 45°), in columns of left- and right-hand tiles meeting in a V. Size = long edge × width.
  Left and right hands are counted, cut and ordered apart (a left piece is not cut from a right tile).
- **AC-1.2 Windmill.** Four rectangles round a square; the square's side is long − short − grout so
  the joints are even. When that is under 10 % of the long side the Tile step warns.
- **AC-1.3 Versailles.** The standard French set from one module *m* (the small square): m × m,
  m × 2m, 2m × 2m and 2m × 3m with grout (each side k·(m + g) − g), two of each square and one of
  each rectangle per repeat — the common 8 × 8 / 8 × 16 / 16 × 16 / 16 × 24 in set. The size field
  is one value, "Small square".
- **AC-1.4 Random plank.** Rows of one plank with a random stagger from a seed: the same seed gives
  the same floor; **Shuffle** picks a new one. Each row's joints are at least 6 in (152 mm) — or a
  third of the plank, if less — from the row before, and for planks over 18 in no more than a third
  of the plank (ANSI A108.02's 33 % rule).
- **AC-1.5** Each new pattern: unit-tested to cover a room exactly with grout 0 (tiles = area) and
  never overlap with grout; Least waste, Centre a tile and Centre a joint work (chevron's joint is
  the V's point); counts per size/hand; cut list; default overage from 015's table (15 % chevron,
  windmill, Versailles; 10 % random plank); drawn in 2D Cuts and Finish and in the 3D floor;
  saved and loaded; the assistant, server and estimate know the names.

## R2 — Border band

**WHEN** the user turns on **Border**
**THE SYSTEM SHALL** lay N rows (1–4) of a second tile, long side along the wall, round the room's
outline at a set distance in from the walls, and lay the field pattern inside it and outside it.

- **AC-2.1** Inputs: border tile size, rows, distance from the walls (0 = against the wall), corners
  **Mitred** or **Butt** (at a right-angle corner the longer wall's border runs through; other
  angles are mitred).
- **AC-2.2** The field stops one grout joint from the border on each side; the border's tiles are
  set out from the middle of each wall's run so its cuts match at both ends.
- **AC-2.3** Follows any drawn outline, including L-shapes; cut-outs cut it. A distance that does
  not fit the room (the band would cross itself) is refused with a plain message.

## R3 — Rug / inlay

**WHEN** the user turns on **Rug**
**THE SYSTEM SHALL** lay a rectangle inside the room with its own tile and pattern, centred on the
rug (Centre a tile or Centre a joint), optionally framed by N rows of a frame tile.

- **AC-3.1** Inputs: rug width and length, position (centred in the room by default, or a distance
  from the left and top walls), tile, pattern, set-out, and the optional frame (tile, rows).
- **AC-3.2** The field stops one grout joint from the rug (or its frame).

## R4 — Several tile products per room, one resolver

- **AC-4.1** Each part — field, border, rug, frame — is its own product (size, look from 019,
  price from 027's list where its size is there). A multi-size or handed field lists each size or
  hand.
- **AC-4.2** One function lists the room's product lines: placed, overage, order. The stats card,
  the sheet, the brief/estimate inputs and the proposal read it; each tile is counted once; each
  product carries its own overage (field: the room's buffer; border/frame: 10 % butt, 15 % mitred;
  rug: its pattern's default). Box counts use each product's own box size.
- **AC-4.3** The cut list shows a section per product with its own labels.
- **AC-4.4** A proposal option has one line per product; their areas add up to the room's area
  (no labour or material counted twice).

## R5 — UI

- **AC-5.1** The Tile panel (guided step 3 and Show all) shows the new patterns with small pictures
  drawn by the engine, a chevron angle choice, Shuffle for random plank, and a **Border & rug**
  section in plain words. Desktop sidebar, tablet drawer and phone sheet; touch targets ≥ 48 px.
- **AC-5.2** 023's set-out cards and the step 5 check keep working, for the field.

## R6 — Saved; nothing else regresses

- **AC-6.1** The pattern settings (angle, seed) and the border/rug are saved with the project and
  on this device; old projects load unchanged. **Needs `db:push`:** one nullable Json column,
  `Project.mix`.
- **AC-6.2** The nine existing patterns lay exactly the same tiles as before.
- **AC-6.3** Layout time stays within the existing budgets (plan-perf, the worker's candidate
  budget); a large room with small tiles and a border stays responsive.
