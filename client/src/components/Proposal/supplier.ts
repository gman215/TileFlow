/**
 * 027 R3 — what to order from the supplier, for an option or the current
 * design: every quantity from the captured surfaces (015's order with its
 * overage, boxes by 015's resolver), plus the project's attic stock and the
 * materials from My prices. Plain text, CSV and a `mailto:` draft. Pure.
 */
import { boughtWith } from '../../utils/stairOrder';
import { type PatternType } from '@tileflow/geometry';
import { boxesFor, orderFaces } from '../../utils/boxes';
import { lineNames, projectAttic, type AtticStock } from '../../utils/order';
import { sheetLines, type SheetLine } from '../../utils/sheets';
import { AREA_LABEL, areaQty, formatQty } from './math';
import { boxesByCoverage, listProductKey, materialItem } from './fill';
import type { PriceList } from './priceList';
import type { AreaUnit, OptionSurface } from './types';

export interface SupplierTileLine {
  name: string;
  /** 037 — 012's product key, and where it is laid */
  product: string;
  on: 'floor' | 'wall' | 'both';
  size: string;
  /** "Light" / "Dark" for a checkerboard's colours */
  colour: string;
  pieces: number;
  perBox: number | null;
  boxes: number | null;
  /** 035 — whole sheets, and pieces on one; null when sold by the piece */
  sheets: number | null;
  perSheet: number | null;
  /** Area of the pieces ordered, in the order's unit, 2 dp */
  area: number;
}

export interface SupplierOrder {
  unit: AreaUnit;
  tiles: SupplierTileLine[];
  /** Spare kept for repairs (015): its own lines, never folded into the order */
  attic: { name: string; /** 037 */ product: string; tiles: number | null; boxes: number | null; /** 035 */ sheets?: number }[];
  materials: { name: string; qty: number; unit: string }[];
  /** Plain sentences: a size without a box size, and so on */
  notes: string[];
}

type Sized = Pick<OptionSurface, 'id' | 'name' | 'look' | 'sheets' | 'kind' | 'product' | 'tile' | 'orders' | 'perBox' | 'areaMm2'>;

/**
 * One line per product, per surface kind (a 12 × 24 on the floor and on a wall
 * are bought as two products, as 015's takeoff does) and per colour. Boxes are
 * counted on the combined order of the line: ⌈(a + b) ÷ n⌉ (012 AC-3.3). A
 * product on sheets (035) is one line for floor and walls, as it was captured.
 */
export function supplierOrder(
  surfaces: Sized[],
  opts: { list: PriceList | null; attic: Record<string, AtticStock>; boxSizes: Record<string, number>; unit: AreaUnit; sizeName: (s: Sized) => string; /** 029 — `materialLines`; without it, My prices' materials only */ materials?: SupplierOrder['materials'] }
): SupplierOrder {
  const { list, unit } = opts;
  const products = new Map((list?.products ?? []).map((p) => [listProductKey(p), p]));
  const acc = new Map<string, { s: Sized; colour: number | null; pieces: number; sheet?: SheetLine }>();
  for (const s of surfaces) {
    if (s.sheets) {
      for (const l of sheetLines(surfaces, (id) => id === s.id)) acc.set(`sheet|${l.id}`, { s, colour: null, pieces: l.order, sheet: l });
      continue;
    }
    s.orders.forEach((n, i) => {
      const colour = s.orders.length > 1 ? i : null;
      // 042 — risers in their treads' tile are more of it: one line, one lot of boxes.
      const id = `${s.product}|${boughtWith(s, surfaces)?.kind ?? s.kind}|${colour ?? ''}`;
      const a = acc.get(id) ?? { s, colour, pieces: 0 };
      a.pieces += n;
      acc.set(id, a);
    });
  }
  const notes: string[] = [];
  const tiles: SupplierTileLine[] = [];
  const boxSizes: Record<string, number> = { ...opts.boxSizes };
  for (const { s, colour, pieces, sheet } of acc.values()) {
    const p = products.get(s.product);
    if (sheet) {
      tiles.push({
        name: (p?.name || `${opts.sizeName(s)} tile`) + { floor: '', wall: ' (walls)', both: ' (floor and walls)' }[sheet.on],
        product: s.product,
        on: sheet.on,
        size: opts.sizeName(s),
        colour: sheet.colour,
        pieces,
        perBox: s.perBox,
        boxes: sheet.boxes,
        sheets: sheet.sheets,
        perSheet: sheet.pieces,
        area: areaQty(sheet.sheets * sheet.areaMm2, unit),
      });
      if (s.perBox !== null) boxSizes[s.product] = s.perBox;
      else delete boxSizes[s.product];
      continue;
    }
    const perBox = s.perBox ?? opts.boxSizes[s.product] ?? p?.perBox ?? null;
    if (perBox !== null && boxSizes[s.product] === undefined) boxSizes[s.product] = perBox;
    const face = orderFaces({ ...s.tile, pattern: s.tile.pattern as PatternType }, s.orders.length)[colour ?? 0];
    let boxes = perBox !== null ? boxesFor(pieces, perBox)?.boxes ?? null : null;
    if (boxes === null && p?.coverage) boxes = boxesByCoverage({ orders: [pieces], tile: { width: Math.sqrt(face), height: Math.sqrt(face), grout: s.tile.grout, pattern: 'grid' } }, p.coverage, list!.unit);
    if (boxes === null) notes.push(`${p?.name || opts.sizeName(s)}: no box size — order by the piece, or set Per box.`);
    tiles.push({
      name: (p?.name || `${opts.sizeName(s)} tile`) + (s.kind === 'wall' ? ' (walls)' : ''),
      product: s.product,
      on: s.kind,
      size: opts.sizeName(s),
      colour: colour === null ? '' : lineNames({ ...s.tile, pattern: s.tile.pattern as PatternType })[colour] ?? '',
      pieces,
      perBox,
      boxes,
      sheets: null,
      perSheet: null,
      area: areaQty(pieces * face, unit),
    });
  }
  const attic = projectAttic(
    surfaces.map((s) => ({ tileConfig: { width: s.tile.width, height: s.tile.height, pattern: s.tile.pattern as PatternType } })),
    boxSizes,
    opts.attic,
    Object.fromEntries(surfaces.flatMap((s) => (s.sheets ? [[s.product, s.sheets]] : [])))
  ).map((a) => {
    const s = surfaces.find((x) => x.product === a.key)!;
    return { name: `Spare for repairs — ${products.get(a.key)?.name || opts.sizeName(s)}${a.colours > 1 ? ', each colour' : ''}`, product: a.key, tiles: a.tiles, boxes: a.boxes, ...(a.sheets !== null ? { sheets: a.sheets } : {}) };
  });
  const materials = opts.materials?.map(({ name, qty, unit: u }) => ({ name, qty, unit: u })) ?? (list?.materials ?? [])
    .map((m) => materialItem(m, surfaces, list!))
    .filter((it): it is NonNullable<typeof it> => it !== null)
    .map((it) => ({ name: it.label, qty: it.qty, unit: it.unit }));
  return { unit, tiles, attic, materials, notes };
}

const boxText = (l: SupplierTileLine) => (l.boxes === null ? '' : `${l.boxes} ${l.boxes === 1 ? 'box' : 'boxes'}${l.perBox ? ` of ${l.perSheet ? `${l.perBox / l.perSheet} sheets` : l.perBox}` : ''}`);
const sheetText = (n: number, of: number | null) => `${n} ${n === 1 ? 'sheet' : 'sheets'}${of ? ` of ${of}` : ''}`;

/** The order as plain lines, for the clipboard and the email. */
export function orderText(o: SupplierOrder, heading: string): string {
  const u = AREA_LABEL[o.unit];
  const lines = [heading, ''];
  for (const l of o.tiles) {
    const parts = [l.name, l.colour, l.sheets !== null ? sheetText(l.sheets, l.perSheet) : '', `${l.pieces} pcs`, boxText(l), `${formatQty(l.area)} ${u}`].filter(Boolean);
    lines.push(`- ${parts.join(' · ')}`);
  }
  for (const a of o.attic) lines.push(`- ${a.name}: ${[a.sheets !== undefined ? sheetText(a.sheets, null) : '', a.tiles !== null ? `${a.tiles} pcs` : '', a.boxes !== null ? `${a.boxes} ${a.boxes === 1 ? 'box' : 'boxes'}` : ''].filter(Boolean).join(' · ')}`);
  if (o.materials.length) {
    lines.push('', 'Materials:');
    for (const m of o.materials) lines.push(`- ${m.name}: ${m.qty} ${m.unit}`);
  }
  lines.push('', 'Tile quantities include spare for cuts and breakage.');
  return lines.join('\n');
}

/** RFC 4180 field: quoted when it holds a comma, a quote or a line break. */
export function csvField(v: string | number | null): string {
  const s = v === null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function orderCsv(o: SupplierOrder): string {
  const u = AREA_LABEL[o.unit];
  // 035 — two more columns, only when something is on sheets: any other order's file is as it was.
  const sheets = o.tiles.some((l) => l.sheets !== null);
  const extra = (n: number | null, per: number | null) => (sheets ? [n, per] : []);
  const rows: (string | number | null)[][] = [['Item', 'Size', 'Colour', 'Pieces', 'Boxes', 'Per box', `Area (${u})`, 'Quantity', 'Unit', ...(sheets ? ['Sheets', 'Per sheet'] : [])]];
  for (const l of o.tiles) rows.push([l.name, l.size, l.colour, l.pieces, l.boxes, l.perBox, formatQty(l.area), l.sheets ?? l.pieces, l.sheets !== null ? 'sheets' : 'pcs', ...extra(l.sheets, l.perSheet)]);
  for (const a of o.attic) {
    rows.push([a.name, '', '', a.tiles, a.boxes, null, null, a.sheets ?? a.tiles ?? a.boxes, a.sheets !== undefined ? 'sheets' : a.tiles !== null ? 'pcs' : 'boxes', ...extra(a.sheets ?? null, null)]);
  }
  for (const m of o.materials) rows.push([m.name, '', '', null, null, null, null, m.qty, m.unit, ...extra(null, null)]);
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

export const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
/** Mail clients cut long `mailto:` links; past this the body says to attach the CSV. */
export const MAILTO_BODY_MAX = 1800;

/** A `mailto:` draft; null for an address that does not look like one. */
export function mailtoHref(email: string, subject: string, body: string): string | null {
  const to = email.trim();
  if (!EMAIL.test(to)) return null;
  const cut = body.length > MAILTO_BODY_MAX ? `${body.slice(0, MAILTO_BODY_MAX).replace(/\n[^\n]*$/, '')}\n…\n(The full list is in the attached CSV.)` : body;
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(cut)}`;
}
