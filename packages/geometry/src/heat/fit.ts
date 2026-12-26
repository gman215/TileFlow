/**
 * 044 — the sizes that go in: whole cables or mats, never cut, never more than
 * the floor there is for them. Each part of the floor is filled on its own.
 */
import type { Polygon, Room } from '../types';
import { FT2, heatChoices, heatSizes, runSpacing, type HeatSize, type HeatSpec } from './systems';
import { heatZone, type HeatPart, type HeatZone } from './zone';

export interface HeatPick {
  size: HeatSize;
  count: number;
}

/** A total of floor this fine, so that the makers' tenths of a square foot are exact. */
const stepFor = (capMm2: number) => (capMm2 <= 600 * FT2 ? FT2 / 100 : capMm2 <= 20_000 * FT2 ? FT2 / 10 : FT2);

/**
 * The whole sizes that add up to the most without going over `capMm2`, in the
 * fewest pieces. At most `most`; by default two, or as many of the largest as
 * the floor would take: ours, after Schluter's advice of two to a thermostat.
 */
export function largestFit(capMm2: number, sizes: HeatSize[], most?: number): HeatPick[] {
  const step = stepFor(capMm2);
  const cap = Math.floor(capMm2 / step + 1e-6);
  const items = sizes.map((s) => ({ s, w: Math.ceil(s.fitMm2 / step - 1e-6) })).filter((x) => x.w > 0 && x.w <= cap);
  if (!items.length) return [];
  const limit = most ?? Math.max(2, Math.ceil(capMm2 / Math.max(...sizes.map((s) => s.fitMm2)) - 1e-9));
  // The fewest pieces that take up exactly c, and the last one put in.
  const pieces = new Uint32Array(cap + 1).fill(0xffff);
  const last = new Int16Array(cap + 1).fill(-1);
  pieces[0] = 0;
  for (let c = 1; c <= cap; c++) {
    for (let i = 0; i < items.length; i++) {
      const from = c - items[i].w;
      if (from >= 0 && pieces[from] + 1 < pieces[c]) {
        pieces[c] = pieces[from] + 1;
        last[c] = i;
      }
    }
  }
  let c = cap;
  while (c > 0 && pieces[c] > limit) c--;
  const count = new Map<number, number>();
  while (c > 0) {
    count.set(last[c], (count.get(last[c]) ?? 0) + 1);
    c -= items[last[c]].w;
  }
  return [...count].map(([i, n]) => ({ size: items[i].s, count: n })).sort((a, b) => b.size.areaMm2 - a.size.areaMm2);
}

/** Under 15 A on one thermostat: Schluter's handbook p. 22, and Warmup's and WarmlyYours'. */
export const THERMOSTAT_AMPS = 15;

/** Thermostats for these loads, each whole on one: the largest first, wherever there is room, `most` on one where the maker says. `over`: one alone is too much for any. */
export function thermostatsFor(amps: number[], most = Infinity): { count: number; over: boolean } {
  const on: { amps: number; n: number }[] = [];
  for (const a of [...amps].sort((x, y) => y - x)) {
    const i = on.findIndex((t) => t.amps + a < THERMOSTAT_AMPS && t.n < most);
    if (i >= 0) on[i] = { amps: on[i].amps + a, n: on[i].n + 1 };
    else on.push({ amps: a, n: 1 });
  }
  return { count: on.length, over: amps.some((a) => a >= THERMOSTAT_AMPS) };
}

export interface HeatPlan {
  zone: HeatZone;
  /** What goes in each of the zone's parts, in its order; empty where nothing fits */
  fits: HeatPick[][];
  /** All of it, by size, largest first */
  picks: HeatPick[];
  /** What the makers say these cover */
  heatedMm2: number;
  /** The tiled floor that stays unheated */
  unheatedMm2: number;
  watts: number;
  amps: number;
  thermostats: number;
  /** One cable or mat draws more than a thermostat takes */
  over: boolean;
  /** Where two or more were picked for a part: what one alone would cover there */
  single: { picks: HeatPick[]; heatedMm2: number } | null;
}

const area = (p: HeatPick[]) => p.reduce((a, x) => a + x.size.areaMm2 * x.count, 0);
const merge = (all: HeatPick[]): HeatPick[] => {
  const by = new Map<HeatSize, number>();
  for (const p of all) by.set(p.size, (by.get(p.size) ?? 0) + p.count);
  return [...by].map(([size, count]) => ({ size, count })).sort((a, b) => b.size.areaMm2 - a.size.areaMm2);
};

/** Heating for one room, or null when it has none on. */
export function heatPlan(room: Room, blocked: Polygon[] = []): HeatPlan | null {
  const spec = room.heat;
  if (!spec?.on) return null;
  const { system, volts, clearance } = heatChoices(spec);
  const zone = heatZone(room, { ...spec, shower: Boolean(spec.shower && system.shower) }, { clearance, spacing: runSpacing(spec), blocked });
  const sizes = heatSizes(spec);
  const fill = (most?: number) => zone.parts.map((p: HeatPart) => largestFit(p.areaMm2, sizes, most));
  const one = fill(1);
  const fits = spec.one ? one : fill();
  const picks = merge(fits.flat());
  const singles = merge(one.flat());
  const several = !spec.one && fits.some((f) => f.reduce((a, p) => a + p.count, 0) > 1);
  const watts = picks.reduce((a, p) => a + p.size.watts * p.count, 0);
  const t = thermostatsFor(picks.flatMap((p) => Array.from({ length: p.count }, () => p.size.watts / volts)), system.perThermostat);
  return {
    zone, fits, picks,
    heatedMm2: area(picks),
    unheatedMm2: Math.max(0, zone.floorMm2 - area(picks)),
    watts,
    amps: watts / volts,
    thermostats: t.count,
    over: t.over,
    single: several && singles.length ? { picks: singles, heatedMm2: area(singles) } : null,
  };
}
