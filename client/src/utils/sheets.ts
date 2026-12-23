/**
 * 035 — tile sold on mesh-backed sheets: whole sheets for the job, once per
 * product. `withSheets` shares them out over the captured surfaces and
 * `sheetLines` adds them up again, so a card, the takeoff, the set-out sheet, an
 * option and the supplier order quote one total. The rule is the engine's. Pure.
 */
import { sheetArea, sheetNeed, sheetsFit, shareWhole, type PatternType, type SheetSetting, type TileConfig } from '@tileflow/geometry';
import type { OptionSurface } from '../components/Proposal/types';
import { lineNames } from './order';

type Counted = Pick<OptionSurface, 'id' | 'kind' | 'name' | 'product' | 'tile' | 'look' | 'orders' | 'areaMm2' | 'sheets'>;

/** What is bought as one: a size in a colour. A checkerboard's colours and a chevron's hands are apart, as boxes are (013). */
const groupOf = (s: Pick<Counted, 'product' | 'look' | 'orders'>, i: number) =>
  `${s.product}|${s.orders.length > 1 ? i : ''}|${((i === 1 && s.look.color2) || s.look.color).toUpperCase()}`;

/** Whole units over the surfaces, each group adding up to its need rounded up once. */
function share<T extends Counted>(surfaces: T[], needOf: (s: T, i: number) => number): Map<T, number[]> {
  const groups = new Map<string, { s: T; i: number }[]>();
  for (const s of surfaces) s.orders.forEach((_, i) => groups.set(groupOf(s, i), [...(groups.get(groupOf(s, i)) ?? []), { s, i }]));
  const out = new Map<T, number[]>(surfaces.map((s) => [s, s.orders.map(() => 0)]));
  for (const g of groups.values()) shareWhole(g.map(({ s, i }) => needOf(s, i))).forEach((n, k) => (out.get(g[k].s)![g[k].i] = n));
  return out;
}

/** Sheets per box known: boxes for the job's whole sheets, shared out the same way. */
export function withSheetBoxes(surfaces: OptionSurface[], product: string, perBox: number): OptionSurface[] {
  const on = surfaces.filter((s) => s.sheets && s.product === product);
  const boxes = share(on, (s, i) => s.sheets!.counts[i] / perBox);
  return surfaces.map((s) => {
    const n = boxes.get(s);
    return n ? { ...s, perBox: s.sheets!.pieces * perBox, boxes: n.reduce((a, b) => a + b, 0), sheets: { ...s.sheets!, perBox } } : s;
  });
}

/** Puts `sheets` on each surface whose product is sold on them; the others are returned as they are. */
export function withSheets(surfaces: OptionSurface[], settings: Record<string, SheetSetting> | undefined): OptionSurface[] {
  const tileOf = (s: OptionSurface) => ({ ...s.tile, pattern: s.tile.pattern as PatternType });
  const setting = (s: OptionSurface) => (sheetsFit(tileOf(s)) ? settings?.[s.product] : undefined);
  const on = surfaces.filter(setting);
  if (!on.length) return surfaces;
  const needs = new Map(on.map((s) => [s, sheetNeed(s.orders, s.areaMm2, s.bufferPct ?? 0, setting(s)!.pieces, sheetArea(tileOf(s), setting(s)!))]));
  const counts = share(on, (s, i) => needs.get(s)![i]);
  let out = surfaces.map((s): OptionSurface => {
    const set = setting(s);
    if (!set) return s;
    const round = (x: number) => Math.round(x * 1e4) / 1e4;
    return { ...s, perBox: null, boxes: null, sheets: { pieces: set.pieces, areaMm2: round(sheetArea(tileOf(s), set)), perBox: null, needs: needs.get(s)!.map(round), counts: counts.get(s)! } };
  });
  for (const [product, set] of Object.entries(settings!)) if (set.perBox) out = withSheetBoxes(out, product, set.perBox);
  return out;
}

export interface SheetLine {
  id: string;
  product: string;
  tile: OptionSurface['tile'];
  /** "Light", "Left" …; empty for one */
  colour: string;
  on: 'floor' | 'wall' | 'both';
  /** Pieces on a sheet, and what it covers (mm²) */
  pieces: number;
  areaMm2: number;
  perBox: number | null;
  /** For the job */
  order: number;
  sheets: number;
  boxes: number | null;
  /** Of that, for the surfaces asked about: pieces, and sheets unrounded */
  ownOrder: number;
  ownNeed: number;
  /** The other surfaces that take from the same sheets */
  others: string[];
}

/** The job's sheets per product; with `only`, just the products those surfaces use. */
export function sheetLines(surfaces: Counted[], only: (id: string) => boolean = () => true): SheetLine[] {
  const out = new Map<string, SheetLine & { used: boolean }>();
  for (const s of surfaces) {
    if (!s.sheets) continue;
    const { pieces, areaMm2, perBox, needs, counts } = s.sheets;
    const own = only(s.id);
    s.orders.forEach((n, i) => {
      const id = groupOf(s, i);
      const l = out.get(id) ?? {
        id, product: s.product, tile: s.tile, colour: s.orders.length > 1 ? lineNames({ ...s.tile, pattern: s.tile.pattern as PatternType } as TileConfig)[i] ?? '' : '',
        on: s.kind, pieces, areaMm2, perBox, order: 0, sheets: 0, boxes: null, ownOrder: 0, ownNeed: 0, others: [], used: false,
      };
      if (l.on !== s.kind) l.on = 'both';
      l.order += n;
      l.sheets += counts[i];
      if (own) {
        l.used = true;
        l.ownOrder += n;
        l.ownNeed += needs[i];
      } else if (!l.others.includes(s.name)) l.others.push(s.name);
      out.set(id, l);
    });
  }
  return [...out.values()].filter((l) => l.used).map(({ used: _u, ...l }) => ({ ...l, boxes: l.perBox ? Math.ceil(l.sheets / l.perBox) : null }));
}

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const sheetsText = (count: number) => n(count, 'sheet');
/** "15.97", "0.4": a need, before rounding — never "0" of something needed. */
export const needText = (x: number) => (x < 0.1 ? 'under 0.1' : (Math.round(x * 10) / 10).toFixed(1));

/** "17 sheets of 36 · 2 boxes of 10" — what to buy. */
export const buyText = (l: Pick<SheetLine, 'sheets' | 'pieces' | 'boxes' | 'perBox'>) =>
  `${sheetsText(l.sheets)} of ${l.pieces}${l.boxes !== null ? ` · ${n(l.boxes, 'box', 'boxes')} of ${l.perBox}` : ''}`;

/**
 * One room's or run's row. On its own it is what to buy: "17 sheets of 36". Shared, it leads with
 * its need, so that adding pages up does not buy the job's sheets twice (as 029's bags):
 * "16.5 of the job’s 21 sheets of 36", then "575 tiles, shared with Shower — niche".
 */
export function rowText(l: SheetLine): { buy: string; more: string } {
  const tiles = n(l.ownOrder, 'tile');
  return l.others.length ? { buy: `${needText(l.ownNeed)} of the job’s ${buyText(l)}`, more: `${tiles}, shared with ${l.others.join(', ')}` } : { buy: buyText(l), more: tiles };
}
/** Over a card's total: whose it is. */
export const buyLabel = (lines: SheetLine[]) => (lines.some((l) => l.others.length) ? 'Sheets for the whole job, incl.' : 'Sheets to buy, incl.');

/** "23 sheets · 3 boxes": the order and the attic stock, each boxed on its own (015). */
export function toBuyText(lines: SheetLine[], attic: { sheets: number | null; boxes: number | null }): string {
  const boxes = attic.boxes !== null && lines.every((l) => l.boxes !== null) ? lines.reduce((a, l) => a + l.boxes!, attic.boxes) : null;
  return `${sheetsText(lines.reduce((a, l) => a + l.sheets, attic.sheets ?? 0))}${boxes !== null ? ` · ${n(boxes, 'box', 'boxes')}` : ''}`;
}

/** Order rows for paper and phone. */
export const sheetRows = (lines: SheetLine[], name: (l: SheetLine) => string = () => '') =>
  lines.map((l) => ({ id: l.id, k: [name(l) || 'Sheets', l.colour].filter(Boolean).join(', '), ...rowText(l) }));

/** Box sizes in pieces: for the order (a product on sheets has none — its sheets are boxed), and for attic stock. */
export function sheetBoxSizes(boxSizes: Record<string, number>, sheets: Record<string, SheetSetting> | undefined) {
  const order = { ...boxSizes };
  for (const k of Object.keys(sheets ?? {})) delete order[k];
  const attic = { ...order };
  for (const [k, s] of Object.entries(sheets ?? {})) if (s.perBox) attic[k] = s.pieces * s.perBox;
  return { order, attic };
}
