/**
 * 022 R2 — every money figure on a proposal, computed here (Constitution I).
 *
 * Quantities are the engine's, captured with the option (tiles ordered, boxes,
 * areas); prices are the installer's. Everything is integer cents and rounded
 * once per step, so a client can check each line by hand:
 *
 *   amount   = round(qty × unit price)        qty to 2 dp, price to the cent
 *   subtotal = Σ costed lines + included extras + optional extras ticked
 *   tax      = round(subtotal × tax %)
 *   total    = subtotal + tax
 *   deposit  = round(total × deposit %)
 *
 * Pure and store-free: the panel, the preview, the client's page and the
 * installer's view of an acceptance all call the same functions.
 */
import { type PatternType } from '@tileflow/geometry';
import { ordersArea } from '../../utils/boxes';
import type { AreaUnit, ExtraItem, OptionItem, OptionPrices, OptionSurface } from './types';

export const MM2_PER: Record<AreaUnit, number> = { m2: 1_000_000, ft2: 92_903.04 };
export const AREA_LABEL: Record<AreaUnit, string> = { m2: 'm²', ft2: 'ft²' };

/** ⌊a ÷ b + ½⌋ for non-negative integers — exact, no floating-point half cases. */
const roundDiv = (a: number, b: number) => Math.floor((2 * a + b) / (2 * b));

/** A price in whole cents. Via thousandths so 1.005 is 101, not 100. */
export function toCents(x: number): number {
  return Math.round(Math.round(x * 1000) / 10);
}

/** To two decimals — what a quantity is shown as, and so what it is multiplied as. */
export const round2 = (x: number) => Math.round(x * 100) / 100;

/** An area in the proposal's unit, to 2 dp. */
export const areaQty = (mm2: number, unit: AreaUnit) => round2(mm2 / MM2_PER[unit]);

/** 027 — lengths follow the area unit: m with m², ft with ft². */
export const MM_PER: Record<AreaUnit, number> = { m2: 1000, ft2: 304.8 };
export const LENGTH_UNIT: Record<AreaUnit, string> = { m2: 'm', ft2: 'ft' };

/** A length in the proposal's unit, to 2 dp. */
export const lenQty = (mm: number, unit: AreaUnit) => round2(mm / MM_PER[unit]);

/** qty × price, in cents: qty in hundredths times price in cents, over 100, rounded once. */
export function lineCents(qty: number, unitPrice: number): number {
  return roundDiv(Math.round(qty * 100) * toCents(unitPrice), 100);
}

/** `pct` % of `cents`, rounded to the cent; pct to 2 dp (basis points). */
export function pctOf(cents: number, pct: number): number {
  return roundDiv(cents * Math.round(pct * 100), 10_000);
}

export interface CostLine {
  key: string;
  label: string;
  qty: number;
  /** "tiles", "m²", "boxes", "hour" … */
  unit: string;
  unitPrice: number;
  /** Cents; null when it cannot be costed (no price, or per box without a box size) */
  amount: number | null;
  /** Why it is not costed, for the installer */
  gap?: string;
}

export interface SurfaceCost {
  surfaceId: string;
  name: string;
  kind: 'floor' | 'wall';
  lines: CostLine[];
}

export interface ExtraLine extends CostLine {
  id: string;
  kind: ExtraItem['kind'];
  /** Counted in the total: included, or optional and ticked */
  on: boolean;
}

export interface OptionCost {
  groups: SurfaceCost[];
  /** 027 — lines not tied to one room or run: materials, drain, demolition … */
  job: CostLine[];
  extras: ExtraLine[];
  /** Cents */
  subtotal: number;
  tax: number;
  total: number;
  deposit: number;
  /** Lines that could not be costed — a visible gap, never a placeholder (AC-2.6) */
  gaps: number;
  /** Tiled area of the option, mm² */
  areaMm2: number;
}

export interface Terms {
  areaUnit: AreaUnit;
  taxPct: number;
  depositPct: number;
}

const tiles = (n: number) => (n === 1 ? 'tile' : 'tiles');

/** 035 — on sheets, what is charged is what is bought: whole sheets, however they are priced. */
function sheetTileLine(s: Pick<OptionSurface, 'id' | 'boxes'>, sheets: NonNullable<OptionSurface['sheets']>, price: OptionPrices['tile'][string] | undefined, unit: AreaUnit): CostLine {
  const n = sheets.counts.reduce((a, x) => a + x, 0);
  const key = `${s.id}:tile`;
  const line = (qty: number, u: string): CostLine => ({ key, label: qty > 0 ? 'Tiles' : 'Tiles (from sheets already counted)', qty, unit: u, unitPrice: price!.amount, amount: lineCents(qty, price!.amount) });
  const inSheets = n === 1 ? 'sheet' : 'sheets';
  if (!price) return { key, label: 'Tiles', qty: n, unit: inSheets, unitPrice: 0, amount: null, gap: 'No tile price — not costed' };
  if (price.per === 'sheet') return line(n, inSheets);
  if (price.per === 'area') return line(areaQty(n * sheets.areaMm2, unit), AREA_LABEL[unit]);
  if (price.per === 'tile') return line(n * sheets.pieces, tiles(n * sheets.pieces));
  if (s.boxes === null) return { key, label: 'Tiles', qty: n, unit: inSheets, unitPrice: price.amount, amount: null, gap: 'Priced per box, but the sheets per box are not set — not costed' };
  return line(s.boxes, s.boxes === 1 ? 'box' : 'boxes');
}

/** The tile line for one surface. */
export function tileLine(s: Pick<OptionSurface, 'id' | 'tile' | 'product' | 'orders' | 'boxes' | 'perBox' | 'sheets'>, prices: OptionPrices, unit: AreaUnit): CostLine {
  const order = s.orders.reduce((a, n) => a + n, 0);
  const price = prices.tile[s.product];
  if (s.sheets) return sheetTileLine(s, s.sheets, price, unit);
  const label = `Tiles`;
  if (price?.per === 'sheet') {
    return { key: `${s.id}:tile`, label, qty: order, unit: tiles(order), unitPrice: price.amount, amount: null, gap: 'Priced per sheet, but this tile was not on sheets when captured — not costed' };
  }
  if (!price) return { key: `${s.id}:tile`, label, qty: order, unit: tiles(order), unitPrice: 0, amount: null, gap: 'No tile price — not costed' };
  if (price.per === 'box') {
    if (s.boxes === null) {
      return { key: `${s.id}:tile`, label, qty: order, unit: tiles(order), unitPrice: price.amount, amount: null, gap: 'Priced per box, but the box size is not set — not costed' };
    }
    // 041 — a baseboard cut from the floor tile can fit in the floor's boxes.
    return { key: `${s.id}:tile`, label: s.boxes === 0 && order > 0 ? 'Tiles (from boxes already counted)' : label, qty: s.boxes, unit: s.boxes === 1 ? 'box' : 'boxes', unitPrice: price.amount, amount: lineCents(s.boxes, price.amount) };
  }
  if (price.per === 'area') {
    // 017 — a windmill or Versailles order is per size: each its own face.
    const qty = areaQty(ordersArea({ ...s.tile, pattern: s.tile.pattern as PatternType }, s.orders), unit);
    return { key: `${s.id}:tile`, label, qty, unit: AREA_LABEL[unit], unitPrice: price.amount, amount: lineCents(qty, price.amount) };
  }
  return { key: `${s.id}:tile`, label, qty: order, unit: tiles(order), unitPrice: price.amount, amount: lineCents(order, price.amount) };
}

/** Cost an option: its surfaces' tile and labour lines, then the proposal's extras. */
export function costOption(
  option: { surfaces: Pick<OptionSurface, 'id' | 'kind' | 'name' | 'tile' | 'product' | 'orders' | 'boxes' | 'perBox' | 'areaMm2' | 'nicheMm2' | 'sheets'>[]; prices: OptionPrices },
  extras: ExtraItem[],
  terms: Terms,
  /** Optional extras the client ticked; omitted = each one's default */
  ticked?: ReadonlySet<string>
): OptionCost {
  const unit = terms.areaUnit;
  const items = option.prices.items ?? [];
  const ids = new Set(option.surfaces.map((s) => s.id));
  const itemLine = (it: OptionItem): CostLine => {
    const qty = round2(it.qty);
    return { key: `item:${it.id}`, label: it.label, qty, unit: it.unit, unitPrice: it.unitPrice, amount: lineCents(qty, it.unitPrice) };
  };
  const groups: SurfaceCost[] = option.surfaces.map((s) => {
    const lines = [tileLine(s, option.prices, unit)];
    // 027 — walls take the wall rate when there is one; without it, 022's single rate.
    const rate = s.kind === 'wall' && option.prices.labourWall !== undefined ? option.prices.labourWall : option.prices.labour;
    // 032 — a niche priced each has the work inside it in that price.
    const priced = s.nicheMm2 && items.some((it) => it.ref === 'niche' && it.qty > 0 && (it.surfaceId === null || it.surfaceId === s.id || s.id.startsWith(`${it.surfaceId}:`)));
    const worked = s.areaMm2 - (priced ? s.nicheMm2! : 0);
    if (rate !== null && worked > 0) {
      const qty = areaQty(worked, unit);
      lines.push({ key: `${s.id}:labour`, label: 'Installation labour', qty, unit: AREA_LABEL[unit], unitPrice: rate, amount: lineCents(qty, rate) });
    }
    for (const it of items) if (it.surfaceId === s.id) lines.push(itemLine(it));
    return { surfaceId: s.id, name: s.name, kind: s.kind, lines };
  });
  const job = items.filter((it) => it.surfaceId === null || !ids.has(it.surfaceId)).map(itemLine);
  const areaMm2 = tiledArea(option.surfaces);
  const extraLines: ExtraLine[] = extras.map((e) => {
    const qty = e.qtyMode === 'area' ? areaQty(areaMm2, unit) : round2(e.qty);
    const on = e.kind === 'included' ? true : ticked ? ticked.has(e.id) : e.kind === 'optional-on';
    return {
      key: `extra:${e.id}`,
      id: e.id,
      kind: e.kind,
      on,
      label: e.name,
      qty,
      unit: e.qtyMode === 'area' ? AREA_LABEL[unit] : e.unit,
      unitPrice: e.unitPrice,
      amount: lineCents(qty, e.unitPrice),
    };
  });
  let subtotal = 0;
  let gaps = 0;
  for (const g of groups) for (const l of g.lines) l.amount === null ? gaps++ : (subtotal += l.amount);
  for (const l of job) if (l.amount !== null) subtotal += l.amount;
  for (const l of extraLines) if (l.on && l.amount !== null) subtotal += l.amount;
  const tax = pctOf(subtotal, terms.taxPct);
  const total = subtotal + tax;
  return { groups, job, extras: extraLines, subtotal, tax, total, deposit: pctOf(total, terms.depositPct), gaps, areaMm2 };
}

/** "$1,234.56" — the currency symbol is display only; nothing is converted. */
export function formatMoney(cents: number, currency: string): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '−' : ''}${currency}${whole}.${frac}`;
}

/** A unit price as typed: "$3.5" shows as "$3.50". */
export const formatPrice = (x: number, currency: string) => formatMoney(toCents(x), currency);

/** "2 decimals, no trailing zeros": 12.5, 3, 0.75. */
export const formatQty = (x: number) => String(round2(x));

/** Floors and walls. 041 — not a baseboard: the same floor has the same area with one and without, and is charged the same extras. */
const tiledArea = (surfaces: Pick<OptionSurface, 'id' | 'areaMm2'>[]) => surfaces.reduce((a, s) => a + (s.id.endsWith(':base') ? 0 : s.areaMm2), 0);

/** Order totals for a card: tiles placed, ordered and boxes over every surface. */
export function optionFigures(surfaces: Pick<OptionSurface, 'id' | 'placed' | 'orders' | 'boxes' | 'areaMm2' | 'wastePct' | 'sheets'>[]) {
  const placed = surfaces.reduce((a, s) => a + s.placed, 0);
  const order = surfaces.reduce((a, s) => a + s.orders.reduce((b, n) => b + n, 0), 0);
  const known = surfaces.every((s) => s.boxes !== null);
  const boxes = known ? surfaces.reduce((a, s) => a + (s.boxes ?? 0), 0) : null;
  const area = surfaces.reduce((a, s) => a + s.areaMm2, 0);
  // Waste across the option, weighted by area — each surface's % is the engine's.
  const waste = area > 0 ? surfaces.reduce((a, s) => a + s.wastePct * s.areaMm2, 0) / area : 0;
  // 035 — sheets over the option, and the pieces of what is not on them.
  const sheets = surfaces.reduce((a, s) => a + (s.sheets?.counts.reduce((b, n) => b + n, 0) ?? 0), 0);
  const loose = surfaces.reduce((a, s) => a + (s.sheets ? 0 : s.orders.reduce((b, n) => b + n, 0)), 0);
  return { placed, order, sheets, loose, boxes, areaMm2: tiledArea(surfaces), wastePct: Math.round(waste * 10) / 10 };
}

/** What an option buys: "594", "17 sheets (594 tiles)", "92 tiles + 17 sheets (594 tiles)". */
export function orderWords(f: Pick<ReturnType<typeof optionFigures>, 'order' | 'sheets' | 'loose'>): string {
  if (!f.sheets) return String(f.order);
  const sheets = `${f.sheets} ${f.sheets === 1 ? 'sheet' : 'sheets'} (${f.order - f.loose} ${tiles(f.order - f.loose)})`;
  return f.loose ? `${f.loose} ${tiles(f.loose)} + ${sheets}` : sheets;
}
