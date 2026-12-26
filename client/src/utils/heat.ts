/** 044 — heating under the job's floors: which rooms have it, from the store's own rooms, and what it buys, in words. */
import { curbPoint, FT2, heatChoices, heatPlan, heatSizes, isShowerRoom, toLayoutRoom, type HeatedRoom, type HeatNeed, type HeatPlan, type HeatSpacing, type HeatSpec, type HeatSystem, type HeatSystemId, type KeepOutKind, type LayoutResult, type Polygon, type Room, type Vec2 } from '@tileflow/geometry';
import type { CaptureState } from '../components/Proposal/capture';
import { SINGLE_ROOM } from '../store/orderStore';
import { formatArea, type MeasurementSystem } from './measurements';

type State = Pick<CaptureState, 'plan' | 'derived' | 'roomLayouts' | 'floorOff' | 'layout'> & { room: Room };

/** Several places ask for the same room's heat on one screen. */
const known = new Map<string, HeatPlan | null>();
function planOf(room: Room, blocked: Polygon[]): HeatPlan | null {
  if (!room.heat?.on) return null;
  const key = JSON.stringify([room.width, room.height, room.shape, room.heat, room.shower, blocked]);
  if (!known.has(key)) {
    if (known.size > 200) known.clear();
    known.set(key, heatPlan(room, blocked));
  }
  return known.get(key)!;
}

/** Where a laid curb stands on the floor, in its room's coordinates. */
const curbFoot = (l: LayoutResult | undefined): Vec2[] | null => {
  const c = l?.curb;
  if (!c) return null;
  const top = c.height + c.width;
  return [curbPoint(c, 0, 0), curbPoint(c, c.length, 0), curbPoint(c, c.length, top), curbPoint(c, 0, top)].map(({ x, y }) => ({ x, y }));
};

/** What fits under one room's floor; null with no heating on. In a plan, `id` is the room and its origin the plan's. */
export function roomHeat(s: State, room: Room, id: string = SINGLE_ROOM, origin: Vec2 = { x: 0, y: 0 }): HeatPlan | null {
  if (!room.heat?.on) return null;
  // The curb of a shower next door stands on this room's floor.
  const blocked = (s.plan?.rooms ?? []).flatMap((r): Polygon[] => {
    const d = r.id !== id && isShowerRoom(r) ? s.derived?.rooms.get(r.id) : undefined;
    const lr = d && toLayoutRoom(d, r);
    const foot = lr && curbFoot(s.roomLayouts[r.id]);
    return foot ? [{ vertices: foot.map((p) => ({ x: p.x + lr.origin.x - origin.x, y: p.y + lr.origin.y - origin.y })) }] : [];
  });
  return planOf(room, blocked);
}

/** The job's heated rooms, of those that are laid. */
export function heatedRooms(s: State): HeatedRoom[] {
  const one = (id: string, room: Room, origin?: Vec2): HeatedRoom[] => {
    const plan = roomHeat(s, room, id, origin);
    return plan ? [{ id, spec: room.heat!, plan }] : [];
  };
  if (!s.plan) return s.floorOff || !s.layout ? [] : one(SINGLE_ROOM, s.room);
  return s.plan.rooms.flatMap((r) => {
    const d = r.heat?.on && s.roomLayouts[r.id] ? s.derived?.rooms.get(r.id) : undefined;
    const lr = d && toLayoutRoom(d, r);
    return lr ? one(r.id, lr.room, lr.origin) : [];
  });
}

// ─── Names ────────────────────────────────────────────────────────────────────

const OTHER_WORK = /\b(electrician|electrical|circuit|wiring|breaker|connect\w*|labou?r|install\w*|permit|gun|tape)\b/i;
/** A heating cable, mat, thermostat or floor sensor by its usual names; not the electrician's work on it. */
export const isHeater = (name: string) =>
  !OTHER_WORK.test(name) &&
  !/\b(uncoupling|decoupling|membrane)\b/i.test(name) &&
  (/\b(thermostats?|radiant)\b/i.test(name) || /\bfloor[- ](sensor|warm\w*|heat\w*)/i.test(name) || /\b(heat|heated|heating|warming)\b[\w -]*\b(cables?|mats?|mesh|wires?|elements?|kits?|systems?|floors?|sensors?)\b/i.test(name));
/** The mat a heating cable is laid in. */
export const isHeatMembrane = (name: string) => /\b(uncoupling|decoupling|ditra)\b/i.test(name) || /\bheat\w*[\w -]*\bmembrane\b/i.test(name);

const SENSOR: Record<HeatSystem['sensor'], string> = {
  'two-with-cable': 'two floor sensors come with each cable',
  'with-thermostat': 'the maker’s own comes with a floor sensor',
  unknown: 'check that it suits the cable or mat',
};

interface Words {
  imperial: boolean;
  at: string;
  area: (mm2: number) => string;
}

/** A line's name, unit and reasons; `qty` differs from the need's only for membrane sold by the area. */
export function heatWords(n: HeatNeed, w: Words): { name: string; qty: number; unit: string; need: string; how: string[] } {
  const maker = n.system.maker;
  const many = (one: string, more: string) => (n.qty === 1 ? one : more);
  switch (n.item) {
    case 'heater': {
      const cable = n.system.kind === 'cable';
      return {
        name: `Heating ${cable ? 'cable' : 'mat'}${maker ? ` — ${maker} ${n.size.model}` : ''}`,
        qty: n.qty,
        unit: `${cable ? many('cable', 'cables') : many('mat', 'mats')} (${n.size.watts} W, ${n.volts} V)`,
        need: `${w.area(n.heatedMm2)} of heated floor`,
        how: [w.at, 'a size that fits: it cannot be cut, so nothing is added'],
      };
    }
    case 'thermostat':
      return { name: 'Floor heating thermostat', qty: n.qty, unit: `${many('thermostat', 'thermostats')} (${n.volts} V)`, need: `${n.qty} for ${Math.round(n.watts)} W`, how: [w.at, n.over ? 'one cable or mat takes 15 A or more, too much for one: ask the electrician' : 'under 15 A on each', ...n.sensors.map((s) => SENSOR[s])] };
    case 'sensor':
      return { name: n.spare ? 'Spare floor sensor' : 'Floor sensor', qty: n.qty, unit: many('sensor', 'sensors'), need: `${n.qty}`, how: [w.at, n.spare ? 'one more for each thermostat, laid now in case the first fails' : 'one for each thermostat, if none is in its box'] };
    case 'heat-membrane': {
      const pack = n.pack && n.system.membrane![n.pack];
      const how = [w.at, 'the whole tiled floor, with nothing added for cuts'];
      if (!pack) {
        const qty = Math.ceil(n.needMm2 / (w.imperial ? FT2 : 1e6) - 1e-6);
        return { name: 'Uncoupling membrane for the heating cable', qty, unit: w.imperial ? 'ft²' : 'm²', need: w.area(n.needMm2), how };
      }
      return { name: `Uncoupling membrane — ${n.system.membrane!.name}, ${n.pack === 'large' ? 'rolls' : pack.name[1]}`, qty: n.qty, unit: `${many(...pack.name)}`, need: `${w.area(n.needMm2)} in all`, how: [w.area(pack.areaMm2) + ' each', ...how] };
    }
  }
}

// ─── What the panel, the drawing and the sheet say ────────────────────────────

export const KEEP_OUT_NAMES: Record<KeepOutKind, string> = { vanity: 'Vanity', toilet: 'Toilet', tub: 'Tub', island: 'Island', other: 'Other' };
export const HEAT_DECIDES = 'A licensed electrician and the maker’s instructions decide how it is wired and laid. This is a quantity to buy, not a design or a safety check.';
export const HEAT_ZONE_NOTE = 'The drawing shows where heat can go, not the route of the cable or mat.';
const CONDITIONS: Partial<Record<HeatSystemId, string>> = {
  'cable-schluter': 'Schluter’s handbook allows it with KERDI waterproofing over the cable, a cable of the shower’s own, no splice inside the shower, and the inspector’s approval.',
  'cable-warmup': 'Warmup’s manual allows it with a separate cable for the shower and waterproofing over it.',
  'mesh-nuheat': 'Nuheat’s instructions allow it with a mat of the shower’s own.',
};
export const showerCondition = (id: HeatSystemId): string | null => CONDITIONS[id] ?? null;
export const spacingName = (s: HeatSpacing, id: HeatSystemId): string => {
  const word = id === 'cable-schluter' ? 'studs' : 'pegs';
  return s.includes('-') ? `${s.replace('-', ' and ')} ${word} in turn` : `${s} ${word}`;
};

export interface HeatText {
  /** "50.0 ft² heated of 80.0 ft² of floor; 30.0 ft² stays unheated"; null when nothing is */
  heated: string | null;
  /** "655 W, 5.5 A at 120 V" */
  load: string | null;
  /** "1 × 655 W cable, 50.0 ft²" */
  picks: string[];
  /** Room for how much, before a size is chosen */
  zone: string;
  /** What stops it, or needs looking at, in plain words */
  notes: string[];
}

export function heatText(p: HeatPlan, spec: HeatSpec, system: MeasurementSystem): HeatText {
  const area = (mm2: number) => formatArea(mm2, system);
  const { system: s, volts } = heatChoices(spec);
  const word = s.kind === 'cable' ? 'cable' : 'mat';
  const some = p.picks.length > 0;
  const notes: string[] = [];
  if (p.zone.status === 'shower') notes.push('This floor is a sloped shower, so it is left out of the heating.');
  else if (p.zone.status === 'failed') notes.push('This outline could not be worked out, so no heating is counted. Try moving a corner a little.');
  else if (!s.maker && !heatSizes(spec).length) notes.push(`Type the area and watts printed on your ${word}’s box.`);
  else if (!p.zone.parts.length) notes.push('Nothing is left to heat: the floor is taken up by what the heat stays clear of.');
  else if (!some) notes.push(`No ${word} is small enough: the smallest is ${area(Math.min(...heatSizes(spec).map((z) => z.fitMm2)))}, and it cannot be cut. Nothing is ordered.`);
  else {
    const empty = p.fits.filter((f) => !f.length).length;
    if (empty) notes.push(`${empty === 1 ? 'One part' : `${empty} parts`} of the floor ${empty === 1 ? 'is' : 'are'} too small for any size and ${empty === 1 ? 'stays' : 'stay'} unheated.`);
    if (p.over) notes.push(`One ${word} takes 15 A or more, which is more than a thermostat here is counted for. Ask the electrician.`);
  }
  return {
    heated: some ? `${area(p.heatedMm2)} heated of ${area(p.zone.floorMm2)} of floor; ${area(p.unheatedMm2)} stays unheated` : null,
    load: some ? `${Math.round(p.watts)} W, ${p.amps.toFixed(1)} A at ${volts} V` : null,
    picks: p.picks.map((x) => `${x.count} × ${x.size.model ? `${x.size.model}: ` : ''}${area(x.size.areaMm2)}, ${Math.round(x.size.watts)} W`),
    zone: `${area(p.zone.areaMm2)} of ${area(p.zone.floorMm2)} is clear for heating`,
    notes,
  };
}
