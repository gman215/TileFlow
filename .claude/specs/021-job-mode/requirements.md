# 021 — Job Mode · Requirements

**Status:** Complete — verified 2026-12-11 (see tasks.md)
**Depends on:** 012-installer-output (cut list, start lines, set-out sheet), 014-wall-tiling (wall-run
cut lists, plumb lines, ledger), 013-patterns-and-shapes (every pattern the marks must handle)

## Purpose

TileFlow's installer output (012, 014) is built for a desk and a printer. The installer works at the
saw and on the floor, with a phone. Three things are missing there
([IMPROVEMENT-PLAN](../IMPROVEMENT-PLAN.md), COMPETITIVE-ANALYSIS):

1. **Which cuts are done?** TilePlan sells cut lists "ready for the job site" with no way to tick
   them off; users of woodworking cut-list apps (Offcuts, CutList Plus Viewer) ask for and praise
   check-off. No tile app has it.
2. **Where does this cut go?** The letters are on the plan, but the plan is a desk view.
3. **Where are the joints?** A tiler marks a tape or a story pole with every grout joint from the
   start line, so the layout can be checked and the last row known before a tile is set
   ([TileLetter on story poles](https://www.tileletter.com/?p=13610)). Today they work it out by
   hand from tile + grout, which accumulates error.

Every figure comes from the engine (Constitution I). No model call is added.

---

## R1 — A tick-off cut list (job view)

**WHEN** the installer opens Job mode
**THE SYSTEM SHALL** show the layout's cut list full-screen, one big row per lettered cut group, and
let each piece be ticked off as cut.

- **AC-1.1** The view covers the app, works at 390 px wide (a phone) and on tablets and desktops —
  it is responsive with Tailwind breakpoints even though the rest of the app is not yet (018).
  High contrast: dark text on white, no translucent chrome; what is read at arm's length (sizes,
  counts, distances, buttons) ≥ 16 px, secondary labels ≥ 13 px. The desk app behind it is taken
  out of layout while it is open, so a phone browser cannot widen the page past the screen.
- **AC-1.2** One row per cut group, in the cut list's order: the letter, the size as marked on the
  tile (`cutLength` — whole mm or 1/16 in), the kind (with the notch for an L), the colour in a
  checkerboard, and "3 of 5 cut". Every tap target is at least 48 × 48 px.
- **AC-1.3** Tapping a row's **+1** ticks one more piece of that group cut; a **−1** control undoes
  one (a mis-tap at the saw must be undoable); **All** marks the group done. A group never goes below
  0 or above its count. A finished row reads as done (struck, ✓) and stays in place.
- **AC-1.4** Overall progress at the top: "23 / 41 cut", with a bar, and the same in the page title
  area for a screen reader (`aria-live="polite"`).
- **AC-1.5** Ticks persist in the browser per project (saved id, else the unsaved project's name),
  per scope (the single floor, a plan room, a wall run) and per unit system (switching units regroups
  to 1 mm or 1/16 in, so letters can change; switching back restores the ticks). They survive a
  reload, a recompute that produces the same cut list, and leaving and re-entering Job mode.
- **AC-1.6** Ticks are bound to the cut list they were made on (a signature of every group's letter,
  kind, colour, size, notch and count). **WHEN** the cut list differs from the one the ticks were made
  on **THE SYSTEM SHALL** show no ticks, say "These ticks are for an older layout", and offer
  **Clear and start again**; ticks are never silently re-assigned to different cuts. While the layout
  is recomputing, ticking is disabled.
- **AC-1.7** **Reset** clears every tick for the scope after a confirmation.
- **AC-1.8** A wall run's Job mode lists its cut groups (with the walls each is on) and its drilled
  holes as rows of their own (count 1 each), ticked the same way.

## R2 — Locate a cut

**WHEN** the installer taps a row (not its +1/−1)
**THE SYSTEM SHALL** show where that group's pieces go.

- **AC-2.1** A thumbnail of the plan (or the unfolded wall run) draws the outline and every tile,
  with that letter's pieces filled in a strong colour and lettered at the cut list's own label point
  (`labelAt`), everything else pale. It fits the width of a 390 px screen.
- **AC-2.2** The thumbnail is drawn from the same pieces the row counts — the highlighted pieces are
  exactly the group's pieces (count equals the row's count).
- **AC-2.3** Tapping the row again, or another row, closes it / moves it. On a wide screen the
  thumbnail sits beside the list instead of under the row.

## R3 — Running measurements (story pole)

**WHEN** the installer opens the **Marks** tab
**THE SYSTEM SHALL** list, for each start line, the distance from that line, and from the walls on
both sides, to every grout joint across the room or wall.

- **AC-3.1** The engine computes the marks (`jointMarks`, pure, unit-tested) from the tiles it
  actually placed and the same `SetOut` the set-out sheet prints — not from a pitch formula — so a
  mark and the sheet's start-line distance always agree. Distances are exact; only the display
  rounds (whole mm, or feet-inches to 1/16 in).
- **AC-3.2** A joint is a grout-joint centre parallel to the line, strictly between the walls.
  For grid, checkerboard, the row joints of offset bonds, and basketweave block lines, every listed
  joint is continuous (no tile crosses it anywhere); basketweave's joints inside blocks are counted
  and said not to be listed.
- **AC-3.3** The cross joints of an offset bond (½, ⅓, ¼) are not continuous. They are listed only
  for one named course — the course along the other start line, on a named side — and the view says
  each course is shifted; they are never presented as room-wide lines.
- **AC-3.4** For a 45° diagonal the marks are given along the pattern's own axes (square to the
  start line, which is at 45° to the walls), and the view says so.
- **AC-3.5** Herringbone and hexagon have no straight joint: the engine returns no marks and a
  reason, and the view states that running measurements are not available for the pattern.
- **AC-3.6** A wall run gives, per wall: course heights from the floor and from the ledger (when
  there is one), for patterns with level joints (`coursesOf`); and vertical joints from the wall's
  plumb line and from its left and right edges. Patterns without them say so per direction.
- **AC-3.7** Each list marks the start line itself (distance 0) and is ordered from one wall to the
  other, so it reads like a tape.

## R4 — The phone sheet

**WHEN** the installer opens the **Sheet** tab
**THE SYSTEM SHALL** show the set-out essentials in one high-contrast column readable on a phone.

- **AC-4.1** Settings (tile, grout, pattern, set out from), start lines with their distances from
  the walls (the same `setOutLines` / `runSetOut` figures as the printed sheet), the order (tiles,
  colours, boxes when known), and the cut list (letter, size, kind, count).
- **AC-4.2** Printing is unchanged: the set-out sheet (012/014) prints exactly as before.

## R5 — Getting in and out

- **AC-5.1** A **Job** button on the floor's stats card and on a wall run's card opens Job mode for
  that layout (in a floor plan, the active room). It is disabled with a reason while there is no
  layout.
- **AC-5.2** **Exit** (top bar, ≥ 48 px) and **Esc** close it; while it is open the app's
  single-key shortcuts do not fire underneath it. Every control is reachable by keyboard (Tab,
  Enter/Space) and has an accessible name.
- **AC-5.3** Job mode works with `GEMINI_API_KEY` unset and on slow 3G: it makes no request of its
  own (a web font the app already links may still be fetching; text shows in the fallback face).

## R6 — Nothing else regresses

- **AC-6.1** The engine's layout, counts, cut list and set-out lines are unchanged; the marks are a
  pure function of a `LayoutResult` and its `SetOut`.
- **AC-6.2** No AI request changes shape and no prompt changes version. No new client dependency.

## Out of scope

- Saving ticks with the project in the database (they are per browser; see design — Decisions).
- A crew share link into Job mode (IMPROVEMENT-PLAN, parked).
- Switching rooms or runs from inside Job mode (exit and pick another).
- Making the rest of the app responsive (018).
