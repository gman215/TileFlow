# 034 — Border and rug cuts on site: design

No engine change: 017's `RegionLayout.result` is a `LayoutResult`, so `cutPieces` and `groupCuts` read it.

## Decisions

1. **The letters stay b1, r1, f1**, not bA as a niche's nA. They are unique already and are on sheets already
   printed. A field with over 26 sizes runs on to BA, FA, RA, so bA would differ from a field letter by its case
   only, which is lost when it is written on a tile or read out. A number never is.
2. **One source.** `regionCutList(region, system)` in `hooks/useCutList.ts`; the drawer, CSV, plan, sheet, Job
   mode and 3D read it.
3. **Ticks per product, each under its own key**: `floor:border`, `room:<id>:frame`, … beside the field's
   `floor` / `room:<id>`. *Why not one list:* the signature covers every row, so adding these rows to the field's
   would refuse every tick already saved in a bordered room, and a new rug tile would throw away the field's. *Why
   a key and not a field in the field's record:* 030 moves and removes ticks by the project's prefix, so new keys
   follow without a change, and an older version of the app leaves them alone.
4. **A product taken away keeps its ticks** under its key: put back the same, they return; changed, they are
   refused. A product with no cuts is never "for an older layout".
5. **`JobData.rows` stays the field's** (or the run's); `regions` is beside it. A run's rows do not change.
6. **A stale product counts 0 of its pieces in the progress**; the figure is a dash only when all are stale.
7. **Locate** draws one letter where several would overlap. All the pieces are still filled, and they
   share the letter.
8. **Hand-moved tiles** are the field's: region tile ids start again at 0, so an offset is never looked up for them.
9. **"Order … incl. overage"** with a border: its products have 10 % and 15 %. The offcut line stays the field's
   (015 reads only the field) and says so.
10. **Hands and sizes** are named on the sheet and in Job mode for the field too. A left chevron is not cut from a
    right tile. This is text only: it is not in the signature, so no ticks are lost.
