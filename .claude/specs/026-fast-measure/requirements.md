# 026 — Fast Measure · Requirements

**Status:** Complete except T8 (live AI read — no key configured here) — 2026-12-13
**Depends on:** 002 (photo → room, its client downscale and error mapping), 018 (keypad, feet-inch
entry, `nextLengthField`), 023 (guided step 2) — all on `main` at `7d28fe0`.
**Gemini capability:** vision (`modelFor('vision')`), one new structured route.

## Purpose

*Measuring the room by typing every size is the slowest part of using the app.* On site an
installer already sketches the room on paper and writes the sizes on it. This spec lets them
photograph that sketch and get the sizes read back as editable fields, checked by the engine; and
it makes the hand entry it falls back to quicker — above all for an L-shaped room, which today
means drawing corners on the canvas and then retyping every wall.

Scope: one room. The existing plan reading (002) also reads one room per image, so floor plans
from a sketch are out of scope (nothing to reuse). A wall run from a sketch is out of scope.

## R1 — Read the sizes off a sketch photo

**WHEN** the user picks **Measure from a sketch photo** and chooses or takes a photo
**THE SYSTEM SHALL** send it (downscaled, as 002 does) to `POST /api/ai/room-from-sketch` and
show what was read for confirmation — never apply it on arrival.

- **AC-1.1** The route uses a new versioned prompt `ROOM_FROM_SKETCH_V1` in `api/_lib/prompts.ts`
  and a JSON-schema / Zod pair in `api/_lib/schemas.ts`, with compile-time checks against the DTO
  in `api/_lib/types.ts` (Constitution VI).
- **AC-1.2** The model returns the walls in order round the room (clockwise, starting at the top
  left corner going right), each as a **direction** (`right`, `down`, `left`, `up`, or `angled`),
  the **label exactly as written** (or `null` when the wall has no number), and an **unsure** flag;
  plus whether the image is a dimensioned sketch, the units written, a confidence and a one-line
  note. It returns no millimetres, areas or totals.
- **AC-1.3** The output is validated with Zod: 3–24 walls, labels ≤ 24 characters on one line,
  notes ≤ 300 characters. Output that fails is a 502 `upstream` and nothing changes (Constitution
  II). The request body is the 002 body (image, mime type, units, optional note) with the same
  size limits, rate limit and daily budget.
- **AC-1.4** When the budget is spent or the provider refuses, the route returns a labelled demo
  sketch (an L-shaped room) that passes its own schema (Constitution VII).
- **AC-1.5** An image that is not a dimensioned sketch (`isSketch: false`) shows the model's note
  and offers manual entry; no fields are offered.

## R2 — Confirm what was read, checked by the engine

**WHEN** a sketch reading arrives
**THE SYSTEM SHALL** show the photo beside one editable length field per wall and apply nothing
until the user confirms.

- **AC-2.1** Each label is parsed on the client by the app's own length parser, extended for how
  sizes are written by hand (`12'6"`, `12' - 6 1/2"`, `12-6`, `3.6m`, `3,6 m`, `360 cm`, `3600`).
  A label that does not parse, or whose unit had to be assumed, is flagged on its field.
- **AC-2.2** Walls the model was unsure of are flagged ("check this — hard to read").
- **AC-2.3** The engine checks the outline closes: along each axis the walls going right must sum
  to the walls going left, and down to up, within 1/8 in (3 mm). When they do not, both totals are
  shown in the user's units and the walls on that axis are flagged. The check re-runs as the user
  edits a field.
- **AC-2.4** A wall with no number is filled in by the engine when it is the only unknown on its
  axis, and marked "worked out from the other walls". Two or more unknowns on an axis are flagged
  as needing a length.
- **AC-2.5** **Use these sizes** is enabled only when every wall has a length, the outline closes,
  and the engine's `validateShape` finds no problem. Four walls that form a rectangle set the room
  width and depth; anything else becomes the room outline through `setRoomShape` (one undo step).
  Area, perimeter and wall count shown before confirming come from `summarizeShape`.
- **AC-2.6** A sketch with an angled wall cannot be built from lengths alone: the screen says so
  and offers the plan reader (002) or drawing by hand.
- **AC-2.7** **Discard** returns to the room as it was; leaving the panel aborts a request in
  flight, with no state set afterwards.

## R3 — No key, offline, failures

- **AC-3.1** **WHEN** `/api/ai/health` says AI is not configured, or the device is offline,
  **THE SYSTEM SHALL** still show the sketch option, with one sentence saying it needs the AI
  connection and a **Type the sizes instead** button that puts the cursor (or keypad) in the
  width field. Nothing else changes.
- **AC-3.2** Every failure (rate limit, upstream, too large, network, not an image) shows a plain
  message from 002's mapping and leaves the room unchanged; no spinner remains.

## R4 — Quicker hand entry on site

- **AC-4.1** **Walk the walls** (in Room shape): enter each wall's length on the keypad, then
  **Turn left** or **Turn right** to go on to the next wall (the turn keys replace Next and commit
  the length). A small live drawing shows the walk. **Close it** asks the engine to add the closing
  wall or two and builds the room; when the walk cannot close (crosses itself, the turn points
  away from the start) it says why and changes nothing.
- **AC-4.2** The walk starts along the top wall going right, so a room walked clockwise uses
  Turn right at every outside corner. A walk walked anticlockwise is accepted too.
- **AC-4.3** On a touch screen, choosing **Tile one room** (Start card or step 1) opens the keypad
  on the width field, so the first size is the next tap.
- **AC-4.4** Taps are counted before and after on a phone for "5 ft 3 1/2 in × 8 ft 0 in" and for
  a 12 × 10 ft L-shaped kitchen with a 5 × 4 ft notch, and recorded in `tasks.md`. Nothing is built
  that does not reduce taps or errors.

## R5 — Guided step 2

- **AC-5.1** The room step (guided step 2, and the Room panel in "all controls") shows **Measure
  from a sketch photo** as a plain button directly under the size fields, and **Walk the walls**
  is in the shape controls; the step's sentence mentions the photo.

## Non-goals

Floor plans and wall runs from a sketch; reading cut-outs (islands) from a sketch; angled walls
from lengths; storing the photo.
