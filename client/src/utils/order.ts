/**
 * What to order — the one place the order figure is computed, so the stats
 * card, the run card, the plan totals, the takeoff, the sheet, the brief and
 * the estimate quote the same number (Constitution I; 015 R3).
 *
 * 015 replaced the fixed +10 % with a buffer chosen by pattern and overridable
 * per room or run (`store/orderStore.ts` holds the choices), and added attic
 * stock: spare tiles left with the owner, a line of its own.
 */
import { patternParts, type BaseLayout, type LayoutResult, type PatternType, type RegionId, type RegionLayout, type TileConfig } from '@tileflow/geometry';
import { boxesForOrders, ordersArea, productKey, type BoxOrder } from './boxes';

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
  /** 017 — per hand or size (chevron, windmill, Versailles): each bought on its own */
  partCounts?: { full: number; cut: number }[];
  /** 017 — the border, rug and frame: products of their own */
  regions?: RegionLayout[];
  /** 041 — the tile baseboard */
  base?: BaseLayout;
  /** 039 — the shower's curb: a product of its own, not on the floor */
  curb?: RegionLayout;
}

/** 039 — everything laid with a floor's field: its border, rug and frame, then its curb. */
export const laidWith = (l: Pick<Counts, 'regions' | 'curb'>): RegionLayout[] => [...(l.regions ?? []), ...(l.curb ? [l.curb] : [])];

/**
 * Tiles placed per product of the field: [light, dark] for a checkerboard;
 * per hand or size for chevron, windmill and Versailles (017); else [all].
 */
export function colourTiles(l: Counts): number[] {
  if (l.partCounts && l.partCounts.length > 1) return l.partCounts.map((c) => c.full + c.cut);
  return l.variantCounts ? l.variantCounts.map((c) => c.full + c.cut) : [l.fullTileCount + l.cutTileCount];
}

/** Two colours are two products, each bought with the buffer and rounded on its own (013 AC-1.3). */
export function colourOrders(l: Counts, pct: number): number[] {
  return colourTiles(l).map((n) => orderQuantity(n, pct));
}

/**
 * The order for one room's or run's layout — every product in it: the field at
 * `pct`, and a border, rug or frame at its own overage (017 AC-4.2).
 */
export function layoutOrder(l: Counts, pct: number): number {
  const total = (n: number[]) => n.reduce((a, x) => a + x, 0);
  const field = total(colourOrders(l, pct)) + (l.base ? total(baseOrders(l, l.base, pct)) : 0);
  return laidWith(l).reduce((s, r) => s + total(colourOrders(r.result, regionBuffer(r))), field);
}

/** 041 — a baseboard tile of its own: plain rows and end cuts, as a butt-jointed border (017). */
export const BASE_BUFFER = 10;

/**
 * 041 — what a baseboard adds to the order. In its own tile, its order. Cut
 * from the floor tile it is bought with the floor, so what the two come to
 * together less the floor's own: rounded once, and the floor's figure stands.
 */
function baseOrders(l: Counts, base: BaseLayout, pct: number): number[] {
  if (base.source === 'own') return colourOrders(base.result, BASE_BUFFER);
  const field = colourTiles(l);
  const add = colourTiles(base.result);
  return field.map((n, i) => orderQuantity(n + (add[i] ?? 0), pct) - orderQuantity(n, pct));
}

// ─── 017 R4 — products in a room ──────────────────────────────────────────────

/**
 * A border's or frame's overage: 10 % butt-jointed, 15 % mitred (every corner
 * piece is a cut); a rug its pattern's (017 AC-4.2).
 */
export function regionBuffer(r: Pick<RegionLayout, 'id' | 'corners' | 'tileConfig'>): number {
  if (r.id === 'inlay') return defaultBuffer(r.tileConfig.pattern);
  return r.corners === 'mitre' ? 15 : 10;
}

/**
 * What each of `colourTiles`' entries is called: Light/Dark for a
 * checkerboard; Left/Right for chevron; the sizes of a windmill or Versailles
 * (017). Empty for a single product.
 */
export function lineNames(tile: Pick<TileConfig, 'width' | 'height' | 'pattern'> & Partial<TileConfig>, l?: Counts): string[] {
  const parts = patternParts({ grout: 0, ...tile } as TileConfig);
  if (parts && parts.length > 1 && (!l || (l.partCounts?.length ?? 0) > 1)) return parts.map((p) => p.name);
  if (tile.pattern === 'checkerboard') return [...COLOUR_NAMES];
  return [];
}

/** One entry's name, for a line "Light 40 · Dark 40" or "Left 30 · Right 30". */
export function lineName(tile: Pick<TileConfig, 'width' | 'height' | 'pattern'> & Partial<TileConfig>, i: number): string {
  return lineNames(tile)[i] ?? COLOUR_NAMES[i] ?? `#${i + 1}`;
}

export const REGION_NAMES: Record<'field' | RegionId | 'base', string> = { field: 'Field', border: 'Border', inlay: 'Rug', frame: 'Rug frame', curb: 'Curb', base: 'Baseboard' };

export interface ProductLine {
  /** 'field', or the region, or the tile baseboard (041) */
  id: 'field' | RegionId | 'base';
  /** "Field", "Border", "Rug", "Rug frame", "Curb", "Baseboard" */
  name: string;
  tile: TileConfig;
  /** 012's product key — box size and attic are per size */
  key: string;
  layout: LayoutResult;
  /** Tiles placed, and to order, per colour / hand / size */
  placed: number[];
  orders: number[];
  /** What each entry is called; empty for one */
  names: string[];
  pct: number;
  /** Σ orders */
  order: number;
  /** Area this product covers (mm²): the field's is the floor less the regions'; a curb's is beside the floor's, a baseboard's on the walls */
  areaMm2: number;
  /** 041 — cut from the field's tile and bought with it: `orders` are what it adds to the field's */
  joined?: true;
}

/**
 * The one list of a room's products (017 AC-4.2): the field at the room's
 * buffer, then the border, rug and frame each at its own, then the tile
 * baseboard (041). The stats card, the sheet, the brief and the proposal read it, so each tile is counted once.
 */
export function productLines(layout: LayoutResult, tile: TileConfig, pct: number): ProductLine[] {
  const line = (id: ProductLine['id'], t: TileConfig, l: LayoutResult, p: number, area: number): ProductLine => {
    const placed = colourTiles(l);
    const orders = placed.map((n) => orderQuantity(n, p));
    return { id, name: REGION_NAMES[id], tile: t, key: productKey(t), layout: l, placed, orders, names: lineNames(t, l), pct: p, order: orders.reduce((s, n) => s + n, 0), areaMm2: area };
  };
  const others = laidWith(layout).map((r) => line(r.id, r.tileConfig, r.result, regionBuffer(r), r.result.roomArea));
  const floor = layout.floorArea ?? layout.roomArea;
  const fieldArea = layout.regions?.length ? Math.max(0, floor - layout.regions.reduce((s, r) => s + r.result.roomArea, 0)) : layout.roomArea;
  const field = line('field', tile, layout, pct, fieldArea);
  const base = layout.base;
  if (!base?.result.tiles.length) return [field, ...others];
  const joined = base.source === 'floor';
  const b = line('base', base.tileConfig, base.result, joined ? pct : BASE_BUFFER, base.result.roomArea);
  const orders = baseOrders(layout, base, pct);
  // Two lines read "Floor" and "Baseboard"; with a border or rug the floor is its field.
  if (!others.length) field.name = 'Floor';
  return [field, ...others, { ...b, orders, order: orders.reduce((s, n) => s + n, 0), ...(joined ? { names: field.names, joined: true as const } : {}) }];
}

/** Boxes for one product; 041 — a baseboard cut from the floor tile, what it adds to the floor's. Null without a box size. */
export function lineBoxes(line: ProductLine, lines: ProductLine[], perBox: number | undefined): BoxOrder | null {
  return line.joined ? addedBoxes(lines[0].orders, line.orders, (n) => boxesForOrders(n, perBox)) : boxesForOrders(line.orders, perBox);
}

/** A room's one box line: its floor tile, with the baseboard cut from it (041). Null when it has products of other sizes. */
export function roomBoxes(lines: ProductLine[], perBox: number | undefined): BoxOrder | null {
  const [field, ...rest] = lines;
  if (rest.some((l) => !l.joined)) return null;
  return boxesForOrders(field.orders.map((n, i) => n + (rest[0]?.orders[i] ?? 0)), perBox);
}

/** The boxes `add` needs beyond those `first` is bought in. */
export function addedBoxes(first: number[], add: number[], boxed: (orders: number[]) => BoxOrder | null): BoxOrder | null {
  const both = boxed(first.map((n, i) => n + (add[i] ?? 0)));
  const one = boxed(first);
  return both && one && { boxes: both.boxes - one.boxes, tiles: both.tiles - one.tiles, spare: both.spare - one.spare };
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
export function parseAttic(text: string, sheetPieces?: number): AtticStock | null | 'invalid' {
  const s = text.trim().toLowerCase();
  if (s === '') return null;
  // 035 — sheets are kept as their tiles, so the saved format is 015's.
  const sheets = sheetPieces ? s.match(/^(\d+)\s*sheets?$/) : null;
  if (sheets) {
    const count = parseInt(sheets[1], 10) * sheetPieces!;
    return count >= 1 && count <= 10000 ? { count, unit: 'tiles' } : 'invalid';
  }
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
export function atticText(a: AtticStock, perBox?: number, sheetPieces?: number): string {
  const tiles = atticTiles(a, perBox);
  const boxes = atticBoxes(a, perBox);
  if (sheetPieces) {
    const box = boxes === null ? '' : `${boxes} ${boxes === 1 ? 'box' : 'boxes'}`;
    if (tiles === null) return `${box} — set Sheets per box to count sheets`;
    const n = Math.ceil(tiles / sheetPieces);
    return `${n} ${n === 1 ? 'sheet' : 'sheets'} (${tiles} ${tiles === 1 ? 'tile' : 'tiles'}${box && `, ${box}`})`;
  }
  const b = (n: number) => `${n} ${n === 1 ? 'box' : 'boxes'}`;
  const t = (n: number) => `${n} ${n === 1 ? 'tile' : 'tiles'}`;
  if (a.unit === 'boxes') return tiles === null ? `${b(a.count)} — set Per box to count tiles` : `${b(a.count)} (${t(tiles)})`;
  return boxes === null ? t(a.count) : `${t(a.count)} (${b(boxes)})`;
}

/** The field's text for a stored value. */
export function atticInput(a: AtticStock | undefined, sheetPieces?: number): string {
  if (!a) return '';
  if (sheetPieces && a.unit === 'tiles' && a.count % sheetPieces === 0) return `${a.count / sheetPieces} ${a.count === sheetPieces ? 'sheet' : 'sheets'}`;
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
  /** 035 — whole sheets in all, for a product on sheets; null otherwise, or without a tile count */
  sheets: number | null;
  /** "1 box (8 tiles)", "… each colour" */
  text: string;
}

/** The attic line for one product (AC-2.2): a checkerboard keeps it of each colour. */
export function atticLine(stock: AtticStock | undefined, perBox: number | undefined, colours = 1, pattern?: PatternType, sheetPieces?: number): AtticLine | null {
  if (!stock) return null;
  const t = atticTiles(stock, perBox);
  const b = atticBoxes(stock, perBox);
  return {
    stock,
    colours,
    tiles: t === null ? null : t * colours,
    boxes: b === null ? null : b * colours,
    sheets: t === null || !sheetPieces ? null : Math.ceil(t / sheetPieces) * colours,
    // 017 — a chevron's are hands, a windmill's or Versailles' sizes
    text: atticText(stock, perBox, sheetPieces) + (colours > 1 ? ` of each ${pattern === 'chevron' ? 'hand' : pattern === 'windmill' || pattern === 'versailles' ? 'size' : 'colour'}` : ''),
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
  attic: Record<string, AtticStock>,
  sheets: Record<string, { pieces: number }> = {}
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
    const line = atticLine(attic[key], boxSizes[key], colours, undefined, sheets[key]?.pieces);
    if (line) out.push({ ...line, key, tile });
  }
  return out;
}

/**
 * 017 — the face area one ordered piece stands for, on average over every
 * product in the room (mm²): a border's 3 × 6 or a Versailles set's sizes
 * priced by the area are their own faces, not the field tile's. Order × this
 * is the area of tile bought.
 */
export function orderFaceArea(layout: LayoutResult, tile: TileConfig, pct: number): number {
  const lines = productLines(layout, tile, pct);
  const order = lines.reduce((a, l) => a + l.order, 0);
  const area = lines.reduce((a, l) => a + ordersArea(l.tile, l.orders), 0);
  return order > 0 ? area / order : ordersArea(tile, [1]);
}
