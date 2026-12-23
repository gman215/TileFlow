# 033 — Undo everywhere, and reopening on the work: design

## History — `store/history.ts`

A step holds what the design is: `room, plan, wallRuns, mix, tileConfig, alignment, optimizationConfig, finishes`.

**Recorded round the action, not inside it.** `STEPS` lists every store action that edits the design; the store
wraps them once. The outermost call takes the design before, runs, and records it if the design differs after.
- Nested actions (an anchor that also sets the alignment) are one step with no bookkeeping.
- An action that changed nothing, or was refused, leaves no step and keeps the redo trail.
- The setters themselves lose their `pushHistory` calls, so a new one needs one line in the list; a test fails for an action in no list.

Comparison is by reference, then by JSON for a part that differs by reference. It runs once per action, not per frame.

**Merging.** An action may have a key (`tile-size`, `feature:<id>:x,y`). Calls with the same key are one step while
the user's focus and pointer stay put: a counter goes up on every `pointerdown`, `click` and `focusin`. No time limit: a
slider held still for five seconds is still one slide, and two quick clicks are two steps. It merges only into the step
it opened, and only while that is the newest one, so undo, redo and a project load end it by themselves. Without a
browser nothing merges. Back at the value it started from, the step goes away.

**Canvas drags** keep `beginVertexDrag` / `endVertexDrag`: the design is noted at the start and recorded at the end.
Undo waits until the drag is over.

**`asOneStep(fn, key?)`** for what is one press but several actions: a set-out card, a sketch, and an assistant message
(one key per message, over its round trips). "Undo AI change" is itself a step, so Ctrl+Z brings the AI's change back.

## What is in, what is not

| | | Why |
|---|---|---|
| Tile and grout colours, photos | in | Picking one is a design edit, and the easiest to regret. Changes 019's "never undone". Photos are shared by reference and at most 50 steps are held. |
| Box size, attic stock, thickness, notch, overage, "count the floor" | out | Facts about buying, kept by product. A tile brought back by undo finds its own again. |
| Prices, proposal options | out | An offer made is not a drawing edit. |
| Units, look, view, sheen, labels, project name | out | Not the design. |
| Tiles nudged by hand | out | Not saved; they go with each new layout and have their own Reset. |

## Undo shows what it did

One history serves the floor and the walls, so undo can change the one not on screen, which looks like a dead button. This is
the reason to move the view: only if nothing on screen changed, and only to what did. A colour also turns the
Finish look on, as picking one does.

## Between projects

`loadTemplate` and `startEmptyPlan` start with an empty history, and drop `aiSnapshot`, `shapeProposal` and nudges, which
could put the last project's room into the new one. This drops 030's "undo after an example brings the old drawing
back": the old project is in Projects, whole. If it was only the untouched starting room there was nothing to bring back.
"Save a copy" keeps the history: it is the same drawing going on under a new name, and the original is not touched by it.

## Buttons and keys

- `Canvas/UndoRedo.tsx`: the pair, for the wall view's header and the floor's 3D bar; in the phone's bottom bar through the shell's slot.
- `useUndoKeys()` in `CanvasStage` replaces the two copies in the canvases, so the 3D floor has the keys too. In a control
  with no text undo (slider, list, tick box, a size field with nothing typed) they are the project's.

## Size fields

`DimensionField` commits only when its text was changed. Leaving a field used to write its rounded text back: an empty
step, or a real change of a fraction of a millimetre.

## The view a project opens on — `offline/lastView.ts`

`localStorage`, one map by the project's id on this device (last 200, as 024's), `floor` or a run's id. Written in `keep()`, which
already runs after every change, before every switch and when the page is hidden, and knows whose view it is.

Not in the payload: the server would call the project changed. Not in 030's record either: writing it moves `rev`, which
another tab reads as an edit. If the map is lost, the rule of AC-3.2 stands in; it uses 029's `floorLeftOut`.
