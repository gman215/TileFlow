/**
 * 027 R2 — price an option from "My prices", with the engine's quantities.
 *
 * Quantities come from what the option captured: tiles ordered (015's buffer),
 * boxes (015's `boxesForOrders`), tiled areas, a wall run's trim length and
 * niche count. The arithmetic here is whole units (⌈area ÷ coverage⌉) and a
 * rate converted once to the cent; every amount is then `math.ts`'s. Pure.
 */
import { MAX_SHEETS_PER_BOX, type PatternType } from '@tileflow/geometry';
import { boxesForOrders, orderFaces, productKey } from '../../utils/boxes';
import { boughtWith } from '../../utils/stairOrder';
import { withSheetBoxes } from '../../utils/sheets';
import { areaQty, toCents, lenQty, LENGTH_UNIT, MM2_PER, MM_PER } from './math';
import { LABOUR, MATERIAL_KINDS, type LabourKey, type ListMaterial, type ListProduct, type PriceList } from './priceList';
import type { MaterialLine } from '../../utils/materials';
import { isHeater } from '../../utils/heat';
import { isStrip } from '../../utils/strips';
import { MAX_ITEMS, type AreaUnit, type OptionItem, type OptionSurface, type ProposalOption, type TilePrice } from './types';

/** The product key a list row prices — 015's, so "12 × 24" on its side is the same tile. */
export const listProductKey = (p: Pick<ListProduct, 'width' | 'height' | 'hex'>) => productKey({ width: p.width, height: p.height, pattern: p.hex ? 'hexagon' : undefined });

/** A rate per `from` unit as a rate per `to` unit, to the cent — converted once, shown as converted. */
export function convertRate(rate: number, from: AreaUnit, to: AreaUnit, per: 'area' | 'length'): number {
  if (from === to) return rate;
  const k = per === 'area' ? MM2_PER[to] / MM2_PER[from] : MM_PER[to] / MM_PER[from];
  return toCents(rate * k) / 100;
}

/** ⌈area ÷ coverage⌉, the quotient cut to 6 dp first so 90 ÷ 45 is 2 and never 2.0000001 → 3. */
const unitsFor = (area: number, coverage: number) => Math.ceil(Math.round((area / coverage) * 1e6) / 1e6);

/** Whole units of a material for `areaMm2`: ⌈area ÷ coverage⌉, coverage in the list's unit. */
export function materialQty(areaMm2: number, m: Pick<ListMaterial, 'coverage'>, unit: AreaUnit): number {
  if (!(areaMm2 > 0) || !(m.coverage > 0)) return 0;
  // On the area as shown (2 dp), so 90.00 ft² at 45 ft² a bag is 2 bags by hand and here.
  return unitsFor(areaQty(areaMm2, unit), m.coverage);
}

/** Boxes from a coverage per box: each colour boxed on its own, ⌈order × face ÷ coverage⌉. */
export function boxesByCoverage(s: Pick<OptionSurface, 'orders' | 'tile'>, coverage: number, unit: AreaUnit): number {
  const faces = orderFaces({ ...s.tile, pattern: s.tile.pattern as PatternType }, s.orders.length);
  return s.orders.reduce((a, n, i) => a + unitsFor(areaQty(n * faces[i], unit), coverage), 0);
}

const plural = (unit: string, n: number) => (n === 1 || /s$/.test(unit) || unit === '' ? unit : `${unit}s`);

export function materialLabel(m: Pick<ListMaterial, 'kind' | 'name'>): string {
  const client = MATERIAL_KINDS.find((k) => k.kind === m.kind)?.client ?? '';
  const name = m.name.trim();
  if (!client) return (name || 'Material').slice(0, 120);
  return (name && name.toLowerCase() !== m.kind ? `${client} — ${name}` : client).slice(0, 120);
}

export const labourLabel = (key: LabourKey) => LABOUR.find((l) => l.key === key)!.client;

function itemId(): string {
  const b = new Uint8Array(4);
  crypto.getRandomValues(b);
  return 'i' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** A per-each line from the list (drain, demolition, prep …) — quantity 1, for the installer to set. */
export function eachItem(key: Extract<LabourKey, 'drain' | 'demo' | 'prep' | 'niche'>, list: PriceList, surfaceId: string | null = null): OptionItem | null {
  const rate = list.labour[key];
  if (rate === undefined) return null;
  return { id: itemId(), surfaceId, label: labourLabel(key), qty: 1, unit: 'each', unitPrice: rate, source: 'list', ref: key };
}

/** A material line from the list for the option's tiled area it is used on. */
export function materialItem(m: ListMaterial, surfaces: Pick<OptionSurface, 'kind' | 'areaMm2'>[], list: PriceList): OptionItem | null {
  const area = surfaces.filter((s) => m.on === 'all' || s.kind === m.on).reduce((a, s) => a + s.areaMm2, 0);
  const qty = materialQty(area, m, list.unit);
  if (qty === 0) return null;
  return { id: itemId(), surfaceId: null, label: materialLabel(m), qty, unit: plural(m.unit.trim() || 'unit', qty).slice(0, 24), unitPrice: m.price, source: 'list', ref: `material:${m.id}` };
}

export interface FillResult {
  surfaces: OptionSurface[];
  prices: ProposalOption['prices'];
  /** Plain sentences for the installer: what was not filled, and why */
  notes: string[];
  /** Lines priced from the list */
  filled: number;
}

/**
 * Price `option` from `list`, in the proposal's `unit`. Tile prices and rates
 * in the list replace the option's; lines the installer edited or typed stay;
 * other list lines are worked out again from the captured quantities.
 */
export function fillOption(
  option: Pick<ProposalOption, 'surfaces' | 'prices'>,
  list: PriceList,
  unit: AreaUnit,
  /** How a tile size is named in a note — the panel passes the app's units */
  sizeName: (s: OptionSurface) => string = (s) => `${s.product.replace('x', ' × ').replace(/^hex/, 'hexagon ')} mm`,
  /** 016 — drains on the floor (a shower floor has one): a drain line is added when there is none */
  drains = 0,
  /** 040 — the job's other items as the order lists them: what My prices has no price for is named, never a $0 line */
  lines: Pick<MaterialLine, 'name' | 'qty' | 'unit' | 'item'>[] = []
): FillResult {
  const notes: string[] = [];
  let filled = 0;
  const conv = (rate: number, per: 'area' | 'length') => convertRate(rate, list.unit, unit, per);
  // A product without a price prices nothing: its size reads as "not in your prices".
  const byKey = new Map(list.products.filter((p) => p.price !== null).map((p) => [listProductKey(p), p as ListProduct & { price: number }]));

  // ── Tiles: price, and boxes where the project has no box size ──
  const tile: Record<string, TilePrice> = { ...option.prices.tile };
  const missing = new Map<string, string>();
  const boxNotes = new Set<string>();
  let surfaces = option.surfaces.map((s) => {
    const p = byKey.get(s.product);
    if (!p) {
      missing.set(s.product, sizeName(s));
      return s;
    }
    if (!tile[s.product] || tile[s.product].amount !== (p.per === 'area' ? conv(p.price, 'area') : p.price) || tile[s.product].per !== p.per) {
      tile[s.product] = { amount: p.per === 'area' ? conv(p.price, 'area') : p.price, per: p.per };
    }
    if (s.perBox !== null) {
      if (p.perBox !== null && p.perBox !== s.perBox) boxNotes.add(`${p.name || s.product}: the project's box size (${s.perBox}) is used, not your list's (${p.perBox}).`);
      return s;
    }
    if (s.sheets) return s;
    if (p.perBox !== null) {
      const b = boxesForOrders(s.orders, p.perBox);
      return { ...s, perBox: p.perBox, boxes: b ? b.boxes : null };
    }
    if (p.coverage !== null) return { ...s, boxes: boxesByCoverage(s, p.coverage, list.unit) };
    return s;
  });
  // 041 — a baseboard cut from its floor's tile is boxed with it: what it adds, not a box of its own. 042 — so are risers in their treads' tile.
  surfaces = surfaces.map((s, i) => {
    const floor = s === option.surfaces[i] ? undefined : s.id.endsWith(':base') ? surfaces.find((x) => x.id === s.id.slice(0, -5) && x.product === s.product) : boughtWith(s, surfaces);
    if (!floor || floor.boxes === null || s.boxes === null) return s;
    const both = { ...floor, orders: floor.orders.map((n, k) => n + (s.orders[k] ?? 0)) };
    const p = byKey.get(s.product)!;
    const boxes = s.perBox !== null ? boxesForOrders(both.orders, s.perBox)!.boxes : boxesByCoverage(both, p.coverage!, list.unit);
    return { ...s, boxes: boxes - floor.boxes };
  });
  // 035 — a box of sheets, from the list's pieces or area: the whole sheets it holds, counted over the option.
  for (const s of option.surfaces) {
    const p = byKey.get(s.product);
    if (!s.sheets || s.perBox !== null || !p) continue;
    // 1 % slack: a box's area is printed rounded.
    const n = p.perBox !== null ? Math.floor(p.perBox / s.sheets.pieces) : p.coverage !== null ? Math.floor(((p.coverage * MM2_PER[list.unit]) / s.sheets.areaMm2) * 1.01) : 0;
    if (n >= 1 && n <= MAX_SHEETS_PER_BOX) surfaces = withSheetBoxes(surfaces, s.product, n);
  }
  filled += new Set(surfaces.filter((s) => byKey.has(s.product)).map((s) => s.product)).size;
  if (missing.size) notes.push(`Not in your prices: ${[...missing.values()].join(', ')} — price ${missing.size === 1 ? 'it' : 'them'} by hand or add ${missing.size === 1 ? 'it' : 'them'} to My prices.`);
  notes.push(...boxNotes);

  // ── Labour per area ──
  const hasWall = surfaces.some((s) => s.kind === 'wall');
  let labour = option.prices.labour;
  let labourWall = option.prices.labourWall;
  if (list.labour.floor !== undefined) {
    labour = conv(list.labour.floor, 'area');
    filled++;
  }
  if (list.labour.wall !== undefined) {
    labourWall = conv(list.labour.wall, 'area');
    if (hasWall) filled++;
  } else if (hasWall && labourWall === undefined && labour !== null) {
    // As 022: without a wall rate, walls take the floor rate — said, so it is a choice, not a surprise.
    notes.push('No wall rate in My prices — walls are priced at the floor rate. Add a wall rate, or type one here.');
  }

  // ── Items ──
  const old = option.prices.items ?? [];
  // Kept as they are: typed lines and edited ones. Per-each lines keep their count, take the list's price.
  const kept: OptionItem[] = [];
  for (const it of old) {
    if (it.source === 'manual' || it.edited) kept.push(it);
    else if (it.ref === 'drain' || it.ref === 'demo' || it.ref === 'prep') {
      const rate = list.labour[it.ref];
      kept.push(rate === undefined ? it : { ...it, unitPrice: rate });
    }
  }
  const has = (ref: string, surfaceId: string | null) => kept.some((k) => k.ref === ref && k.surfaceId === surfaceId);
  const fresh: OptionItem[] = [];
  let old027 = false;
  for (const s of surfaces) {
    // 042 — treads without tiled risers have the stairs' trim.
    if (s.kind !== 'wall' && !s.trimMm) continue;
    if (s.trimMm === undefined || s.niches === undefined) {
      if (list.labour.trim !== undefined || list.labour.niche !== undefined) old027 = true;
      continue;
    }
    if (list.labour.trim !== undefined && s.trimMm > 0 && !has('trim', s.id)) {
      fresh.push({ id: itemId(), surfaceId: s.id, label: labourLabel('trim'), qty: lenQty(s.trimMm, unit), unit: LENGTH_UNIT[unit], unitPrice: conv(list.labour.trim, 'length'), source: 'list', ref: 'trim' });
    }
    if (list.labour.niche !== undefined && s.niches > 0 && !has('niche', s.id)) {
      fresh.push({ id: itemId(), surfaceId: s.id, label: labourLabel('niche'), qty: s.niches, unit: 'each', unitPrice: list.labour.niche, source: 'list', ref: 'niche' });
    }
  }
  if (surfaces.some((s) => s.nicheMm2) && [...kept, ...fresh].some((it) => it.ref === 'niche' && it.qty > 0) && (labourWall ?? labour) !== null) {
    notes.push('The niche price covers tiling inside it, so that area is not in the labour by the area.');
  }
  if (old027) notes.push('This option was captured before trim and niches were measured — recapture it to price them.');
  for (const m of list.materials) {
    // A material without a price is for the supplier order only — never a $0 line.
    if (!(m.price > 0) || has(`material:${m.id}`, null)) continue;
    // 044 — by coverage it would be rounded up; the heating that fits is in `lines`.
    if (isHeater(m.name) && lines.some((l) => l.item === 'heating')) continue;
    if (isStrip(m.name) && lines.some((l) => l.item === 'strip')) continue; // 045 — by the doorway, not the area
    const it = materialItem(m, surfaces, list);
    if (it) fresh.push(it);
  }
  const bare = lines.filter((l) => l.item && !(l.item === 'trim' && list.labour.trim !== undefined));
  if (bare.length) notes.push(`On the order, without a price in My prices: ${bare.map((l) => `${l.name}, ${l.qty} ${l.unit}`).join('; ')}. Add a line for what you charge.`);
  if (drains > 0 && !kept.some((k) => k.ref === 'drain')) {
    const it = eachItem('drain', list);
    if (it) fresh.push({ ...it, qty: drains });
  }
  filled += fresh.length;
  const items = [...kept, ...fresh].slice(0, MAX_ITEMS);

  const prices: ProposalOption['prices'] = { tile, labour, ...(labourWall !== undefined ? { labourWall } : {}), ...(items.length ? { items } : {}) };
  return { surfaces, prices, notes, filled };
}
