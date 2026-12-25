/**
 * 029 — what a job needs besides tile: one list for the Materials panel, the
 * supplier order and the set-out sheet. A thinset or grout in My prices (027)
 * wins for the surfaces it is used on; the engine works out the rest. Pure.
 */
import {
  groutBags,
  groutNeeds,
  NOTCHES,
  thinsetNeeds,
  wholeBags,
  type MaterialSetting,
  type MaterialSurface,
  type NotchId,
  type PatternType,
} from '@tileflow/geometry';
import { materialItem } from '../components/Proposal/fill';
import { areaQty } from '../components/Proposal/math';
import type { PriceList } from '../components/Proposal/priceList';
import type { OptionSurface } from '../components/Proposal/types';
import type { MeasurementSystem } from './measurements';

export interface MaterialLine {
  /** 'Thinset', 'Grout bags' (a sheet has a 'Grout' row for the joint), or the product's name — for a narrow column */
  short: string;
  name: string;
  qty: number;
  unit: string;
  /** Unrounded: "2.4 bags of 50 lb", "6.1 lb" */
  need: string;
  /** What the figure rests on, in plain words */
  how: string;
  /** From the layout, or from the installer's own coverage in My prices */
  source: 'computed' | 'list';
  kind: 'thinset' | 'grout' | 'membrane' | 'other';
  /** 037 — a computed bag's weight, lb or kg */
  bag?: number;
  /** 037 — My prices' price for one, 0 when it has none */
  price?: number;
}

type Surface = Pick<OptionSurface, 'kind' | 'name' | 'areaMm2' | 'tile' | 'product' | 'look'>;

export const notchName = (id: NotchId, system: MeasurementSystem) => NOTCHES.find((n) => n.id === id)![system];

const bags = (n: number, size: number, system: MeasurementSystem) => `${n === 1 ? 'bag' : 'bags'} (${size} ${system === 'imperial' ? 'lb' : 'kg'})`;
/** To a decimal, but never "0.0" of something that is needed. */
const about = (n: number) => (n < 0.1 ? 'under 0.1' : n.toFixed(1));
const where = (names: string[]) => [...new Set(names)].join(', ');

export function materialLines(surfaces: Surface[], settings: Record<string, MaterialSetting>, list: PriceList | null, system: MeasurementSystem): MaterialLine[] {
  const typed = list?.materials ?? [];
  // Counted once: where My prices has one, that is the one bought.
  const left = (kind: 'thinset' | 'grout'): MaterialSurface[] =>
    surfaces
      .filter((s) => !typed.some((m) => m.kind === kind && (m.on === 'all' || m.on === s.kind)))
      .map((s) => ({ name: s.name, areaMm2: s.areaMm2, product: s.product, groutColour: s.look.grout, tile: { ...s.tile, pattern: s.tile.pattern as PatternType } }));

  const thinset = thinsetNeeds(left('thinset'), settings).map((n): MaterialLine => {
    const qty = wholeBags(n.bags);
    const size = system === 'imperial' ? 50 : 20;
    return {
      short: 'Thinset',
      name: n.large ? 'Thinset — large and heavy tile mortar' : 'Thinset',
      qty,
      unit: bags(qty, size, system),
      need: `${about(n.bags)} bags of ${size} ${system === 'imperial' ? 'lb' : 'kg'}`,
      how: n.notches.map((x) => notchName(x, system)).join(' and '),
      source: 'computed',
      kind: 'thinset',
      bag: size,
    };
  });
  const colours = groutNeeds(left('grout'), settings);
  const grout = colours.map((n): MaterialLine => {
    const b = groutBags(n.kg, system);
    return {
      short: 'Grout bags',
      name: colours.length > 1 ? `Grout — ${where(n.surfaces)}` : 'Grout',
      qty: b.bags,
      unit: bags(b.bags, b.size, system),
      need: `${about(b.need)} ${system === 'imperial' ? 'lb' : 'kg'}`,
      how: 'incl. 10 % waste',
      source: 'computed',
      kind: 'grout',
      bag: b.size,
    };
  });
  const own = typed
    .map((m) => ({ m, it: materialItem(m, surfaces, list!) }))
    .filter((x): x is { m: (typeof typed)[number]; it: NonNullable<ReturnType<typeof materialItem>> } => x.it !== null)
    .map(({ m, it }): MaterialLine => ({
      short: { thinset: 'Thinset', grout: 'Grout bags', membrane: 'Membrane', other: m.name.trim() || 'Material' }[m.kind],
      name: it.label,
      qty: it.qty,
      unit: it.unit,
      need: `${about(surfaces.filter((s) => m.on === 'all' || s.kind === m.on).reduce((a, s) => a + areaQty(s.areaMm2, list!.unit), 0) / m.coverage)} ${m.unit.trim() || 'unit'}`,
      how: `your coverage in My prices, ${m.coverage} ${list!.unit === 'm2' ? 'm²' : 'ft²'} each`,
      source: 'list',
      kind: m.kind,
      price: m.price,
    }));
  return [...own, ...thinset, ...grout];
}

/**
 * A sheet page's row. With other rooms or runs in the job it is that page's
 * need, unrounded: whole bags per page would add up to more than the job buys.
 */
export const materialNeed = (m: MaterialLine, oneOfSeveral: boolean) => (oneOfSeveral ? `${m.need}, ${m.how}` : `${m.qty} ${m.unit} · needs ${m.need}, ${m.how}`);
