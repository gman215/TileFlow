/**
 * What to order — the one place the order figure is computed, so the stats
 * card, the run card, the plan totals, the takeoff, the sheet, the brief and
 * the estimate quote the same number (Constitution I; 015 R3).
 *
 * 015 replaced the fixed +10 % with a buffer chosen by pattern and overridable
 * per room or run (`store/orderStore.ts` holds the choices), and added attic
 * stock: spare tiles left with the owner, a line of its own.
 */
import type { PatternType } from '@tileflow/geometry';
import { productKey } from './boxes';

/**
 * Default overage by pattern (015 AC-1.1; sources in the spec's design.md).
 * A straight lay loses perimeter cuts only; a diagonal, herringbone,
 * basketweave or hexagon cuts more tiles at every wall, and guides put them
 * at 15–20 %. TileFlow's count is a measured layout, so the low end.
 */
export const PATTERN_BUFFER: Record<PatternType, number> = {
  grid: 10,
  'offset-1/2': 10,
  'offset-1/3': 10,
  'offset-1/4': 10,
  checkerboard: 10,
  'diagonal-45': 15,
  herringbone: 15,
  basketweave: 15,
  hexagon: 15,
  // 017 — chevron, windmill and Versailles cut at every wall in several shapes;
  // random plank's row-end offcuts start the next row.
  chevron: 15,
  windmill: 15,
  versailles: 15,
  'random-plank': 10,
};

/** Whole percentages, 0 to this. */
export const BUFFER_MAX = 50;
/** Before 015 every order was +10 %; a project saved then keeps it (AC-5.2). */
export const LEGACY_BUFFER = 10;

export const validBuffer = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= BUFFER_MAX;

/** The pattern's default; 10 % for a pattern added before its default was. */
export function defaultBuffer(pattern: PatternType): number {
  return PATTERN_BUFFER[pattern] ?? LEGACY_BUFFER;
}

/** An override wins; else an old project's pin; else the pattern's default. */
export function bufferFor(pattern: PatternType, override?: number, fallback?: number): number {
  if (validBuffer(override)) return override;
  if (validBuffer(fallback)) return fallback;
  return defaultBuffer(pattern);
}

/**
 * Tiles to order for `tiles` placed: + `pct` %, rounded up. Done in integers —
 * `Math.ceil(100 * 1.1)` is 111, because 100 × 1.1 is 110.00000000000001 in
 * floating point, which over-ordered every multiple of ten by one tile (012).
 */
export function orderQuantity(tiles: number, pct: number): number {
  return ceilUnits(tiles * (100 + pct));
}

/** ⌈units ÷ 100⌉ — units are tiles × (100 + pct), whole numbers. */
const ceilUnits = (units: number) => Math.ceil(Math.round(units) / 100);

interface Counts {
  fullTileCount: number;
  cutTileCount: number;
  variantCounts?: { full: number; cut: number }[];
}

/** Tiles placed per colour: [light, dark] for a checkerboard, else [all]. */
export function colourTiles(l: Counts): number[] {
  return l.variantCounts ? l.variantCounts.map((c) => c.full + c.cut) : [l.fullTileCount + l.cutTileCount];
}

/** Two colours are two products, each bought with the buffer and rounded on its own (013 AC-1.3). */
export function colourOrders(l: Counts, pct: number): number[] {
  return colourTiles(l).map((n) => orderQuantity(n, pct));
}

/** The order for one room's or run's layout. */
export function layoutOrder(l: Counts, pct: number): number {
  return colourOrders(l, pct).reduce((s, n) => s + n, 0);
}

/**
 * A plan row's order per colour. `units` are Σ tilesᵢ × (100 + bufferᵢ) over
 * its rooms — exact — so the row is rounded once (AC-1.4): with one buffer
 * this is the pre-015 ⌈Σ tiles × 1.1⌉ to the tile.
 */
export function rowOrders(row: { units: number[] }): number[] {
  return row.units.map(ceilUnits);
}

/** Units for a layout at `pct`, per colour — what a plan row adds up. */
export function layoutUnits(l: Counts, pct: number): number[] {
  return colourTiles(l).map((n) => n * (100 + pct));
}

/** "15 %", or "10–15 %" for a row of rooms with different buffers. */
export function bufferLabel(pcts: number[]): string {
  if (pcts.length === 0) return `${LEGACY_BUFFER} %`;
  const lo = Math.min(...pcts);
  const hi = Math.max(...pcts);
  return lo === hi ? `${lo} %` : `${lo}–${hi} %`;
}

export const COLOUR_NAMES = ['Light', 'Dark'] as const;

// ─── Attic stock (015 R2) ─────────────────────────────────────────────────────

/** Spare tile left with the owner for repairs — a deliberate buy, apart from the buffer. */
export type AtticStock = { count: number; unit: 'tiles' | 'boxes' };

export const validAttic = (a: unknown): a is AtticStock =>
  !!a &&
  typeof a === 'object' &&
  Number.isInteger((a as AtticStock).count) &&
  (a as AtticStock).count >= 1 &&
  (a as AtticStock).count <= 10000 &&
  ((a as AtticStock).unit === 'tiles' || (a as AtticStock).unit === 'boxes');

/**
 * What the Attic stock field accepts (AC-2.1): `10`, `10 tiles`, `1 box`,
 * `2 boxes`. Null for empty (clears it); 'invalid' for anything else.
 */
export function parseAttic(text: string): AtticStock | null | 'invalid' {
  const s = text.trim().toLowerCase();
  if (s === '') return null;
  const m = s.match(/^(\d+)\s*(tiles?|pcs?|pieces?|box(?:es)?|bx)?$/);
  if (!m) return 'invalid';
  const count = parseInt(m[1], 10);
  if (count < 1 || count > 10000) return 'invalid';
  return { count, unit: m[2] && /^b/.test(m[2]) ? 'boxes' : 'tiles' };
}

/** Attic tiles; null when it is in boxes and the box size is not known. */
export function atticTiles(a: AtticStock, perBox?: number): number | null {
  if (a.unit === 'tiles') return a.count;
  return perBox && perBox >= 1 ? a.count * perBox : null;
}

/**
 * Attic boxes, counted on their own — never squeezed into the order's spare,
 * so the figure is easy to check and never short (design.md). Null when it is
 * in tiles and the box size is not known.
 */
export function atticBoxes(a: AtticStock, perBox?: number): number | null {
  if (a.unit === 'boxes') return a.count;
  return perBox && perBox >= 1 ? Math.ceil(a.count / perBox) : null;
}

/** "1 box (8 tiles)", "10 tiles (2 boxes)", "1 box — set Per box to count tiles" (AC-2.2, 2.4). */
export function atticText(a: AtticStock, perBox?: number): string {
  const tiles = atticTiles(a, perBox);
  const boxes = atticBoxes(a, perBox);
  const b = (n: number) => `${n} ${n === 1 ? 'box' : 'boxes'}`;
  const t = (n: number) => `${n} ${n === 1 ? 'tile' : 'tiles'}`;
  if (a.unit === 'boxes') return tiles === null ? `${b(a.count)} — set Per box to count tiles` : `${b(a.count)} (${t(tiles)})`;
  return boxes === null ? t(a.count) : `${t(a.count)} (${b(boxes)})`;
}

/** The field's text for a stored value. */
export function atticInput(a: AtticStock | undefined): string {
  if (!a) return '';
  return a.unit === 'boxes' ? `${a.count} ${a.count === 1 ? 'box' : 'boxes'}` : String(a.count);
}

export interface AtticLine {
  stock: AtticStock;
  /** How many products it is kept of: 2 for a checkerboard's colours, else 1 */
  colours: number;
  /** Attic tiles in all, or null when in boxes without a box size */
  tiles: number | null;
  /** Attic boxes in all, or null when in tiles without a box size */
  boxes: number | null;
  /** "1 box (8 tiles)", "… each colour" */
  text: string;
}

/** The attic line for one product (AC-2.2): a checkerboard keeps it of each colour. */
export function atticLine(stock: AtticStock | undefined, perBox: number | undefined, colours = 1): AtticLine | null {
  if (!stock) return null;
  const t = atticTiles(stock, perBox);
  const b = atticBoxes(stock, perBox);
  return {
    stock,
    colours,
    tiles: t === null ? null : t * colours,
    boxes: b === null ? null : b * colours,
    text: atticText(stock, perBox) + (colours > 1 ? ' of each colour' : ''),
  };
}

export interface ProductAttic extends AtticLine {
  key: string;
  tile: { width: number; height: number; pattern?: PatternType };
}

/**
 * A plan's attic stock: once per product used anywhere in the rows — never per
 * room, never once per surface (AC-2.3). Kept of each colour when any row uses
 * the product as a checkerboard.
 */
export function projectAttic(
  rows: { tileConfig: { width: number; height: number; pattern: PatternType } }[],
  boxSizes: Record<string, number>,
  attic: Record<string, AtticStock>
): ProductAttic[] {
  const seen = new Map<string, { tile: ProductAttic['tile']; colours: number }>();
  for (const r of rows) {
    const key = productKey(r.tileConfig);
    const colours = r.tileConfig.pattern === 'checkerboard' ? 2 : 1;
    const prev = seen.get(key);
    seen.set(key, { tile: prev?.tile ?? r.tileConfig, colours: Math.max(prev?.colours ?? 1, colours) });
  }
  const out: ProductAttic[] = [];
  for (const [key, { tile, colours }] of seen) {
    const line = atticLine(attic[key], boxSizes[key], colours);
    if (line) out.push({ ...line, key, tile });
  }
  return out;
}
