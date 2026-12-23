# 031 — Borders, rugs and showers on floor-plan rooms

**Status:** in progress · **Phase:** F · Builds on 008 (plan), 016 (shower floors), 017 (borders and rugs), 029 (materials)

A single-room floor can have a border, a rug and a sloped shower pan. A room in a floor plan can have none of
them, and "Convert to floor plan" drops the ones the room had. This spec gives plan rooms the same three
features, laid by the same engine and counted in the same places.

Constitution #1 applies: every figure is the engine's. No AI feature changes.

## R1 — Border and rug on a plan room

- WHEN a plan room is active and not blocked, THE SYSTEM SHALL offer the same border, rug and frame settings as a single room, kept per room.
- WHEN a room has a border or rug, THE SYSTEM SHALL draw it on the plan whether or not that room is active.
- THE SYSTEM SHALL count border, rug and frame tiles in the cut list, tile and box counts, proposal options, supplier order, My prices, materials, set-out sheet, Job mode's order, and both 3D views.
- The same floor as a single room and as a plan room SHALL give the same tiles, cuts, order and materials.
- WHEN a border room has a doorway, THE SYSTEM SHALL run the border straight across it along the wall line and tile the doorway beyond it with the field.
- WHEN an edit leaves a room too small for its border, THE SYSTEM SHALL leave the border out of the count and say so on that room.

## R2 — Shower floor on a plan room

- WHEN a plan room is active, THE SYSTEM SHALL offer the shower settings of 016: drain, slope, curb, grate set-out, checks.
- The slope, fold cuts, curb, joints, checks, sheet and 3D SHALL match the same room as a single floor.
- WHEN a wall moves, THE SYSTEM SHALL keep the curb and the linear drain on that wall.
- WHEN the wall a curb or drain was on can no longer be found, THE SYSTEM SHALL flag it on the room, in the checks and on the sheet, and SHALL NOT move it to another wall or treat the pan as curbless.
- WHEN a shower room has a doorway, THE SYSTEM SHALL stop the pan at the wall face and say the doorway is not tiled.

## R3 — Pattern groups

- A room in a pattern group SHALL keep its border and rug, laid round by the shared pattern.
- A room in a group SHALL NOT have a shower; the system refuses either order of doing it and says why.

## R4 — Conversion

- WHEN a single room is converted to a plan, THE SYSTEM SHALL keep its border, rug, shower and set-out anchor, with unchanged counts.

## R5 — Storage and history

- The features SHALL live on the plan's rooms inside `Project.plan`; no new columns.
- Plans saved before this SHALL open unchanged. A malformed feature SHALL be dropped on load, never crash.
- The server SHALL accept and check the new fields, and SHALL NOT refuse a save because a referenced wall was deleted.
- One settings change SHALL be one undo step.

## Out of scope

Border or rug tiles in the sheet's drawing and in Job mode's cut rows (missing for a single room too); borders on
walls (032's area); the floor drawn beside a wall run (`WallRun3D`), which shows the field only.
