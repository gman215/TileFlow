# 015 — Ordering Accuracy · Design

## Shape of the change

```
                     ┌───────────── orderStore (buffers per room/run, attic per product, legacy pin)
                     │                 ▲ load/save: Project.ordering (Json?)
                     ▼                 │
pattern ─▶ bufferFor(pattern, override, fallback) ─▶ orderQuantity(tiles, pct)   utils/order.ts
                     │                                   │
                     │       tileTotals / wallTotals(…, bufferOf) ─▶ row.units ─▶ rowOrders(row)
                     ▼                                   ▼
   stats card · run card · plan totals · takeoff + CSV · sheet (room, run, project) · boxes
                     │
                     └─▶ statsDto() ─▶ formatted.orderBuffer "15%" ─▶ BRIEF_V4 / ESTIMATE_V2 (quote only)

LayoutResult ─▶ cutPieces() ─▶ offcutReuse()  (engine, pure) ─▶ "With offcut reuse: N tiles (M fewer)"
                                                               cut drawer · run cut list · sheet
```

## Sources for the default buffers (AC-1.1)

| Pattern | Default | Why |
|---|---|---|
| grid, ½ / ⅓ / ¼ offset, checkerboard | **10 %** | The common straight-lay figure: "Buying at least 10 percent more tile than you calculated should cover you" (Bob Vila, *How Much Tile Do I Need?*, https://www.bobvila.com/articles/how-much-tile-do-i-need/). Offset bonds cut the same perimeter tiles as a grid, plus a half tile at alternate row ends, which the 10 % already absorbs in practice. |
| 45° diagonal, herringbone, basketweave, hexagon | **15 %** | "Budget up to 20 percent of a buffer if you're attempting a more unique pattern like herringbone or a diagonal offset" (Bob Vila, same article); Flooring Clarity gives "For herringbone, industry guidance typically recommends 10–20% waste" and 15–25 % for diagonals (https://www.flooringclarity.com/how-much-extra-tile-herringbone-pattern/). 15 % is the low end of that band: TileFlow's count is a measured layout, not an area estimate, so the buffer covers breakage and offcuts rather than layout uncertainty. |

Artistic Tile (https://www.artistictile.com/pages/advice-how-to-measure) recommends 20 % even for a
straight lay and 25–30 % for diagonal and complex patterns. These are high-end showroom figures
for stone and handmade tile, so TileFlow does not use them as defaults. A user who wants them
picks them in the control (0–50 %).

**Attic stock.** Owners commonly keep spare tile for repairs, often a box, so that a cracked tile
can be matched to the same dye lot years later. Specifications list it as "extra stock" apart from
waste. It is a deliberate buy, so TileFlow keeps it as its own line and never folds it into the
buffer.

## Engine: `packages/geometry/src/cuts/reuse.ts`

```ts
export interface OffcutMatch {
  /** The straight cut whose leftover is used: piece set, tile, piece */
  from: { set: number; tileId: number; piece: number };
  /** The piece cut from that leftover */
  to: { set: number; tileId: number; piece: number };
}

export interface OffcutReuse {
  /** Saw kerf allowed per cut, mm */
  kerf: number;
  /** Distinct tiles cut: what the order counts today */
  cutTiles: number;
  /** Pieces that can come from another cut's offcut: tiles saved */
  saved: number;
  /** `saved` per colour in a two-colour pattern, light then dark; absent otherwise */
  savedByVariant?: number[];
  matches: OffcutMatch[];
}

export const DEFAULT_KERF_MM = 3;

/**
 * `sets`: piece lists that may share offcuts. One room's `cutPieces`, or one
 * run's panels, each panel a set (tile ids repeat between panels, so the set
 * index keeps them apart).
 */
export function offcutReuse(
  sets: CutPiece[][],
  tile: { width: number; height: number; pattern: PatternType },
  options?: { kerf?: number }
): OffcutReuse;

export function layoutOffcutReuse(result: LayoutResult, tile: TileConfig, options?): OffcutReuse;
export function runOffcutReuse(layout: RunLayout, tile: TileConfig, options?): OffcutReuse;
```

**Model. This is a deliberately small version.** A full offcut model would track arbitrary
polygons, chains of re-cuts, factory edges and bin-packing (NP-hard). This version counts only
cases an installer would recognise at the saw:

- **Donor.** A tile cut into exactly one piece of kind `straight`. Its leftover is a rectangle:
  `(W − w − kerf) × H` when the width was cut, `W × (H − h − kerf)` when the height was cut, where
  W × H is the product's size. The leftover must be positive. It has one cut edge, which is what
  a straight or corner piece needs against a wall (turned 180° if needed).
- **Receiver.** A tile cut into exactly one piece of kind `straight` or `corner` that fits in the
  leftover in the same orientation (`w ≤ Lw + 0.5`, `h ≤ Lh + 0.5`). For a square tile it may also
  fit turned a quarter. A corner piece takes a second cut across the strip, and that is fine.
- **Excluded:** `notched`, `angled`, `shave`; pieces of a tile split into two pieces; every
  hexagon (its leftover is not a rectangle). Diagonal layouts therefore show little reuse. That
  understates the truth, which is the safe direction to be wrong in.
- **One generation.** A tile is a donor, a receiver or neither, never both. A leftover serves one
  piece. What is left of a leftover is not counted.
- **Same product, same colour.** Sets passed together are one product. Pieces of different
  `variant` never match. The client never passes two rooms together.

**Matching** is greedy and deterministic. Receivers that cannot give a strip themselves go first
(corners, and cuts with no usable leftover), because taking one costs no other match. Then the
largest area goes first, ties broken by (set, tileId, piece). Each takes the free donor with the smallest leftover it fits in, ties broken
by (set, tileId). A matched donor and receiver are both used. Greedy can miss a better matching.
Every match it reports is real, so the count is a lower bound on what reuse saves. For the common
case (one wall's cuts complement the opposite wall's: w₁ + w₂ + kerf ≤ W) it pairs
min(n₁, n₂) tiles, which is optimal.

**Why reuse does not lower the order.** The buffer already exists to cover offcuts and breakage.
Deducting reuse as well would count the same saving twice, and it assumes the installer follows
the matching. The figure is reported, clearly labelled. Deducting it (a checkbox) is a product
decision left to the user.

## Client: one source, `client/src/utils/order.ts`

```ts
export const PATTERN_BUFFER: Record<PatternType, number>;   // AC-1.1
export const BUFFER_MAX = 50;
/** A legacy project's buffer: before 015 every order was +10 % */
export const LEGACY_BUFFER = 10;

/** Override wins; else the legacy pin (old project); else the pattern default. */
export function bufferFor(pattern: PatternType, override?: number, fallback?: number): number;
/** ⌈tiles × (100 + pct) ÷ 100⌉, in integers (AC-1.3). `pct` defaults to 10 so existing callers keep their meaning. */
export function orderQuantity(tiles: number, pct?: number): number;
export function colourOrders(l: Counts, pct: number): number[];
export function layoutOrder(l: Counts, pct: number): number;
/** "15 %", or "10–15 %" for a plan row with several (AC-1.4) */
export function bufferLabel(pcts: number[]): string;

/** A plan row's order per colour, from its exact units (Σ tiles × (100 + pct)) */
export function rowOrders(row: { units: number[] }): number[];

export type AtticStock = { count: number; unit: 'tiles' | 'boxes' };
export function parseAttic(text: string): AtticStock | null | 'invalid';
export function atticTiles(a: AtticStock, perBox?: number): number | null;  // null: boxes without a box size
export function atticBoxes(a: AtticStock, perBox?: number): number | null;
export function atticText(a: AtticStock, perBox?: number): string;           // "1 box (8 tiles)"
```

`ORDER_BUFFER` goes away. `client/src/api/ai.ts` re-exports `orderQuantity` and `layoutOrder` only.

### Order settings: `client/src/store/orderStore.ts` (a new, small zustand store)

```ts
export const SINGLE_ROOM = 'room';           // the single-room project's key (the sheet's id too)
export interface OrderSettings {
  /** Buffer override by plan room id, or SINGLE_ROOM */
  rooms: Record<string, number>;
  /** Buffer override by wall-run id */
  runs: Record<string, number>;
  /** Attic stock by product key ("300x600", "hex200"); a checkerboard keeps that much of each colour */
  attic: Record<string, AtticStock>;
  /** Set on a pre-015 project: rooms and runs without an override use this, not the pattern default */
  fallback?: number;
}
useOrderStore: OrderSettings & { setRoomBuffer(id, pct|null); setRunBuffer(id, pct|null); setAttic(key, a|null); load(s: OrderSettings); newProject() }
// newProject() is called by tileFlowStore's loadTemplate and startEmptyPlan, the two "new project"
// paths: overrides and the legacy pin go, attic stock stays (like boxSizes).

/** The resolver every surface uses. */
export function bufferOf(s: OrderSettings, kind: 'room' | 'run', id: string, pattern: PatternType): number;
export function useBufferOf(): (kind, id, pattern) => number;   // memoised on the settings
```

**Why a separate store and column rather than fields on plan rooms and runs:** the buffer is not
a layout input (AC-1.6), so it does not belong with the settings the worker reads. A separate
store keeps 015 out of `tileFlowStore.ts`, `PlanSchema`, `WallRunSchema` and `loadPlan`, which 019
and 021 also edit. Overrides keyed by an id that no longer exists are ignored, and pruned on save.

### Plan totals: `store/planHelpers.ts`

`tileTotals(plan, derived, roomLayouts, bufferOf, only?)` and `wallTotals(runs, runLayouts, bufferOf)`
add to each row:

```ts
/** Σ tilesᵢ × (100 + bufferᵢ) per colour: exact, so the order is rounded once (AC-1.4) */
units: number[];
/** Buffers of the rooms or runs in the row */
buffers: number[];
```

**Rounding: ceiling of the exact sum, not the sum of per-room ceilings.** With one buffer this is
exactly the pre-015 figure (`⌈Σ tiles × 1.1⌉`), so no old plan's total moves by a tile. It is
also the smaller honest number: a box of tile does not know which room it goes to.

### Attic stock on the order

- Single room: stats card and sheet room page. "Attic stock +1 box (8 tiles)", then
  **To buy 72 tiles · 9 boxes**.
- Plan: rows after the totals, one per product key, in the plan totals, the takeoff (and CSV) and
  the project order page. Attic stock is never added to a room's card.
- Boxes: attic in boxes is that many boxes; attic in tiles is ⌈tiles ÷ per box⌉ boxes. It is
  counted on its own, not squeezed into the order's spare. That rule is simpler to check and
  never short.

### Persistence (AC-5.x)

- Prisma: `Project.ordering Json?`. Pushed with `prisma db push`, and old rows read null.
- Server Zod (`server/src/validation.ts`):
  ```ts
  const Pct = z.number().int().min(0).max(50);
  ordering: z.object({
    rooms: z.record(Id, Pct).refine(≤ 200 keys).default({}),
    runs: z.record(Id, Pct).refine(≤ 50 keys).default({}),
    attic: z.record(ProductKeyColour, z.object({ count: z.number().int().min(1).max(10000), unit: z.enum(['tiles', 'boxes']) })).refine(≤ 50).default({}),
    fallback: Pct.optional(),
  }).strict().nullish()
  ```
  ProductKeyColour is the boxes key regex plus an optional `|0` / `|1`. Those keys are reserved
  for a per-colour amount. The client writes one entry per product and multiplies it by the
  colours (`atticLine`).
- Client: `useProjectActions` always saves `ordering` as an object, never null, so a 015 save is
  marked. On load: `ordering` absent or null loads `{ rooms: {}, runs: {}, attic: {}, fallback: 10 }`
  (AC-5.2). Otherwise it loads the parsed value, dropping malformed entries as `validBoxes` does.
  It is set only after the plan was accepted (AC-5.4).

### Surfaces

| Surface | Change |
|---|---|
| `StatsPanel` | `BufferControl` replaces "(incl. 10%)". Attic and To-buy lines in a single room. |
| `RunStatsPanel` | `BufferControl` for the run. |
| `BufferControl.tsx` (new) | `<select>`: Auto (N %), 0–50. Dark-card styling. |
| `TilePanel` | **Attic stock** field under Per box, same parse-and-hint pattern. |
| `PlanPanel`, `TakeoffPanel`, sheet project page | `tileTotals(…, bufferOf)`. The label is `bufferLabel(row.buffers)`. Attic rows. |
| `TakeoffPanel` | "Waste" → **Sheet waste** (AC-3.4). The CSV unit is "tiles (incl. N %)". |
| `SetOutSheet` RoomPage, `WallRunPage` | Order row "incl. N %", a reuse row, attic and To-buy (single room). Kept to the order block; the drawing is untouched (019 owns it). |
| `CutListPanel`, run cut drawer | Reuse line. |
| `boxes.ts` | Comment only. Boxes take the orders they are given. |

### AI (AC-3.2, AC-3.3)

- `api/_lib/types.ts`: `BriefFormattedDTO.orderBuffer: string`, documented as "15%", the
  stats card's buffer. `orderQuantity` doc no longer says 10 %. `schemas.ts` `BriefIn.formatted`
  gets `orderBuffer: BRIEF_STRING`. The estimate shares `formatted`.
- `prompts.ts`: `BRIEF_V4` = V3 with the Ordering section reading "Quote the order quantity and say
  it already includes the allowance given in `orderBuffer` … Do not suggest a different
  percentage." `ESTIMATE_V2` = V1 with "(it already includes the allowance in
  formatted.orderBuffer)". Routes switch to V4 and V2. V1–V3 stay.
- `demoEstimate`'s basis quotes `formatted.orderBuffer`. The demo brief carries no figures by
  design (004). It no longer says "10%" and refers to "the overage shown beside" the order.
- Client `ai/estimate.ts`: `EstimateContext` gains `orderBuffer: string` and `atticTiles: number`.
  The engine tile line's basis says "including {orderBuffer}". When `atticTiles > 0` (single room,
  known tile count), `overrideEngineQuantities` appends an `Attic stock` tile line with source
  `engine`. `EstimatePanel`'s stale check uses the same resolved buffer.

## Decisions

- **Whole percentages 0–50.** That is how installers talk about overage. Integers keep the order
  in integer arithmetic.
- **Reuse is reported, not deducted** (above).
- **Legacy pin, not a migration.** No stored row is rewritten. The marker is the column being
  null.
- **The takeoff's waste stays separate** (AC-3.4). It is framing sheet waste, not tile. The audit
  that called it a second tile waste was wrong about what it feeds.
