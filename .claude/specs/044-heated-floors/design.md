# 044 — Heated floors: design

## Sources (makers' own documents, read 2026-12-25)

| # | Document |
|---|---|
| S | Schluter DITRA-HEAT Installation Handbook, 04/2023 — https://www.lowes.com/pdf/DITRA_HEAT_Installation_Handbook.pdf |
| W | Warmup DCM-PRO manual for NADCM-C heaters — https://www.warmup.com/wp-content/uploads/DCM-PRO-Fleece-backed-and-Peel-and-Stick-Installation-Manual.pdf |
| WM | Warmup membrane submittal, WSC-0403 — https://www.warmup.com/wp-content/uploads/WSC-1001_Submittal-sheet_Peel-and-Stick_DCMPRO.pdf |
| N | Nuheat Mesh data sheet, H59982, 2504 — https://www.nuheat.com/docs/default-source/2017-products-files/mesh/NUHEAT-DS-H59982-Mesh-EN.pdf |
| NI | Nuheat Mesh instructions, H59872 — https://www.nuheat.com/docs/default-source/nvent-documents/mesh/nuheat-im-h59872-meshinstallation-ml.pdf |
| Y | WarmlyYours TempZone manual and sell sheet 30053-D — https://www.warmlyyours.com/publications/TEMPZONE-FLEX-ROLL-TWIN-INSTALL-MANUAL.pdf, https://www.warmlyyours.com/en-CA/publications/TEMPZONE-SELL-SHEET-30053-D.pdf |
| WS | Warmup Sticky Mat manual, 01/2015 — https://www.hvacquick.com/catalog_files/Warmup_Mat_IOM.pdf |

| Figure used | From |
|---|---|
| Cable sizes, areas, watts, 120 and 240 V: DHE HK, 3-stud and alternating 3-2 | S p. 28 |
| Cable sizes, areas, watts, 120 and 240 V: NADCM-C at 3, 3-4 and 4 pegs | W p. 22; watts in its reference table |
| Mesh sizes, areas, roll sizes, watts, 120 V only | N p. 3 |
| "Select the Mesh kit that is no larger than the heated area"; the area leaves out cabinets, toilets, tubs | N p. 2 |
| "The heating cable CANNOT be cut to fit"; never cut or shorten | S p. 22, W p. 8, NI, Y, WS |
| Spacing: 3 studs = 3.6 in (91 mm); alternating 3-2; "a repeating 2 stud spacing or narrower shall not be used" | S p. 20 |
| Clearance: 2 in (50 mm) from walls, partitions and fixed cabinets | S p. 20; W p. 8; N p. 3 (2 in border) |
| 4 in (100 mm) from the edge of a drain; 7 in (180 mm) from the centre of a toilet drain; 8 in from heat sources, 4 in from vents | S p. 20 |
| 4 in from the toilet's wax ring | Y |
| Never under vanities with no air space, tubs, cabinets, islands, appliances, closets | S p. 21; W, WS, Y the same |
| Thermostat: total under 15 A; "a maximum of two heating cables per thermostat … is recommended" | S pp. 13, 22; 15 A in W, Y, WS |
| Two sensors "must be installed", one a spare; two are in each cable's box | S pp. 21, 28 |
| A sensor comes with the thermostat | Nuheat (mat instructions), Y (controls), WS (3iE) |
| A second sensor as a backup is a choice | Y, NI |
| Shower: KERDI over the cable, the inspector accepts it, no splice in the shower, its own cable | S p. 13 |
| Shower: "Use a separate cable for the shower area"; waterproofing over it | W pp. 7, 28 |
| Shower: Mesh is for wet locations; its own kit for the shower | NI, N p. 2 |
| Membrane bed: 50 lb per 100 ft²; tile on it: 50 lb per 30–40 ft² (1/2 × 1/2), 40–50 (1/4 × 3/8) | S p. 25; the Nuheat membrane's instructions say the same |
| Mesh is covered with at least 1/4 in of latex-modified thinset | NI |
| Movement joints with heating cable: 12–16 ft (3.7–4.9 m) each way, against 16–20 without | S p. 14 |
| Membrane packs: roll 134.5 ft² (DH512M), sheet 8.4 ft² (DH5MA) | Schluter's DITRA-HEAT data sheet, https://assets.schluter.com/asset/570120892212/document_i7jhe9f4912bp0afn39b9va25q/Ditra-Heat%20Data%20Sheet.pdf (read as a search extract; its 2017 handbook has the sheet at 8.6) |
| Membrane packs: roll 150 ft², box of 10 sheets 71.8 ft² | WM |

**Left out for want of a table:** a cut-and-turn mat at 240 V, WarmlyYours' sizes, Warmup's 2-3 peg spacing (its
whole-system listing covers 3, 3-4 and 4 pegs only). These can be typed in as "my own". **Nuheat's Standard Mats** are
rigid rectangles: they would have to fit by shape, not by area, so they are not offered.
Warmup's spacing is shown in pegs only: the inch fractions did not survive the PDF's text.
TCNA EJ171's text for heated floors was not found, so it is not cited; S is.

**Ours, not a maker's:** the areas here are the floor inside the clearance, which is a little less than some makers
measure, so a size errs small; at most two cables or mats in a part of the floor (S's advice for one thermostat), more
only where two of the largest cannot fill it; the narrowest strip worth heating is one cable spacing; the membrane goes
under the whole tiled floor, to keep it level; the drain's 4 in is taken from its grate.

## Data — `heat` on `Room` and `PlanRoom`, optional

`{ on, system, volts, spacing?, clearance?, keepOuts?, shower?, one?, spare?, sizes? }`. Keep-outs are
`{ kind, x, y, width, height }`, in room space on a `Room` and in plan space on a `PlanRoom` (as a rug is).

The single room has no column for it, so it is saved in `Project.mix`, as 041's baseboard is, and lives on `room` in the
store. A plan room's is in the plan. `curbTile` was no model for this: it goes when its shower goes.

## Engine — `packages/geometry/src/heat/`

- **zone.ts** One strip an edge, `d` deep and run on to the mitre at a corner that sticks in, taken off one at a time
  with `polygon-clipping` (many at once make it fail or crawl on a curved wall), then the keep-outs grown by `d`. What
  overlaps comes off once. Then an
  opening by half a spacing drops the strips too narrow for a run. The result is a list of parts that do not join.
- **fit.ts** for each part: the largest total of whole sizes that does not exceed it, the fewest pieces on a tie.
  A mesh counts as the larger of its stated area and its roll's own size.
- **systems.ts** the tables. **needs.ts** what the job buys.

Thermostats are counted by packing whole cables under 15 A, room by room, and two at most on one with Schluter (S p. 22):
a cable is never split between two.

## Setting materials

| Item | On a heated floor |
|---|---|
| Backer board | Kept as ticked: mats go on it. With a cable's membrane its line says that the membrane goes on the subfloor itself, so the board may not be needed. |
| Uncoupling membrane | Counted with cable, whole rolls and sheets: the whole tiled floor of the room and 040's 10 % for cutting (ours). None with mats. |
| Waterproofing | Kept as ticked. The heating's membrane is not counted as waterproofing: its seams would have to be sealed. The line says it goes over the heating. |
| Primer | The same: one coat on the subfloor. |
| Spacers, clips | The same. |
| Sealant | Perimeter the same. Field joints at 12 ft or less, unless the user chose an exposure. |
| Trim | The same length. |
| Thinset | More: with cable, the bed under the membrane and the filling of its studs; with a mat, the 1/4 in over it on the whole floor. In the one thinset line. |
| Grout | The same. |

**Extra thinset with cable** `1/100 + (1/30 − 1/38)` bag a ft²: S's bed, and what S's 1/2 in notch needs over the app's own.
**With a mat** 1/4 in over the floor, taken at 25 ft² a bag, the app's rate for its deepest notch: ours.

**My prices.** A heating cable, mat or thermostat there is bought by area and rounded up, which is what must not happen.
With heating on, the engine's line is used instead, in the list and in the filled prices.

## Surfaces it is not

Heating is not tile: it is not in `captureSurfaces`, changes no count, and is not in an option's fingerprint. As 040's
items, it is counted for an option only while its rooms are as they were.

## What the version before (be79d56) does with a project saved here

| | Single room | Floor plan |
|---|---|---|
| Opened on the device | Opens, without the heating | Opens; the heating is not shown but stays in the plan |
| Saved again there | The heating is gone | On the device it is kept; the server drops it |
| Imported from a file | Refused: "mix: Unrecognized key(s) in object: 'heat'" | Opens, without the heating |
| Sent to an old server | Refused, for the same reason | Saved, without the heating |

The single room is as 041's baseboard was, which is in the same place. Checked by running the old code on files saved here.

## On the sheet

The heating has a page of its own, as the baseboard has: beside the drawing it pushed the order off the page.

## Found on the way

- Undo cleared the tile layout when only the heating had changed, and the worker, which is given the room without it, never
  laid it again. Both now compare the same room (`unheated`).
- The heat is drawn under the room's handles and the plan's walls: over them, a vanity against a wall took their drags.
- **Known limit:** the zone of a much curved outline is slow, about 0.2 s at 40 corners and 1 s at 100, on the main thread, once per change.
