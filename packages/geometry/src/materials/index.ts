/**
 * 029 — thinset and grout from what is tiled: area, tile, joint and pattern.
 * Coverage and the grout formula are the manufacturers' (sources in the spec's
 * design.md). Needs are kept unrounded and rounded once, per product bought.
 */
import type { TileConfig } from '../types';
import { tileFaceArea } from '../types';
import { basketweaveBlock } from '../patterns';
import { chevronGeometry, partsPerRepeat, patternParts } from '../patterns/p017';

const IN = 25.4;
const MM2_PER_FT2 = 92_903.04;

/** What a tile's materials depend on. */
export type MaterialTile = Pick<TileConfig, 'width' | 'height' | 'grout' | 'pattern'> & Partial<Pick<TileConfig, 'angle'>>;

/**
 * The share of the tiled area that is joint: 1 − tile ÷ cell over one repeat.
 * The usual (A + B) ÷ (A × B) × joint is its first-order form.
 */
export function jointFraction(t: MaterialTile): number {
  const { width: w, height: h } = t;
  const g = Math.max(0, t.grout);
  if (!(w > 0) || !(h > 0) || g === 0) return 0;
  let face = w * h;
  let cell = (w + g) * (h + g);
  if (t.pattern === 'hexagon') {
    face = tileFaceArea(t);
    cell = (Math.sqrt(3) / 2) * (w + g) ** 2;
  } else if (t.pattern === 'basketweave') {
    const { k, B } = basketweaveBlock(t as TileConfig);
    face = k * w * h;
    cell = B * B;
  } else if (t.pattern === 'chevron') {
    const c = chevronGeometry(t);
    cell = (c.col + g) * c.pitch;
  } else if (t.pattern === 'windmill' || t.pattern === 'versailles') {
    const n = partsPerRepeat(t as TileConfig)!;
    face = patternParts(t as TileConfig)!.reduce((a, p, i) => a + n[i] * p.width * p.height, 0);
    cell = t.pattern === 'windmill' ? (w + h + 2 * g) ** 2 : 18 * (w + g) ** 2;
  }
  return Math.min(1, Math.max(0, 1 - face / cell));
}

/** Dry grout per litre of joint, kg (Mapei's 1.6). */
export const GROUT_KG_PER_L = 1.6;
/** Left in the bucket and washed off the face. */
export const GROUT_WASTE = 0.1;

/** Dry grout for an area, kg, with the waste. */
export function groutKg(areaMm2: number, tile: MaterialTile, thicknessMm: number): number {
  if (!(areaMm2 > 0) || !(thicknessMm > 0)) return 0;
  return ((areaMm2 * jointFraction(tile) * thicknessMm) / 1e6) * GROUT_KG_PER_L * (1 + GROUT_WASTE);
}

export type NotchId = 'v3-16' | 'sq1-4' | 'sq1-4x3-8' | 'sq1-2' | 'sq1-2x3-4';

/** Smallest first; coverage is the low end of the chart, ft² per 44–50 lb (20–22.7 kg) bag. */
export const NOTCHES: { id: NotchId; imperial: string; metric: string; ft2PerBag: number }[] = [
  { id: 'v3-16', imperial: '3/16 × 1/4 in V-notch', metric: '4.5 × 6 mm V-notch', ft2PerBag: 150 },
  { id: 'sq1-4', imperial: '1/4 × 1/4 in square notch', metric: '6 × 6 mm square notch', ft2PerBag: 75 },
  { id: 'sq1-4x3-8', imperial: '1/4 × 3/8 in square notch', metric: '6 × 10 mm square notch', ft2PerBag: 55 },
  { id: 'sq1-2', imperial: '1/2 × 1/2 in square notch', metric: '12 × 12 mm square notch', ft2PerBag: 38 },
  { id: 'sq1-2x3-4', imperial: '1/2 × 3/4 in square notch', metric: '12 × 19 mm square notch', ft2PerBag: 25 },
];

export const isNotch = (v: unknown): v is NotchId => NOTCHES.some((n) => n.id === v);

/** The longest side of any piece laid; a Versailles set's largest is three modules. */
function longestSide(t: MaterialTile): number {
  const parts = patternParts(t as TileConfig);
  return Math.max(t.width, t.pattern === 'hexagon' ? 0 : t.height, ...(parts ?? []).flatMap((p) => [p.width, p.height]));
}

/** Nominal sizes: a 100 mm tile is a "4 in", a 380 mm a "15 in". */
const upTo = (mm: number, inches: number) => mm <= inches * IN + 1;

/** "Large and heavy" tile, which has its own mortar: any side over 15 in. */
export const isLargeTile = (t: MaterialTile) => !upTo(longestSide(t), 15);

export function defaultNotch(t: MaterialTile): NotchId {
  const side = longestSide(t);
  return upTo(side, 4) ? 'v3-16' : upTo(side, 8) ? 'sq1-4' : upTo(side, 15) ? 'sq1-4x3-8' : 'sq1-2';
}

/** A usual thickness for the size, mm — an assumption to check against the box. */
export function defaultThickness(t: MaterialTile): number {
  const side = longestSide(t);
  return upTo(side, 4) ? 6 : upTo(side, 15) ? 8 : 10;
}

/** Bags of thinset for an area, unrounded. */
export function thinsetBags(areaMm2: number, notch: NotchId): number {
  return areaMm2 > 0 ? areaMm2 / MM2_PER_FT2 / NOTCHES.find((n) => n.id === notch)!.ft2PerBag : 0;
}

/** Whole bags: 2.0000001 is 2. */
export const wholeBags = (need: number) => (need > 0 ? Math.max(1, Math.ceil(Math.round(need * 1e6) / 1e6)) : 0);

/** What the user said about a tile product; absent is the default. */
export interface MaterialSetting {
  /** mm */
  thickness?: number;
  notch?: NotchId;
}

export interface MaterialSurface {
  name: string;
  areaMm2: number;
  tile: MaterialTile;
  /** The key `settings` is by */
  product: string;
  groutColour: string;
  /** 040 — not tile: a bed of mortar at this notch, under board or a sheet membrane */
  bed?: NotchId;
}

export interface ThinsetNeed {
  large: boolean;
  bags: number;
  areaMm2: number;
  notches: NotchId[];
  surfaces: string[];
}

export interface GroutNeed {
  colour: string;
  kg: number;
  surfaces: string[];
}

export const thinsetNeeds = (surfaces: MaterialSurface[], settings: Record<string, MaterialSetting>): ThinsetNeed[] => {
  const by = new Map<boolean, ThinsetNeed>();
  for (const s of surfaces) {
    if (!(s.areaMm2 > 0)) continue;
    const large = !s.bed && isLargeTile(s.tile);
    const notch = s.bed ?? settings[s.product]?.notch ?? defaultNotch(s.tile);
    const n = by.get(large) ?? { large, bags: 0, areaMm2: 0, notches: [], surfaces: [] };
    n.bags += thinsetBags(s.areaMm2, notch);
    n.areaMm2 += s.areaMm2;
    if (!n.notches.includes(notch)) n.notches.push(notch);
    n.surfaces.push(s.name);
    by.set(large, n);
  }
  const std = by.get(false);
  const big = by.get(true);
  // Large-tile mortar sets small tile too (the chart ticks it for mosaic): when what is
  // left in its bags does the small tile, a second product is not bought for it.
  if (std && big && wholeBags(big.bags + std.bags) === wholeBags(big.bags)) {
    return [
      {
        large: true,
        bags: big.bags + std.bags,
        areaMm2: big.areaMm2 + std.areaMm2,
        notches: [...new Set([...big.notches, ...std.notches])],
        surfaces: [...big.surfaces, ...std.surfaces],
      },
    ];
  }
  return [std, big].filter((n): n is ThinsetNeed => n !== undefined);
};

export const groutNeeds = (surfaces: MaterialSurface[], settings: Record<string, MaterialSetting>): GroutNeed[] => {
  const by = new Map<string, GroutNeed>();
  for (const s of surfaces) {
    const kg = groutKg(s.areaMm2, s.tile, settings[s.product]?.thickness ?? defaultThickness(s.tile));
    if (kg === 0) continue;
    const colour = s.groutColour.toUpperCase();
    const n = by.get(colour) ?? { colour, kg: 0, surfaces: [] };
    n.kg += kg;
    n.surfaces.push(s.name);
    by.set(colour, n);
  }
  return [...by.values()];
};

export const KG_PER_LB = 0.45359237;
const GROUT_BAGS = { imperial: [10, 25], metric: [5, 20] };

/** The smallest usual bag that holds it all, else as many of the largest. Sizes in lb or kg. */
export function groutBags(kg: number, system: 'imperial' | 'metric'): { bags: number; size: number; need: number } {
  const need = system === 'imperial' ? kg / KG_PER_LB : kg;
  const sizes = GROUT_BAGS[system];
  const size = sizes.find((s) => wholeBags(need / s) <= 1) ?? sizes[sizes.length - 1];
  return { bags: wholeBags(need / size), size, need };
}

export * from './setting';
