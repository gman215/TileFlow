# 044 — Heated floors: requirements

*2026-12-25. Electric floor heating under a tiled floor: where it can go, how much fits, what to buy.*

**Why.** Heating mats and cable cannot be cut. Bought by the room's area they do not fit; the size has to come from the
floor that is left after the tub, the vanity and the makers' clearances. The app knows that floor.

## R1 — A floor can have heating

- **AC-1.1** The single room and each floor-plan room has a heating switch, off until asked for. Off keeps the settings.
- **AC-1.2** THE user SHALL choose a system: loose cable in an uncoupling membrane (two makers' sizes), a mat on mesh, or
  their own cable or mat, by the area and watts printed on the box; and 120 or 240 V where the maker has both.
- **AC-1.3** THE user SHALL mark what the heat stays clear of (vanity, toilet, tub, island, other): rectangles, dragged on
  the drawing or placed and sized by typing.
- **AC-1.4** Electric only. The panel says that water heating is not covered.
- **AC-1.5** Each edit is one undo step. Heating and keep-outs survive outline edits, conversion to a plan, save, reopen,
  export and import, and never leak into the next project.

## R2 — Where the heat can go

- **AC-2.1** The heatable floor is the outline less its cut-outs, benches, curbs, keep-outs, and the maker's clearance from
  each. What overlaps is taken off once.
- **AC-2.2** A part too narrow for one run of cable is left out. Parts that do not join are fitted apart: a cable or mat
  cannot pass between them.
- **AC-2.3** A sloped shower floor is left out by default, and the app says so. WHERE the maker's document covers a shower
  THE user SHALL be able to include it, with the maker's conditions shown.

## R3 — What fits

- **AC-3.1** THE engine SHALL pick the sizes that add up to the most without going over the heatable floor: never cut, no
  waste, never rounded up. It shows the heated area, and what stays unheated.
- **AC-3.2** IF nothing fits THEN the app says so and nothing is ordered.
- **AC-3.3** For cable, the spacing decides what a cable covers.
- **AC-3.4** Watts, and amps at the chosen voltage, are shown for the electrician. The app sizes no circuit or breaker and
  claims no safety or compliance: a licensed electrician and the maker's instructions decide.

## R4 — What to buy

- **AC-4.1** Cables or mats, thermostats, floor sensors (when they do not come in a box already counted; a spare as an
  option) and the membrane the cable needs, by the path 040's items take: Materials, supplier order, print, prices, brief,
  estimate.
- **AC-4.2** The extra thinset is in the thinset, rounded once with the tile's.
- **AC-4.3** Movement joints of a heated floor are at the closer spacing, on the drawing and in the sealant.
- **AC-4.4** No new key or value in the proposal, price list or AI schemas.

## R5 — It shows

- **AC-5.1** The heated zone, keep-outs and clearance are on the floor drawing and the printed sheet; Job mode has a line.
- **AC-5.2** The app says it shows the zone, not the cable's route.

## R6 — Nothing else changes

- **AC-6.1** A job with no heating has the counts, layouts, materials, saved data and fingerprint it had.
- **AC-6.2** Baseboards, borders, rugs and mosaics are the same with and without heating.

## Out of scope

Water heating, walls and benches, rigid made-to-measure mats, insulation boards, power modules, cable routes, heat loss.
