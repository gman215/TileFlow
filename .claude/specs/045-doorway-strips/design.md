# 045 — Doorway strips: design

- **Engine** `packages/geometry/src/strips`: `stripsOf` (a strip's length, dropped when its door is gone), `stockFor`
  (pieces packed into lengths, largest first), `stripNeeds`, `stripLine` (where it lies). The app only words the result.
- **Kept** as one list for the job, `mix.strips`, beside `mix.stairs`: no database change. A strip has a length, a door
  (`openingId`), or both. At most 30, 100 mm to 10 m, one to a door. One whose door is gone stays in the store so that
  undo finds it, and is not saved. An older tab left open drops the strips on save, as with stairs.
- **Materials** go through `materialLines` with `item: 'strip'`; the strips are no surface, so no tile figure, option
  fingerprint or thinset changes. A proposal option whose rooms have changed since says that strips are left out.
- **Stock.** 2.5 m is the length Schluter sells RENO-U, RENO-T and RENO-TK in. Other makers' lengths differ: the unit on
  the line says which length was counted.
- **Phone figures card** (same branch): the floor's, walls' and stairs' cards are one line on a phone until tapped.
