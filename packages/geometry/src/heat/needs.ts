/**
 * 044 — what the heated rooms buy. A cable or mat is one that fits its room, so
 * nothing here is spare and none is rounded up; only the membrane, which is cut
 * from whole rolls and sheets, has 040's allowance for cutting and comes to
 * whole packages, once for the job.
 */
import type { MaterialSurface, MaterialTile } from '../materials';
import { SETTING_WASTE } from '../materials/setting';
import type { HeatPlan } from './fit';
import { FT2, heatChoices, type HeatSize, type HeatSpec, type HeatSystem, type HeatVolts } from './systems';

/** A heated room: the plan's or the single one, with what fits it. */
export interface HeatedRoom {
  id: string;
  spec: HeatSpec;
  plan: HeatPlan;
}

export type HeatNeed = { places: string[]; system: HeatSystem } & (
  | { item: 'heater'; qty: number; size: HeatSize; volts: HeatVolts; heatedMm2: number }
  | { item: 'thermostat'; qty: number; volts: HeatVolts; watts: number; /** One cable alone is more than a thermostat takes */ over: boolean; sensors: HeatSystem['sensor'][] }
  /** `spare`: only the spares; the others come in a box already counted */
  | { item: 'sensor'; qty: number; spare: boolean }
  | { item: 'heat-membrane'; qty: number; pack: 'large' | 'small' | null; /** With the allowance for cutting */ needMm2: number }
);

/** Whole packages of a membrane: rolls, and what is left over in the small ones while that is well under a roll. */
export function membranePacks(areaMm2: number, large: number, small: number): { large: number; small: number } {
  const whole = (n: number) => Math.ceil(n - 1e-6);
  const rolls = Math.floor(areaMm2 / large + 1e-6);
  const rest = areaMm2 - rolls * large > 1 ? whole((areaMm2 - rolls * large) / small) : 0;
  return rest * small >= large * 0.9 ? { large: rolls + 1, small: 0 } : { large: rolls, small: rest };
}

const heats = (r: HeatedRoom) => r.plan.picks.length > 0;

export function heatNeeds(rooms: HeatedRoom[]): HeatNeed[] {
  const on = rooms.filter(heats).map((r) => ({ ...r, ...heatChoices(r.spec) }));
  const out: HeatNeed[] = [];
  const by = <K,>(key: (r: (typeof on)[number]) => K) => [...new Set(on.map(key))].map((k) => on.filter((r) => key(r) === k));
  for (const same of by((r) => `${r.system.id}|${r.volts}`)) {
    const { system, volts } = same[0];
    // The same model covers more or less by its spacing, so a line is a model.
    const sizes = new Map<string, { size: HeatSize; qty: number; heatedMm2: number; places: string[] }>();
    for (const r of same) {
      for (const p of r.plan.picks) {
        const key = p.size.model || `${p.size.areaMm2}|${p.size.watts}`;
        const had = sizes.get(key) ?? { size: p.size, qty: 0, heatedMm2: 0, places: [] };
        sizes.set(key, { size: had.size, qty: had.qty + p.count, heatedMm2: had.heatedMm2 + p.count * p.size.areaMm2, places: [...new Set([...had.places, r.id])] });
      }
    }
    for (const s of [...sizes.values()].sort((a, b) => b.size.watts - a.size.watts)) out.push({ item: 'heater', system, volts, ...s });
  }
  for (const same of by((r) => r.volts)) {
    // One system's name on the line only when there is one.
    out.push({ item: 'thermostat', system: same[0].system, volts: same[0].volts, over: same.some((r) => r.plan.over), watts: same.reduce((a, r) => a + r.plan.watts, 0), sensors: [...new Set(same.map((r) => r.system.sensor))], qty: same.reduce((a, r) => a + r.plan.thermostats, 0), places: same.map((r) => r.id) });
  }
  const sensors = (list: typeof on, spare: boolean) => {
    if (list.length) out.push({ item: 'sensor', system: list[0].system, spare, qty: list.reduce((a, r) => a + r.plan.thermostats, 0), places: list.map((r) => r.id) });
  };
  sensors(on.filter((r) => r.system.sensor === 'unknown'), false);
  sensors(on.filter((r) => r.spec.spare && r.system.sensor !== 'two-with-cable'), true);
  for (const same of by((r) => r.system.id)) {
    const { system } = same[0];
    if (system.kind !== 'cable') continue;
    const needMm2 = same.reduce((a, r) => a + r.plan.zone.floorMm2, 0) * (1 + SETTING_WASTE);
    const line = { item: 'heat-membrane' as const, system, needMm2, places: same.map((r) => r.id) };
    if (!system.membrane) out.push({ ...line, qty: Math.ceil(needMm2 / FT2 - 1e-6), pack: null });
    else {
      const n = membranePacks(needMm2, system.membrane.large.areaMm2, system.membrane.small.areaMm2);
      for (const pack of ['large', 'small'] as const) if (n[pack] > 0) out.push({ ...line, qty: n[pack], pack });
    }
  }
  return out;
}

/** Bags a ft²: 50 lb a 100 ft² under the membrane, and what filling its studs adds to the tile's own bed (30 against our 38 ft² a bag). */
export const CABLE_BAGS_PER_FT2 = 1 / 100 + (1 / 30 - 1 / 38);
/** 1/4 in over a mat on the whole floor, at the rate of our deepest notch. */
export const MAT_BAGS_PER_FT2 = 1 / 25;

/** The mortar heating adds, for `thinsetNeeds` to round with the tile's. A bed at the 1/4 in notch is 75 ft² a bag there. */
export function heatBeds(rooms: HeatedRoom[]): (MaterialSurface & { kind: 'floor' })[] {
  const tile: MaterialTile = { width: 100, height: 100, grout: 0, pattern: 'grid' };
  return (['cable', 'mat'] as const).flatMap((kind) => {
    const floor = rooms.filter((r) => heats(r) && heatChoices(r.spec).system.kind === kind).reduce((a, r) => a + r.plan.zone.floorMm2, 0);
    const rate = kind === 'cable' ? CABLE_BAGS_PER_FT2 : MAT_BAGS_PER_FT2;
    return floor > 0 ? [{ name: kind === 'cable' ? 'the heating’s membrane' : 'over the heating mat', kind: 'floor' as const, areaMm2: floor * rate * 75, tile, product: '', groutColour: '', bed: 'sq1-4' as const }] : [];
  });
}
