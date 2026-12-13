# 026 — Fast Measure · Design

## Shape of the change

```
packages/geometry/src/shape/runs.ts          (pure, tested — one closure check for both paths)
  outlineFromRuns(runs, tol)  runs = [{ dir: right|down|left|up, length: mm | null }]
     → per-axis status (closed | solved | mismatch | underdetermined), solved lengths,
       which were inferred, polygon (or null + reason), validateShape issues
  closeRuns(runs, nextDir)    → runs + the one or two unknown closing walls
  turn(dir, 'left'|'right')

api/ai/room-from-sketch.ts   POST — 002's body, ROOM_FROM_SKETCH_V1, ROOM_FROM_SKETCH pair,
                             DEMO_SKETCH on budget / provider-exhausted
api/_lib/{prompts,schemas,types}.ts   + prompt, pair, DTO (compile-time mirror checks)

client/src/utils/sketch.ts   parseWrittenLength(label, system)  → { mm, assumed }
                             reviewSketch(rows)  → engine result + per-row flags + apply plan
client/src/api/ai.ts         ai.roomFromSketch()
client/src/components/AI/SketchUpload.tsx   photo picker → confirm screen (local state)
client/src/components/Controls/RoomPanel.tsx  "Measure from a sketch photo" under W × H
client/src/components/Controls/WallWalk.tsx   "Walk the walls" (used by ShapePanel)
client/src/components/Keypad/LengthKeypad.tsx field.actions (Turn left / Turn right) replace Next
```

## Decisions

**D1 — The model reads text and directions; the engine builds the room.** 002 asks for
coordinates in millimetres, which makes the model do the scaling. A sketch already has the sizes
written on it, so here the model only transcribes: which way each wall goes and the label as
written. The client parses the label with `measurements.ts` (extended, not forked) and the engine
walks the walls, solves at most one missing length per axis, and checks the opposite sides agree.
Every number on the confirm screen is either the user's own (edited) field or an engine figure —
the model's arithmetic never reaches the room (Constitution I). A new route, not an extension of
`room-from-image`: the output contract differs, and a new constant is what Constitution VI asks for.

**D2 — One closure check.** `outlineFromRuns` serves the sketch confirm screen and Walk the walls.
Tolerance 3 mm (≈ 1/8 in): within it the last wall on that axis absorbs the gap so the outline is
exactly square; beyond it the axis is a mismatch and nothing is built. Consecutive walls in
opposite directions are rejected (the walk doubles back); the built outline goes through
`validateShape`, so a crossing walk is refused with the engine's own message.

**D3 — Labels as written.** `parseWrittenLength` normalises hand forms (`′ ″ ’ ”`, `12'-6"`,
`12-6`, decimal commas, `cm`/`mm`/`m`) to what `parseDisplayToMM` reads. A bare number takes a
unit by a stated rule and is flagged *assumed*: imperial → feet; metric → mm when ≥ 100, metres
when it has a decimal point or is < 30, otherwise unparsed. Results outside 100 mm – 100 m are
rejected (100 m is the save endpoint's room limit).

**D4 — Confirm state is local.** `SketchUpload` keeps the reading, the edited fields and the
object URL of the photo in component state; nothing is added to `tileFlowStore` (022/024/025 edit
it). Apply: four walls forming a rectangle → `setRoomShape(undefined)` (one undo entry) then
width/height; otherwise `setRoomShape(normalized polygon)`. The fields are `DimensionField`s, so
the keypad, laser meter and rounding all work in them for free.

**D5 — Degrading.** `useAiAvailability` decides; the button stays visible with the reason and a
"Type the sizes instead" button that focuses the W field (on touch that opens the keypad). The
request is user-initiated, aborted on unmount, and errors are 002's `messageFor` mapping
(exported, not copied).

**D6 — Walk the walls on the keypad.** The keypad's field gains optional `actions` (label +
handler) shown instead of Next; Walk the walls passes **Turn left** / **Turn right**, each of
which commits the length field and starts the next wall. A small SVG draws the walk so far.
**Close it** = `closeRuns` + `outlineFromRuns` → `setRoomShape`. The resulting outline lands in
the existing wall table, where the keypad's Next already walks the walls for corrections.

**D7 — Keypad straight away.** `StartChoices.oneRoom` already focuses the first input on desktop;
the selector only found inputs in the desktop `aside`. It now finds the W field in any shell
(`[data-room-width]`), so on a phone the keypad opens on it.

## Tap counts (AC-4.4) — counted from "step 2 is on screen" (phone, imperial)

Measured in the browser (T0, T6, T7): rectangle 10 → 9 taps; L-shaped kitchen 30 (plus a
careful finger drawing and a scroll to the wall table) → 15. See the table in `tasks.md`.
