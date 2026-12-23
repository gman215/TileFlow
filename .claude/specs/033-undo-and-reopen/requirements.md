# 033 — Undo everywhere, and reopening on the work: requirements

*2026-12-22. Every design edit can be taken back, from the floor and from the walls; a project reopens on what it is for.*

**Why.** Undo covered outlines, plans and wall runs, but not a room's tile. The wall view had no undo button,
so on a phone or tablet a wall edit could not be undone at all. And a walls-only job (029 R4) reopened on a floor
nobody is tiling.

## What could be undone before 033

| Edit | Single room | Plan room | Wall run |
|---|---|---|---|
| Outline, corners, cut-outs, anchor, shower, walls, openings, framing | yes | yes | – |
| Walls, features, niches, ledger, run name | – | – | yes |
| Room W / L in the panel, dragging a rectangle's edge | **no** | – | – |
| Tile size, joint, pattern, angle, shuffle, orientation | **no** | **no** | yes |
| Alignment, fine-tune sliders | **no** | **no** | yes, dozens of steps per slide |
| Border and rug | **no** | yes | – |
| Room name | – | **no** | – |
| Tile and grout colour, tile photo | **no** | **no** | **no** |

"No" was worse than a missing step: undoing an *earlier* edit in a plan also took back the tile changes made
since, without saying so. Leaving a size field, even with nothing typed, made an empty step in the wall and plan panels.

## R1 — One step per action

- **AC-1.1** WHEN the user changes the design (every row above) THE SYSTEM SHALL add one undo step. Undo restores
  exactly the design before it; redo exactly the one after.
- **AC-1.2** A drag, a slide, arrow keys or typing in one field, and a colour picked in the browser's picker are one step each.
  So is one press that changes several settings (a set-out card, a sketch), and one assistant message.
- **AC-1.3** An action that changes nothing adds no step and keeps what can be redone.
- **AC-1.4** WHEN undo or redo changes only what is not on screen THE SYSTEM SHALL show it: the wall run or the floor.
- **AC-1.5** History never crosses from one project into another: opening, importing, a new project, an example. That
  includes "Undo AI change".
- **AC-1.6** At most 50 steps, as before.
- **AC-1.7** While an outline or a wall is being drawn, undo takes back its last corner and redo waits.
- **AC-1.8** Not in the history: view changes, units, project name, box sizes, order settings, prices, proposal, nudged tiles.

## R2 — Undo where the walls are

- **AC-2.1** The wall view (flat and 3D) and the floor in 3D have Undo and Redo buttons, ≥ 48 px on touch screens,
  greyed when there is nothing to do. On a phone they are in the bottom bar, where the floor has them.
- **AC-2.2** Ctrl/⌘+Z, Ctrl/⌘+Shift+Z and Ctrl/⌘+Y do the same in every view. Text being typed keeps the browser's own undo.
- **AC-2.3** They do nothing while Job mode, the sheet, the proposal or a dialog covers the design.

## R3 — Reopen on the work

- **AC-3.1** WHEN a project kept on this device is reopened (reload, Projects) THE SYSTEM SHALL show the floor or wall
  run it was left on.
- **AC-3.2** Otherwise (an import, another device, a run that is gone) a walls-only job opens on its walls, any other on the floor.
- **AC-3.3** The view is not part of the project: looking around never marks it as changed or unsynced.

## Out of scope

A history kept over a reload; a list of steps; undo of order, price or proposal entries; the guided step and camera of a project.
