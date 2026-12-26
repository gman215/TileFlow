/**
 * 029 — what a job needs besides tile: one list for the Materials panel, the
 * supplier order and the set-out sheet. A thinset or grout in My prices (027)
 * wins for the surfaces it is used on; the engine works out the rest. Pure.
 */
import {
  BOARD_SHEETS,
  groutBags,
  groutNeeds,
  heatBeds,
  heatNeeds,
  heatSystem,
  NOTCHES,
  placeId,
  settingBeds,
  settingNeeds,
  thinsetNeeds,
  wholeBags,
  type Covered,
  type HeatedRoom,
  type HeatNeed,
  type JobSetting,
  type MaterialSetting,
  type MaterialSurface,
  type NotchId,
  type PatternType,
  type SettingItem,
  type StripKind,
  type SettingNeed,
  type SettingPlace,
  type SettingSurface,
} from '@tileflow/geometry';
import { materialItem } from '../components/Proposal/fill';
import { AREA_LABEL, areaQty, LENGTH_UNIT, lenQty } from '../components/Proposal/math';
import type { ListMaterial, PriceList } from '../components/Proposal/priceList';
import type { OptionSurface } from '../components/Proposal/types';
import { heatWords, isHeater, isHeatMembrane } from './heat';
import type { MeasurementSystem } from './measurements';
import { isStrip, stripLines } from './strips';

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
  /** 040 — which of the job's other items it is; absent for thinset, grout and My prices' own */
  item?: SettingItem | 'heating' | 'strip';
  /** 040 — trim: the length to do, which a price per length is for, mm */
  lengthMm?: number;
}

type Surface = Pick<OptionSurface, 'id' | 'kind' | 'name' | 'areaMm2' | 'tile' | 'product' | 'look' | 'placed' | 'sheets' | 'trimMm'>;

/** 040 — what the job has on, and its geometry; `places` null when that is not the surfaces' any more. */
export interface JobExtras {
  setting: JobSetting;
  places: SettingPlace[] | null;
  /** 044 — its heated rooms; null when an option's are not the rooms it was captured with */
  heat?: HeatedRoom[] | null;
  /** 045 — its doorway strips; null as `heat` */
  strips?: { kind: StripKind; length: number }[] | null;
}

/** 040 — an item by its usual names, the more particular first: in My prices, and in an AI estimate. */
const ITEM_NAMES: [SettingItem, RegExp][] = [
  ['screws', /\b(screws?|fasteners?)\b/i],
  ['corner-tape', /\b(seal(ing)?|corner|waterproof\w*|membrane)[\w -]*(tape|band)\b|\bkerdi[- ]?band\b/i],
  ['board-tape', /\b(mesh|joint|seam|fib(er|re)glass|alkali|board)[\w -]*tape\b/i],
  ['clips', /\b(clips?|wedges?|level+ing (system|kit|spacers?|caps?))\b/i],
  ['spacers', /\bspacers?\b/i],
  ['board', /\b(backer ?-?boards?|cement ?boards?|(tile|cement) backer\w*|backer units?|cbu|hardie ?backer|durock|wonder ?board|kerdi[- ]?board)\b/i],
  ['membrane', /\b(membrane|waterproof\w*|redgard|hydro ?ban|kerdi)\b/i],
  ['primer', /\bprimer\b/i],
  ['sealant', /\b(sealants?|silicone|caulk\w*)\b/i],
  ['trim', /\b(trims?|edging|edge profiles?|bullnose|jolly)\b/i],
];
/** A mat under the tile that is not sold as waterproofing. */
export const isOtherMat = (name: string) => /\b(uncoupling|decoupling|crack|anti-?fracture|sound|ditra|underlay\w*)\b/i.test(name) && !/\b(waterproof\w*|redgard|hydro ?ban|kerdi)\b/i.test(name);
export const itemNamed = (name: string): SettingItem | null => {
  const item = ITEM_NAMES.find(([, re]) => re.test(name))?.[0] ?? null;
  return item === 'membrane' && isOtherMat(name) ? null : item;
};
/** What a My prices material is; a membrane by its kind, unless its name says it is another mat. */
export const listItem = (m: Pick<ListMaterial, 'kind' | 'name'>): SettingItem | null =>
  m.kind === 'membrane' ? (isOtherMat(m.name) ? null : 'membrane') : m.kind === 'other' ? itemNamed(m.name) : null;

export const notchName = (id: NotchId, system: MeasurementSystem) => NOTCHES.find((n) => n.id === id)![system];

const bags = (n: number, size: number, system: MeasurementSystem) => `${n === 1 ? 'bag' : 'bags'} (${size} ${system === 'imperial' ? 'lb' : 'kg'})`;
/** To a decimal, but never "0.0" of something that is needed. */
const about = (n: number) => (n < 0.1 ? 'under 0.1' : n.toFixed(1));
const where = (names: string[]) => [...new Set(names)].join(', ');

export function materialLines(surfaces: Surface[], settings: Record<string, MaterialSetting>, list: PriceList | null, system: MeasurementSystem, extras?: JobExtras | null): MaterialLine[] {
  // 044 — of the rooms these surfaces are: a room's own list has its own.
  const floors = new Set(surfaces.filter((s) => s.kind === 'floor').map((s) => placeId(s.id)));
  const heated = (extras?.heat ?? []).filter((r) => floors.has(r.id) && r.plan.picks.length > 0);
  // A cable or mat bought by coverage is rounded up, and one that does not fit cannot be cut: ours is the one listed.
  // Nor does a doorway strip go by the floor's area (045).
  const strips = extras?.strips ?? [];
  const typed = (list?.materials ?? []).filter((m) => !(heated.length && isHeater(m.name)) && !(strips.length && isStrip(m.name)));
  const has = (kind: ListMaterial['kind'], on: 'floor' | 'wall') => typed.some((m) => m.kind === kind && (m.on === 'all' || m.on === on));
  const covered: Covered = (item, on) => typed.some((m) => (m.on === 'all' || m.on === on) && listItem(m) === item);
  const parts: SettingSurface[] = extras ? surfaces.map((s) => ({ id: s.id, kind: s.kind, name: s.name, areaMm2: s.areaMm2, tile: { ...s.tile, pattern: s.tile.pattern as PatternType }, placed: s.placed, onSheets: Boolean(s.sheets), trimMm: s.trimMm ?? 0 })) : [];
  // 040 — board on a floor and a sheet membrane are set in mortar: one more bed for the same bags.
  const beds = [...(extras ? settingBeds(parts, extras.places, extras.setting) : []), ...heatBeds(heated)];
  // Counted once: where My prices has one, that is the one bought.
  const left = (kind: 'thinset' | 'grout'): MaterialSurface[] =>
    surfaces
      .filter((s) => !has(kind, s.kind))
      .map((s) => ({ name: s.name, areaMm2: s.areaMm2, product: s.product, groutColour: s.look.grout, tile: { ...s.tile, pattern: s.tile.pattern as PatternType } }));

  const heatBedNames = new Set(heatBeds(heated).map((b) => b.name));
  const thinset = thinsetNeeds([...left('thinset'), ...beds.filter((b) => !has('thinset', b.kind))], settings).map((n): MaterialLine => {
    const qty = wholeBags(n.bags);
    const size = system === 'imperial' ? 50 : 20;
    return {
      short: 'Thinset',
      name: n.large ? 'Thinset — large and heavy tile mortar' : 'Thinset',
      qty,
      unit: bags(qty, size, system),
      need: `${about(n.bags)} bags of ${size} ${system === 'imperial' ? 'lb' : 'kg'}`,
      how: n.notches.map((x) => notchName(x, system)).join(' and ') + (n.surfaces.some((x) => heatBedNames.has(x)) ? '; with what the floor heating needs' : ''),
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
  const more = extras ? settingNeeds(parts, extras.places, extras.setting, system, covered) : [];
  const nameOf = (id: string) => surfaces.find((s) => s.id === id)?.name.replace(/ — field$/, '') ?? surfaces.find((s) => placeId(s.id) === id)?.name.replace(/ — (treads|risers)$/, '') ?? '';
  const both = more.filter((n) => n.item === 'board').length > 1;
  const ownMortar = (name: string) => beds.some((b) => b.name === name && has('thinset', b.kind));
  const other = more.map((n) => withHeatNote(settingLine(n, { system, nameOf, both, setting: extras!.setting, ownMortar }), n, heated));
  // The installer's own membrane for the cable is instead of ours.
  const needs = heatNeeds(heated).filter((n) => n.item !== 'heat-membrane' || !typed.some((m) => m.on !== 'wall' && isHeatMembrane(m.name)));
  return [...own, ...thinset, ...grout, ...other, ...needs.map((n) => heatLine(n, system, nameOf, has('thinset', 'floor'))), ...stripLines(strips, system).map((s): MaterialLine => ({ ...s, short: s.name, source: 'computed', kind: 'other', item: 'strip' }))];
}

/** The first few: the list itself says what the whole job is. */
const forPlaces = (places: string[], nameOf: (id: string) => string) => {
  const names = [...new Set(places.map(nameOf))];
  return names.length ? `for ${names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')}` : '';
};

/** 044 */
function heatLine(n: HeatNeed, system: MeasurementSystem, nameOf: (id: string) => string, ownThinset: boolean): MaterialLine {
  const unit = system === 'imperial' ? 'ft2' : 'm2';
  const w = heatWords(n, { imperial: system === 'imperial', at: forPlaces(n.places, nameOf), area: (mm2) => `${areaQty(mm2, unit).toFixed(1)} ${AREA_LABEL[unit]}` });
  const mortar = ownThinset && (n.item === 'heater' ? n.system.kind === 'mat' : n.item === 'heat-membrane') && 'your thinset coverage may not include the mortar this needs';
  return { short: w.name, name: w.name, qty: w.qty, unit: w.unit, need: w.need, how: [...w.how, mortar].filter(Boolean).join('; '), source: 'computed', kind: 'other', item: 'heating' };
}

/** 044 — what heating in the same room means for the board or the waterproofing the user ticked. */
function withHeatNote(line: MaterialLine, n: SettingNeed, heated: HeatedRoom[]): MaterialLine {
  const here = heated.filter((r) => n.places.includes(r.id));
  const note =
    n.item === 'membrane' && here.length
      ? 'goes over the floor heating'
      : n.item === 'board' && n.on === 'floor' && here.some((r) => heatSystem(r.spec.system).kind === 'cable')
        ? 'the heating’s membrane can go straight on the subfloor, so check that you want board under it'
        : null;
  return note ? { ...line, how: `${line.how}; ${note}` } : line;
}

/** One of the job's other items, in words. */
function settingLine(n: SettingNeed, c: { system: MeasurementSystem; nameOf: (id: string) => string; both: boolean; setting: JobSetting; /** My prices has the thinset for a bed of this name */ ownMortar: (bed: string) => boolean }): MaterialLine {
  const imperial = c.system === 'imperial';
  const unit = imperial ? 'ft2' : 'm2';
  const pack = (one: string, many: string, holds: string) => `${n.qty === 1 ? one : many} (${holds})`;
  const area = (mm2: number) => `${areaQty(mm2, unit).toFixed(1)} ${AREA_LABEL[unit]}`;
  const length = (mm: number) => `${about(lenQty(mm, unit))} ${LENGTH_UNIT[unit]}`;
  const liquid = (q: number) => `${about(q)} ${imperial ? 'gal' : 'L'}`;
  const pail = pack('pail', 'pails', `${imperial ? n.size : n.size.toFixed(1)} ${imperial ? 'gal' : 'L'}`);
  const at = forPlaces(n.places, c.nameOf);
  const line = (name: string, unit: string, need: string, ...how: (string | false | undefined)[]): MaterialLine => ({
    short: name, name, qty: n.qty, unit, need, how: how.filter(Boolean).join('; '), source: 'computed', kind: n.item === 'membrane' ? 'membrane' : 'other', item: n.item,
  });
  const waste = 'incl. 10 % for cuts';
  const mortar = (bed: string) => (c.ownMortar(bed) ? 'your thinset coverage may not include the mortar under it' : 'the mortar under it is in the thinset');
  switch (n.item) {
    case 'board': {
      const s = BOARD_SHEETS[c.system][c.setting.board!.sheet];
      const size = imperial ? `${s.width / 304.8} × ${s.height / 304.8} ft` : `${s.width} × ${s.height} mm`;
      return line(c.both ? `Backer board — ${n.on === 'floor' ? 'floors' : 'walls'}` : 'Backer board', pack('sheet', 'sheets', size), `${about(n.need / n.size)} sheets`, at, waste, n.on === 'floor' && mortar('under the backer board'), n.boarded !== undefined && `${area(n.boarded)} more has cement board in the framing list`);
    }
    case 'screws':
      return line('Backer board screws', pack('box', 'boxes', `${n.size}`), `${Math.ceil(n.need)} screws`, `${imperial ? '8 in' : '200 mm'} apart`);
    case 'board-tape':
      return line('Backer board tape', pack('roll', 'rolls', imperial ? '2 in × 50 ft' : '50 mm × 15 m'), length(n.need), 'for the joints between sheets', waste);
    case 'membrane':
      return c.setting.membrane!.kind === 'liquid'
        ? line('Waterproofing — liquid membrane', pail, liquid(n.need), at, 'two coats, and one more in the corners')
        : line('Waterproofing — sheet membrane', pack('roll', 'rolls', imperial ? `${Math.round(areaQty(n.size, unit))} ft²` : `${n.size / 1e6} m²`), area(n.need), at, `incl. ${imperial ? '2 in' : '50 mm'} laps and 10 % for cuts`, mortar('under the membrane'));
    case 'corner-tape':
      return line('Waterproofing — corner tape', pack('roll', 'rolls', imperial ? '16 ft 5 in' : '5 m'), length(n.need), 'corners and floor-to-wall joints', waste);
    case 'primer':
      return line('Primer', pail, liquid(n.need), at, 'one coat of a bonding primer');
    case 'spacers':
      return line('Tile spacers', pack('bag', 'bags', `${n.size}`), `${Math.ceil(n.need)} spacers`, 'one at each joint crossing, and 10 % spare');
    case 'clips':
      return line('Levelling clips', pack('bag', 'bags', `${n.size}`), `${Math.ceil(n.need)} clips`, at, 'incl. 10 % spare; wedges are used again');
    case 'sealant':
      return line('Sealant', pack('tube', 'tubes', imperial ? '10.1 oz' : '300 mL'), `${length(n.length!)} of joint`, at, `corners, edges and movement joints, ${imperial ? '1/4 in' : '6 mm'} bead, 10 % spare`);
    case 'trim':
      return { ...line('Edge trim', pack('length', 'lengths', imperial ? `${n.size / 304.8} ft` : `${n.size / 1000} m`), length(n.length!), '10 % added for cuts and mitres', n.need > n.length! * 1.1 + 1 && 'the edge of each step in one piece'), lengthMm: n.length };
  }
}

/** 040 AC-3.3 */
export const WATERPROOF_NOTE = 'Waterproofing is a quantity to buy for the places ticked as wet, not a guarantee: follow the product’s instructions.';

const ITEM_WORDS: Record<string, string> = { board: 'backer board', membrane: 'waterproofing', sealant: 'sealant', trim: 'edge trim' };
/** 040 AC-4.3 — for an option whose rooms have changed since: what its order leaves out. */
export function leftOutNote(x: JobExtras | null | undefined): string | null {
  const out = !x || x.places ? [] : Object.keys(ITEM_WORDS).filter((k) => x.setting[k as keyof JobSetting]).map((k) => ITEM_WORDS[k]);
  if (x?.heat === null) out.push('floor heating');
  if (x?.strips === null) out.push('doorway strips');
  return out.length ? `Not counted: ${out.join(', ')}. The rooms or walls have changed since this option was captured; capture it again to count them.` : null;
}

/**
 * A sheet page's row. With other rooms or runs in the job it is that page's
 * need, unrounded: whole bags per page would add up to more than the job buys.
 */
export const materialNeed = (m: MaterialLine, oneOfSeveral: boolean) => (oneOfSeveral ? `${m.need}, ${m.how}` : `${m.qty} ${m.unit} · needs ${m.need}, ${m.how}`);
