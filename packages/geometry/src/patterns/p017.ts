/**
 * 017 — the four patterns 013 deferred: chevron, windmill, Versailles and
 * random plank. Each lays more than one tile size or shape (or a random
 * stagger), and each keeps 013's rule: generated over [0, W] × [0, H], the
 * lattice anchored on the area's centre plus the offset, the lattice-origin
 * tile's box at [O, O + (w, h)] (chevron's exception is in
 * `computeAlignmentOffset`).
 */
import type { TileConfig, TilePart, TilePolygon, Vec2 } from '../types';
import { rectToPolygon } from '../utils/math';

interface Area {
  tileConfig: TileConfig;
  areaWidth: number;
  areaHeight: number;
  offsetX: number;
  offsetY: number;
}

/** Inches, for the stagger rule. */
const IN = 25.4;
/** ANSI A108.02: tiles with a side over 18 in → offsets at most a third. */
const LONG_TILE = 18 * IN;
/** The usual minimum stagger between plank rows. */
const MIN_STAGGER = 6 * IN;

export const DEFAULT_CHEVRON_ANGLE = 45;
export const CHEVRON_ANGLES = [30, 45, 60] as const;

/** The chevron angle in radians, clamped to 20–70°. */
export function chevronAngle(c: Pick<TileConfig, 'angle'>): number {
  const deg = typeof c.angle === 'number' && Number.isFinite(c.angle) ? Math.min(70, Math.max(20, c.angle)) : DEFAULT_CHEVRON_ANGLE;
  return (deg * Math.PI) / 180;
}

/** Chevron geometry from the tile: long edge ℓ, width h, column width c, end e, rise. */
export function chevronGeometry(c: Pick<TileConfig, 'width' | 'height' | 'grout' | 'angle'>) {
  const l = Math.max(c.width, c.height);
  const h = Math.min(c.width, c.height);
  const th = chevronAngle(c);
  const col = l * Math.cos(th);
  const end = h / Math.cos(th);
  const rise = col * Math.tan(th);
  const pitch = (h + c.grout) / Math.cos(th);
  return { l, h, th, col, end, rise, pitch, portrait: c.height > c.width };
}

/** Versailles: the module U = m + g and a k × l piece's size. */
export function versaillesPiece(c: Pick<TileConfig, 'width' | 'grout'>, k: number, l: number) {
  const U = c.width + c.grout;
  return { width: k * U - c.grout, height: l * U - c.grout };
}

/**
 * The Versailles repeat, in modules: bands of 6 × 3 on the lattice (6, 0),
 * (1, 3). Two small squares, a 1 × 2, a 2 × 3 and two 2 × 2 — the common
 * 8 × 8 / 8 × 16 / 16 × 16 / 16 × 24 set. Of the one-set repeats an
 * exhaustive search finds, this one leaves no vertical joint unbroken.
 * [x, y, k (across), l (down), part]
 */
const VERSAILLES: [number, number, number, number, number][] = [
  [0, 0, 1, 1, 0],
  [1, 0, 1, 1, 0],
  [2, 0, 2, 1, 1],
  [4, 0, 2, 3, 3],
  [0, 1, 2, 2, 2],
  [2, 1, 2, 2, 2],
];

/**
 * The sizes or hands a pattern lays, in `part` order; null when it lays one
 * tile (every pattern before 017, and random plank).
 */
export function patternParts(c: TileConfig): TilePart[] | null {
  switch (c.pattern) {
    case 'chevron':
      return [
        { name: 'Left', width: c.width, height: c.height },
        { name: 'Right', width: c.width, height: c.height },
      ];
    case 'windmill': {
      const L = Math.max(c.width, c.height);
      const S = Math.min(c.width, c.height);
      const sq = Math.max(0, L - S - c.grout);
      return [
        { name: 'Rectangle', width: c.width, height: c.height },
        { name: 'Square', width: sq, height: sq },
      ];
    }
    case 'versailles': {
      const p = (k: number, l: number) => versaillesPiece(c, k, l);
      return [
        { name: 'Small square', ...p(1, 1) },
        { name: 'Small rectangle', ...p(2, 1) },
        { name: 'Square', ...p(2, 2) },
        { name: 'Large rectangle', ...p(2, 3) },
      ];
    }
    default:
      return null;
  }
}

/** How many of each part one repeat lays — for quick estimates and tests. */
export function partsPerRepeat(c: TileConfig): number[] | null {
  if (c.pattern === 'chevron') return [1, 1];
  if (c.pattern === 'windmill') return [4, 1];
  if (c.pattern === 'versailles') return [2, 1, 2, 1];
  return null;
}

function range(origin: number, extent: number, step: number) {
  return { min: Math.floor(-origin / step) - 2, max: Math.ceil((extent - origin) / step) + 2 };
}

const tag = (p: TilePolygon, part: number): TilePolygon => ((p.part = part), p);

/**
 * Generate in landscape and swap x ↔ y for a portrait tile: a pattern laid ↕
 * is the same pattern turned a quarter (a reflection, which these patterns
 * are symmetric under up to hand).
 */
function transposed(params: Area, gen: (p: Area) => TilePolygon[]): TilePolygon[] {
  const t = params.tileConfig;
  const swapped = gen({
    tileConfig: { ...t, width: t.height, height: t.width },
    areaWidth: params.areaHeight,
    areaHeight: params.areaWidth,
    offsetX: params.offsetY,
    offsetY: params.offsetX,
  });
  return swapped.map((p) => {
    const q: TilePolygon = { vertices: p.vertices.map((v) => ({ x: v.y, y: v.x })).reverse() };
    if (p.part !== undefined) q.part = p.part;
    return q;
  });
}

// ─── Chevron ─────────────────────────────────────────────────────────────────

export function generateChevron(params: Area): TilePolygon[] {
  if (params.tileConfig.height > params.tileConfig.width) {
    // Points turn to the side; the hands swap under the reflection.
    return transposed(params, generateChevron).map((p) => tag(p, 1 - (p.part ?? 0)));
  }
  const { tileConfig, areaWidth, areaHeight, offsetX, offsetY } = params;
  const g = tileConfig.grout;
  const { col, end, rise, pitch } = chevronGeometry(tileConfig);
  const out: TilePolygon[] = [];
  if (!(col > 0) || !(pitch > 0)) return out;
  const pair = 2 * (col + g);
  const ox = areaWidth / 2 + offsetX;
  const oy = areaHeight / 2 + offsetY;
  const cols = range(ox, areaWidth, pair);
  // A column's tiles reach `rise + end` below their top; pad the row range by it.
  const rows = range(oy, areaHeight + rise + end, pitch);
  for (let i = cols.min; i <= cols.max; i++) {
    const x0 = ox + i * pair;
    const x1 = x0 + col + g;
    for (let j = rows.min - Math.ceil((rise + end) / pitch); j <= rows.max; j++) {
      const y = oy + j * pitch;
      // Left hand: rises to the right; its box's top-left is (x0, y).
      out.push(
        tag(
          { vertices: [{ x: x0, y: y + rise }, { x: x0 + col, y }, { x: x0 + col, y: y + end }, { x: x0, y: y + rise + end }] },
          0
        )
      );
      // Right hand: falls to the right, its top-left end level with the left's top-right.
      out.push(
        tag(
          { vertices: [{ x: x1, y }, { x: x1 + col, y: y + rise }, { x: x1 + col, y: y + rise + end }, { x: x1, y: y + end }] },
          1
        )
      );
    }
  }
  return out;
}

// ─── Windmill ────────────────────────────────────────────────────────────────

export function generateWindmill(params: Area): TilePolygon[] {
  if (params.tileConfig.height > params.tileConfig.width) return transposed(params, generateWindmill);
  const { tileConfig, areaWidth, areaHeight, offsetX, offsetY } = params;
  const g = tileConfig.grout;
  const L = tileConfig.width;
  const S = tileConfig.height;
  const Lp = L + g;
  const Sp = S + g;
  const sq = L - S - g;
  const P = Lp + Sp;
  const out: TilePolygon[] = [];
  if (!(P > 0) || !(S > 0)) return out;
  const ox = areaWidth / 2 + offsetX;
  const oy = areaHeight / 2 + offsetY;
  const cols = range(ox, areaWidth, P);
  const rows = range(oy, areaHeight, P);
  for (let j = rows.min; j <= rows.max; j++) {
    for (let i = cols.min; i <= cols.max; i++) {
      const x = ox + i * P;
      const y = oy + j * P;
      out.push(tag(rectToPolygon(x, y, L, S), 0));
      out.push(tag(rectToPolygon(x + Lp, y, S, L), 0));
      out.push(tag(rectToPolygon(x + Sp, y + Lp, L, S), 0));
      out.push(tag(rectToPolygon(x, y + Sp, S, L), 0));
      // A tile that leaves no room for the square lays without it (the Tile step warns).
      if (sq > 0.5) out.push(tag(rectToPolygon(x + Sp, y + Sp, sq, sq), 1));
    }
  }
  return out;
}

// ─── Versailles ──────────────────────────────────────────────────────────────

export function generateVersailles(params: Area): TilePolygon[] {
  const { tileConfig, areaWidth, areaHeight, offsetX, offsetY } = params;
  const g = tileConfig.grout;
  const U = tileConfig.width + g;
  const out: TilePolygon[] = [];
  if (!(U > 0) || !(tileConfig.width > 0)) return out;
  const ox = areaWidth / 2 + offsetX;
  const oy = areaHeight / 2 + offsetY;
  const bands = range(oy, areaHeight, 3 * U);
  for (let j = bands.min; j <= bands.max; j++) {
    const bx = ox + j * U;
    const by = oy + j * 3 * U;
    const cols = range(bx, areaWidth, 6 * U);
    for (let i = cols.min; i <= cols.max; i++) {
      const x0 = bx + i * 6 * U;
      for (const [x, y, k, l, part] of VERSAILLES) {
        out.push(tag(rectToPolygon(x0 + x * U, by + y * U, k * U - g, l * U - g), part));
      }
    }
  }
  return out;
}

// ─── Random plank ────────────────────────────────────────────────────────────

/** A 32-bit integer hash of (seed, row): the same row always draws the same numbers. */
function rowRandom(seed: number, row: number, k: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(row | 0, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The joint distance allowed between neighbouring rows of a plank `w` long, as [min, max] (mod W′). */
export function plankStagger(c: Pick<TileConfig, 'width' | 'height' | 'grout'>): { min: number; max: number } {
  const w = Math.max(c.width, c.height);
  const W = w + c.grout;
  const min = Math.min(MIN_STAGGER, W / 3);
  const max = w > LONG_TILE ? W / 3 : W / 2;
  return { min, max: Math.max(min, max) };
}

/** Distance between two joint positions on a period W, either way round. */
const jointGap = (a: number, b: number, W: number) => {
  const d = (((a - b) % W) + W) % W;
  return Math.min(d, W - d);
};

/**
 * Each row's shift along the plank, rows `min`..`max` relative to the lattice
 * origin (row 0 has shift 0). Walked out from row 0 both ways, each step a
 * seeded draw from the allowed band, avoiding a joint lined up with the row
 * two back (a "ladder").
 */
export function plankShifts(c: TileConfig, min: number, max: number): Map<number, number> {
  const w = c.width;
  const W = w + c.grout;
  const { min: lo, max: hi } = plankStagger(c);
  const seed = typeof c.seed === 'number' && Number.isFinite(c.seed) ? Math.round(c.seed) : 1;
  const out = new Map<number, number>([[0, 0]]);
  const step = (row: number, prev: number, prev2: number | undefined) => {
    for (let k = 0; k < 8; k++) {
      const d = lo + rowRandom(seed, row, k) * (hi - lo);
      const s = (prev + (rowRandom(seed, row, 100 + k) < 0.5 ? d : -d) + W) % W;
      if (prev2 === undefined || jointGap(s, prev2, W) >= lo / 2 || k === 7) return s;
    }
    return prev;
  };
  for (let j = 1; j <= max; j++) out.set(j, step(j, out.get(j - 1)!, out.get(j - 2)));
  for (let j = -1; j >= min; j--) out.set(j, step(j, out.get(j + 1)!, out.get(j + 2)));
  return out;
}

export function generateRandomPlank(params: Area): TilePolygon[] {
  if (params.tileConfig.height > params.tileConfig.width) return transposed(params, generateRandomPlank);
  const { tileConfig, areaWidth, areaHeight, offsetX, offsetY } = params;
  const tw = tileConfig.width + tileConfig.grout;
  const th = tileConfig.height + tileConfig.grout;
  const out: TilePolygon[] = [];
  if (!(tw > 0) || !(th > 0)) return out;
  const ox = areaWidth / 2 + offsetX;
  const oy = areaHeight / 2 + offsetY;
  const rows = range(oy, areaHeight, th);
  const shifts = plankShifts(tileConfig, Math.min(rows.min, 0), Math.max(rows.max, 0));
  const cols = range(ox, areaWidth, tw);
  for (let j = rows.min; j <= rows.max; j++) {
    const s = shifts.get(j) ?? 0;
    // Shift left by a whole plank when s > 0 so the row still starts before the area.
    for (let i = cols.min - 1; i <= cols.max; i++) {
      out.push(rectToPolygon(ox + i * tw + s, oy + j * th, tileConfig.width, tileConfig.height));
    }
  }
  return out;
}

/** Alignment exceptions (013's rule otherwise). Null = use the rule. */
export function alignment017(c: TileConfig, mode: 'center-tile' | 'center-grout'): { offsetX: number; offsetY: number } | null {
  if (c.pattern !== 'chevron') return null;
  const { col, end, rise } = chevronGeometry(c);
  const g = c.grout;
  // The origin tile's box is col × (rise + end); the V's point sits on the
  // joint between the two hands at the top of the left one's right end.
  const r = mode === 'center-tile' ? { x: -col / 2, y: -(rise + end) / 2 } : { x: -col - g / 2, y: 0 };
  return c.height > c.width ? { offsetX: r.y, offsetY: r.x } : { offsetX: r.x, offsetY: r.y };
}

/** Search periods for the optimizer. Null = the pattern is not 017's. */
export function unit017(c: TileConfig): { unitX: number; unitY: number } | null {
  const g = c.grout;
  let u: { unitX: number; unitY: number } | null = null;
  const portrait = c.height > c.width;
  switch (c.pattern) {
    case 'chevron': {
      const { col, pitch } = chevronGeometry(c);
      u = { unitX: 2 * (col + g), unitY: pitch };
      break;
    }
    case 'windmill': {
      const P = c.width + c.height + 2 * g;
      return { unitX: P, unitY: P };
    }
    case 'versailles':
      return { unitX: 6 * (c.width + g), unitY: 3 * (c.width + g) };
    case 'random-plank':
      return { unitX: c.width + g, unitY: c.height + g };
    default:
      return null;
  }
  return portrait ? { unitX: u.unitY, unitY: u.unitX } : u;
}

export type { Vec2 };
