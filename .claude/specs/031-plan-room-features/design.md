# 031 — Design

## The seam

`toLayoutRoom(derived, planRoom)` attaches the features to the `Room` it returns. The worker, cards, checks, Job
mode and sheet already read `Room.mix` / `Room.shower`. Consumers read the resolved `Room`, never the raw plan room.
A room with neither gives a byte-identical `Room`, so nothing re-lays on opening an old plan.

## Decisions

1. **Points are in plan space** (rug x/y, drain `at`), like the 011 anchor and cut-outs. *Why:* room-local
   coordinates shift when the left or top wall moves; the drain and its anchor must stay together. A moved wall
   leaves the rug where it physically is.
2. **A shower's wall is `{ id, near }`**: the wall id plus the middle of the edge it was on. It resolves to the
   room edge that wall's face lies on (any overlap, not just the edge's midpoint); if there are several, the one
   nearest `near`; if the id is gone (halves merged, or this room kept the other half), the edge that still passes
   through `near`. Otherwise it is **lost**. `near` is refreshed on every plan edit.
   *Why not an index:* edges are re-derived in arbitrary order. *Why not the id alone:* splitting gives one half a
   new id, and one wall can bound a room twice.
3. **A lost wall resolves to index = edge count**, out of range, so 016's `bad-wall` flag fires. Never `null`
   (that means curbless, and passes), and not −1 (the save's `room.shower` would be refused).
4. **Border at a doorway follows the wall line.** `Room.wallLine` (the outline without doorway strips) is set only
   with a mix and a doorway. Following the strip instead would jog the band 2 in into the wall.
5. **A shower room gets no doorway strips.** The slope makes one facet per edge, so jambs would add false folds,
   and the curb stands there. The panel and sheet say so.
6. **Groups: border and rug work, a shower does not.** Border and rug never affect the shared frame; the field is
   clipped round them. (`optimizeGroup` had to pass the grout to the clip.) A grate's set-out needs the room's own
   anchor, which a group ignores. Joining is refused while either room has a shower, and adding a shower is refused
   in a group. A stored shower on a grouped room (hand-edited file) is ignored by the engine and the panel says why.
7. **History.** Plan edits go through `commitPlan`: one undo step each. The store's `mix` stays the single room's,
   so undoing a conversion restores it. (`setMix` on a single room is still not undoable, as before.)
8. **Distances in the panel** measure from the finished wall faces, not the box that includes doorways.
9. **Default curb wall** in a plan: a wall with a doorway, else the lowest on the plan. Edge order means nothing here.
10. **Wall names** in a plan are `W{n}`, n being the wall's place in the plan, as the wall list shows.
11. **Conversion copies the anchor too.** 008 dropped it; without it an off-centre grate would re-lay.
12. **Server** checks shape and ranges but not that a wall id exists, as for `referenceWallId`: otherwise deleting a
    wall would make the project unsavable.
