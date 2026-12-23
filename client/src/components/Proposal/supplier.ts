/**
 * 027 R3 — what to order from the supplier, for an option or the current
 * design: every quantity from the captured surfaces (015's order with its
 * overage, boxes by 015's resolver), plus the project's attic stock and the
 * materials from My prices. Plain text, CSV and a `mailto:` draft. Pure.
 */
import { type PatternType } from '@tileflow/geometry';
import { boxesFor, orderFaces } from '../../utils/boxes';
import { lineNames, projectAttic, type AtticStock } from '../../utils/order';
import { AREA_LABEL, areaQty, formatQty } from './math';
import { boxesByCoverage, listProductKey, materialItem } from './fill';
import type { PriceList } from './priceList';
import type { AreaUnit, OptionSurface } from './types';

export interface SupplierTileLine {
  name: string;
  size: string;
  /** "Light" / "Dark" for a checkerboard's colours */
  colour: string;
  pieces: number;
  perBox: number | null;
  boxes: number | null;
  /** Area of the pieces ordered, in the order's unit, 2 dp */
  area: number;
}

export interface SupplierOrder {
  unit: AreaUnit;
  tiles: SupplierTileLine[];
  /** Spare kept for repairs (015): its own lines, never folded into the order */
  attic: { name: string; tiles: number | null; boxes: number | null }[];
  materials: { name: string; qty: number; unit: string }[];
  /** Plain sentences: a size without a box size, and so on */
  notes: string[];
}

type Sized = Pick<OptionSurface, 'kind' | 'product' | 'tile' | 'orders' | 'perBox' | 'areaMm2'>;

/**
 * One line per product, per surface kind (a 12 × 24 on the floor and on a wall
 * are bought as two products, as 015's takeoff does) and per colour. Boxes are
 * counted on the combined order of the line: ⌈(a + b) ÷ n⌉ (012 AC-3.3).
 */
export function supplierOrder(
  surfaces: Sized[],
  opts: { list: PriceList | null; attic: Record<string, AtticStock>; boxSizes: Record<string, number>; unit: AreaUnit; sizeName: (s: Sized) => string; /** 029 — `materialLines`; without it, My prices' materials only */ materials?: SupplierOrder['materials'] }
): SupplierOrder {
  const { list, unit } = opts;
  const products = new Map((list?.products ?? []).map((p) => [listProductKey(p), p]));
  const acc = new Map<string, { s: Sized; colour: number | null; pieces: number }>();
  for (const s of surfaces) {
    s.orders.forEach((n, i) => {
      const colour = s.orders.length > 1 ? i : null;
      const id = `${s.product}|${s.kind}|${colour ?? ''}`;
      const a = acc.get(id) ?? { s, colour, pieces: 0 };
      a.pieces += n;
      acc.set(id, a);
    });
  }
  const notes: string[] = [];
  const tiles: SupplierTileLine[] = [];
  const boxSizes: Record<string, number> = { ...opts.boxSizes };
  for (const { s, colour, pieces } of acc.values()) {
    const p = products.get(s.product);
    const perBox = s.perBox ?? opts.boxSizes[s.product] ?? p?.perBox ?? null;
    if (perBox !== null && boxSizes[s.product] === undefined) boxSizes[s.product] = perBox;
    const face = orderFaces({ ...s.tile, pattern: s.tile.pattern as PatternType }, s.orders.length)[colour ?? 0];
    let boxes = perBox !== null ? boxesFor(pieces, perBox)?.boxes ?? null : null;
    if (boxes === null && p?.coverage) boxes = boxesByCoverage({ orders: [pieces], tile: { width: Math.sqrt(face), height: Math.sqrt(face), grout: s.tile.grout, pattern: 'grid' } }, p.coverage, list!.unit);
    if (boxes === null) notes.push(`${p?.name || opts.sizeName(s)}: no box size — order by the piece, or set Per box.`);
    tiles.push({
      name: (p?.name || `${opts.sizeName(s)} tile`) + (s.kind === 'wall' ? ' (walls)' : ''),
      size: opts.sizeName(s),
      colour: colour === null ? '' : lineNames({ ...s.tile, pattern: s.tile.pattern as PatternType })[colour] ?? '',
      pieces,
      perBox,
      boxes,
      area: areaQty(pieces * face, unit),
    });
  }
  const attic = projectAttic(
    surfaces.map((s) => ({ tileConfig: { width: s.tile.width, height: s.tile.height, pattern: s.tile.pattern as PatternType } })),
    boxSizes,
    opts.attic
  ).map((a) => {
    const s = surfaces.find((x) => x.product === a.key)!;
    return { name: `Spare for repairs — ${products.get(a.key)?.name || opts.sizeName(s)}${a.colours > 1 ? ', each colour' : ''}`, tiles: a.tiles, boxes: a.boxes };
  });
  const materials = opts.materials?.map(({ name, qty, unit: u }) => ({ name, qty, unit: u })) ?? (list?.materials ?? [])
    .map((m) => materialItem(m, surfaces, list!))
    .filter((it): it is NonNullable<typeof it> => it !== null)
    .map((it) => ({ name: it.label, qty: it.qty, unit: it.unit }));
  return { unit, tiles, attic, materials, notes };
}

const boxText = (l: SupplierTileLine) => (l.boxes === null ? '' : `${l.boxes} ${l.boxes === 1 ? 'box' : 'boxes'}${l.perBox ? ` of ${l.perBox}` : ''}`);

/** The order as plain lines, for the clipboard and the email. */
export function orderText(o: SupplierOrder, heading: string): string {
  const u = AREA_LABEL[o.unit];
  const lines = [heading, ''];
  for (const l of o.tiles) {
    const parts = [l.name, l.colour, `${l.pieces} pcs`, boxText(l), `${formatQty(l.area)} ${u}`].filter(Boolean);
    lines.push(`- ${parts.join(' · ')}`);
  }
  for (const a of o.attic) lines.push(`- ${a.name}: ${[a.tiles !== null ? `${a.tiles} pcs` : '', a.boxes !== null ? `${a.boxes} ${a.boxes === 1 ? 'box' : 'boxes'}` : ''].filter(Boolean).join(' · ')}`);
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
  const rows: (string | number | null)[][] = [['Item', 'Size', 'Colour', 'Pieces', 'Boxes', 'Per box', `Area (${u})`, 'Quantity', 'Unit']];
  for (const l of o.tiles) rows.push([l.name, l.size, l.colour, l.pieces, l.boxes, l.perBox, formatQty(l.area), l.pieces, 'pcs']);
  for (const a of o.attic) rows.push([a.name, '', '', a.tiles, a.boxes, null, null, a.tiles ?? a.boxes, a.tiles !== null ? 'pcs' : 'boxes']);
  for (const m of o.materials) rows.push([m.name, '', '', null, null, null, null, m.qty, m.unit]);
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
