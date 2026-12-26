/**
 * 044 — heating cables and mats as their makers list them. Neither can be cut:
 * these are the only sizes there are. Sources are in the spec's design.md.
 */
import { MM_PER_FOOT, MM_PER_INCH } from '../types';

export const FT2 = MM_PER_FOOT ** 2;

export type HeatSystemId = 'cable-schluter' | 'cable-warmup' | 'mesh-nuheat' | 'own-cable' | 'own-mat';
export type HeatVolts = 120 | 240;
/** Studs or pegs of the membrane between two runs of cable; two numbers alternate */
export type HeatSpacing = '3' | '3-2' | '3-4' | '4';
export type KeepOutKind = 'vanity' | 'toilet' | 'tub' | 'island' | 'other';

/** What the heat stays clear of: a rectangle on the floor, mm. Room space on a `Room`, plan space on a `PlanRoom`. */
export interface KeepOut {
  kind: KeepOutKind;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HeatSpec {
  on: boolean;
  system: HeatSystemId;
  volts: HeatVolts;
  /** Cable in a membrane only; absent is the maker's usual */
  spacing?: HeatSpacing;
  /** From walls and fixtures, mm; never under the maker's own */
  clearance?: number;
  keepOuts?: KeepOut[];
  /** Heat this sloped shower floor too, on the maker's conditions */
  shower?: boolean;
  /** One cable or mat to a part of the floor, though two would cover more */
  one?: boolean;
  /** Buy a spare floor sensor */
  spare?: boolean;
  /** 'own-…': the sizes as printed on the boxes */
  sizes?: { areaMm2: number; watts: number }[];
}

/** One size there is to buy. */
export interface HeatSize {
  /** The maker's number, or the user's own */
  model: string;
  areaMm2: number;
  /** What it takes up, when that is more than the area the maker states */
  fitMm2: number;
  watts: number;
  /** A cable's heated length, mm */
  lengthMm?: number;
}

export interface HeatSystem {
  id: HeatSystemId;
  kind: 'cable' | 'mat';
  maker: string | null;
  volts: HeatVolts[];
  spacings: HeatSpacing[];
  /** From walls, partitions and fixed cabinets, mm */
  clearance: number;
  /** The document has directions for a shower floor */
  shower: boolean;
  /** Where the first floor sensor comes from */
  sensor: 'two-with-cable' | 'with-thermostat' | 'unknown';
  /** Cables on one thermostat at most, where the maker says */
  perThermostat?: number;
  /** The membrane it is laid in, as sold: [large, small], mm² */
  membrane?: { name: string; large: { name: [string, string]; areaMm2: number }; small: { name: [string, string]; areaMm2: number } };
}

const IN2 = 2 * MM_PER_INCH;

export const HEAT_SYSTEMS: HeatSystem[] = [
  {
    id: 'cable-schluter', kind: 'cable', maker: 'Schluter DITRA-HEAT', volts: [120, 240], spacings: ['3', '3-2'], clearance: IN2, shower: true, sensor: 'two-with-cable', perThermostat: 2,
    membrane: { name: 'DITRA-HEAT', large: { name: ['roll', 'rolls'], areaMm2: 134.5 * FT2 }, small: { name: ['sheet', 'sheets'], areaMm2: 8.4 * FT2 } },
  },
  {
    id: 'cable-warmup', kind: 'cable', maker: 'Warmup DCM-PRO', volts: [120, 240], spacings: ['3', '3-4', '4'], clearance: IN2, shower: true, sensor: 'with-thermostat',
    membrane: { name: 'DCM-PRO', large: { name: ['roll', 'rolls'], areaMm2: 150 * FT2 }, small: { name: ['box of 10 sheets', 'boxes of 10 sheets'], areaMm2: 71.8 * FT2 } },
  },
  { id: 'mesh-nuheat', kind: 'mat', maker: 'Nuheat Mesh', volts: [120], spacings: [], clearance: IN2, shower: true, sensor: 'with-thermostat' },
  { id: 'own-cable', kind: 'cable', maker: null, volts: [120, 240], spacings: [], clearance: IN2, shower: false, sensor: 'unknown' },
  { id: 'own-mat', kind: 'mat', maker: null, volts: [120, 240], spacings: [], clearance: IN2, shower: false, sensor: 'unknown' },
];
export const heatSystem = (id: HeatSystemId): HeatSystem => HEAT_SYSTEMS.find((s) => s.id === id)!;

/** Schluter DHE HK: [number in the name, feet, ft² at 3 studs, ft² at 3-2, watts]. Handbook 04/2023, p. 28. */
const SCHLUTER: Record<HeatVolts, [number, number, number, number, number][]> = {
  120: [
    [11, 35.3, 10.7, 8.9, 135], [16, 52.9, 16, 13.3, 203], [21, 70.5, 21.3, 17.8, 270], [27, 88.2, 26.7, 22.2, 338], [32, 105.8, 32, 26.7, 405],
    [38, 124.1, 37.5, 31.3, 475], [43, 141.1, 42.7, 35.6, 540], [51, 169.8, 51.4, 42.8, 650], [64, 212.9, 64.4, 53.7, 815], [73, 240.2, 72.7, 60.6, 920],
    [83, 275.5, 83.3, 69.4, 1055], [92, 303, 91.7, 76.4, 1160], [102, 336.9, 101.9, 84.9, 1290], [113, 372.2, 112.6, 93.8, 1425], [134, 444, 134.3, 111.9, 1700],
  ],
  240: [
    [11, 35.3, 10.7, 8.9, 135], [16, 53.1, 16.1, 13.4, 203], [21, 70.6, 21.4, 17.8, 270], [27, 88.2, 26.7, 22.2, 338], [32, 105.8, 32, 26.7, 405],
    [38, 124.1, 37.5, 31.3, 475], [43, 141, 42.6, 35.5, 540], [53, 176.3, 53.3, 44.4, 675], [64, 211.6, 64, 53.3, 810], [75, 248.2, 75.1, 62.6, 950],
    [85, 282.1, 85.3, 71.1, 1080], [103, 339.4, 102.7, 85.6, 1300], [129, 425.8, 128.8, 107.3, 1630], [145, 480.5, 145.3, 121.1, 1840], [167, 551, 166.7, 138.9, 2110],
    [183, 605.9, 183.3, 152.7, 2320], [204, 673.8, 203.8, 169.9, 2580], [225, 744.4, 225.2, 187.7, 2850],
  ],
};

/** Warmup NADCM-C: [watts, feet, ft² at 3 pegs, 3-4, 4]. DCM-PRO manual, p. 22. */
const WARMUP: Record<HeatVolts, [number, number, number, number, number][]> = {
  120: [
    [65, 16.7, 5, 6, 7], [130, 33.1, 10, 12, 13], [195, 49.9, 15, 18, 20], [260, 66.3, 20, 23, 27], [325, 83, 25, 29, 33], [390, 99.4, 30, 35, 40],
    [525, 132.8, 40, 47, 53], [655, 166, 50, 58, 67], [785, 199.1, 60, 70, 80], [920, 232.2, 70, 82, 93], [1050, 265.4, 80, 93, 107], [1180, 298.5, 90, 105, 120],
    [1315, 331.6, 100, 117, 133], [1445, 364.7, 110, 128, 146], [1575, 397.9, 120, 140, 160],
  ],
  240: [
    [195, 50, 15, 18, 20], [325, 83, 25, 29, 33], [390, 99.4, 30, 35, 40], [525, 132.8, 40, 47, 53], [655, 166, 50, 58, 67], [785, 199.1, 60, 70, 80],
    [920, 232.2, 70, 82, 93], [1050, 265.4, 80, 93, 107], [1180, 298.5, 90, 105, 120], [1310, 331.6, 100, 117, 133], [1640, 414.6, 125, 146, 167],
    [1970, 497.6, 150, 175, 200], [2300, 580.6, 175, 204, 233], [2630, 663.2, 200, 233, 266], [2955, 746.2, 224, 262, 300], [3240, 829.2, 249, 292, 333],
  ],
};

/** Nuheat Mesh, 120 V: [model, ft² stated, roll length ft (20 in wide), watts]. Data sheet H59982, p. 3. */
const NUHEAT: [string, number, number, number][] = [
  ['N1M012', 12, 8, 139], ['N1M015', 15, 9, 170], ['N1M025', 25, 15, 300], ['N1M030', 30, 19, 344], ['N1M040', 40, 23, 442], ['N1M050', 50, 29, 563], ['N1M060', 60, 36, 720],
  ['N1M070', 70, 41, 809], ['N1M080', 80, 49, 947], ['N1M085', 85, 52, 1022], ['N1M095', 95, 58, 1161], ['N1M110', 110, 65, 1299], ['N1M120', 120, 73, 1461],
];

/** The spec's choices, with what this system does not have put right. */
export function heatChoices(spec: HeatSpec): { system: HeatSystem; volts: HeatVolts; spacing: HeatSpacing | null; clearance: number } {
  const system = heatSystem(spec.system);
  return {
    system,
    volts: system.volts.includes(spec.volts) ? spec.volts : system.volts[0],
    spacing: spec.spacing && system.spacings.includes(spec.spacing) ? spec.spacing : system.spacings[0] ?? null,
    clearance: Math.max(system.clearance, spec.clearance ?? 0),
  };
}

/** Every size there is for these choices, smallest first. */
export function heatSizes(spec: HeatSpec): HeatSize[] {
  const { system, volts, spacing } = heatChoices(spec);
  const size = (model: string, ft2: number, watts: number, ft?: number, fitFt2 = ft2): HeatSize => ({ model, areaMm2: ft2 * FT2, fitMm2: Math.max(ft2, fitFt2) * FT2, watts, ...(ft ? { lengthMm: ft * MM_PER_FOOT } : {}) });
  switch (system.id) {
    case 'cable-schluter':
      return SCHLUTER[volts].map(([no, ft, three, mixed, w]) => size(`DHE HK ${volts} ${no}`, spacing === '3-2' ? mixed : three, w, ft));
    case 'cable-warmup':
      return WARMUP[volts].map(([w, ft, ...ft2]) => size(`NADCM-C-${volts}-${w}`, ft2[system.spacings.indexOf(spacing!)], w, ft));
    case 'mesh-nuheat':
      return NUHEAT.map(([model, ft2, ft, w]) => size(model, ft2, w, undefined, (20 / 12) * ft));
    default:
      return (spec.sizes ?? []).filter((s) => s.areaMm2 > 0).map((s) => ({ model: '', areaMm2: s.areaMm2, fitMm2: s.areaMm2, watts: Math.max(0, s.watts) })).sort((a, b) => a.areaMm2 - b.areaMm2);
  }
}

/** How far apart two runs are, mm: the makers' own area for a length of cable. Mesh, and a cable of the user's own: 3 in. */
export function runSpacing(spec: HeatSpec): number {
  const s = heatSizes(spec).filter((x) => x.lengthMm);
  const last = s[s.length - 1];
  return last ? last.areaMm2 / last.lengthMm! : 3 * MM_PER_INCH;
}

/** The heat with its keep-outs moved: plan space ↔ the layout room's own. */
export function moveHeat(heat: HeatSpec, dx: number, dy: number): HeatSpec {
  return heat.keepOuts?.length && (dx || dy) ? { ...heat, keepOuts: heat.keepOuts.map((k) => ({ ...k, x: k.x + dx, y: k.y + dy })) } : heat;
}
