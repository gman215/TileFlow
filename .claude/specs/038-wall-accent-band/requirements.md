# 038 — Wall accent band: requirements

*2026-12-22. One horizontal band of another tile round all the walls of a run.*

**Why.** Showers and backsplashes often have a listello at a set height. 017's borders are for floors only, so such a
wall was ordered in the field tile alone, with none of the band and too much of the field.

## R1 — A run can have a band

- **AC-1.1** A run has a band switch, the band's tile (size, joint, pattern, colour, grout colour), 1–12 rows, and the
  height of its bottom edge above the panel bottom. Off keeps the settings.
- **AC-1.2** WHEN the band is switched on for the first time THE app SHALL start it on a joint of the field, so the
  course below is full, near 48 in / 1200 mm (the middle of a low wall), and clear of windows and niches where it can.
- **AC-1.3** WHILE the course below the band is cut THE app SHALL say how high it is and offer the nearest height that
  leaves it full, in one click. A pattern with no level joints is not offered it.
- **AC-1.4** Every one of these edits is one undo step; it is saved with the run, with no new column.

## R2 — The engine lays it

- **AC-2.1** The field is cut a field joint clear above and below; the field's own set-out does not move.
- **AC-2.2** The field above starts on a full course on the band; the bond, or the colours, carry on from below it.
- **AC-2.3** The band wraps and restarts at corners where the field does.
- **AC-2.4** Windows, niches, valves and doors cut the band and the field round it; a feature within one tile is drilled.
- **AC-2.5** Field + band + openings = the walls' area, in every case. The field's area takes in the two joints.
- **AC-2.6** IF a wall ends below the band's top THEN THE band SHALL be left off that wall and the app says so; off
  every wall, the run is laid as without one. No band is ever cut along its length.
- **AC-2.7** IF the band meets a niche THEN it stops at the opening, and the app says so.
- **AC-2.8** A run without a band, or with it off, has the counts, cuts, ticks, option and fingerprint it had.

## R3 — It counts everywhere

- **AC-3.1** The band is a product of its own in the run's one resolver: run card, takeoff, boxes, sheets (035),
  materials (029), supplier order, prices, options and Job mode show the same numbers.
- **AC-3.2** Its cuts are b1, b2 …, in the cut list, CSV, sheet, Job mode and 3D, with ticks of their own.
- **AC-3.3** The set-out sheet and the phone sheet give the height of its bottom edge, from the ledger too if there is one.
- **AC-3.4** Adding or changing the band does not make a captured option out of date: no more or less is tiled.
- **AC-3.5** A proposal with a band has no key or value that the version before 038 refuses.

## R4 — It shows

- **AC-4.1** In the flat view, 3D, the sheet, and the proposal's pictures, in its own colour.
- **AC-4.2** The wall check names cuts at the band as such.
- **AC-4.3** It all works with no API key.

## Out of scope

More than one band; a band on some walls only; a vertical band; metal trims beside it; the band carried across a niche's
back; dragging it on the drawing; hexagon or herringbone bands. Panels are rectangles in this app, so no sloped tops.
