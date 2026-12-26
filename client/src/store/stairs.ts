/**
 * 042 — flights of stairs: a new one, an edit held to the engine's limits, a
 * saved one checked, and which one is on screen. What each size means is in the
 * spec's design.md. The layout is worked out where it is read (`stairLayout`):
 * it is small, and a flight is never changed in place.
 */
import { defaultThickness, layoutStair, MAX_FLIGHTS, MAX_RISERS, MM_PER_INCH, STAIR_LIMITS, stairTreads, stairTrim, type AlignmentMode, type StairFlight, type StairLayout, type TileConfig } from '@tileflow/geometry';
import type { MeasurementSystem } from '../utils/measurements';
import { validTile } from '../utils/mix';

export interface StairView {
  stairs: StairFlight[];
  activeStairId: string | null;
  /** Which tile the Tile panel edits when the risers have their own */
  stairPart: 'tread' | 'riser';
  view: 'floor' | 'walls' | 'stairs';
}

export const activeStair = (s: StairView): StairFlight | undefined => (s.view === 'stairs' ? s.stairs.find((f) => f.id === s.activeStairId) : undefined);

/** The risers' own tile is the one being edited. */
export const onRiserTile = (s: StairView, f = activeStair(s)): boolean => Boolean(f?.riserTile && s.stairPart === 'riser');
export const stairTile = (s: StairView): TileConfig | undefined => {
  const f = activeStair(s);
  return f && (onRiserTile(s, f) ? f.riserTile! : f.tileConfig);
};
/** Its surface: a tile on treads is a floor tile, on risers alone a wall one. */
export const stairKind = (s: StairView): 'floor' | 'wall' => {
  const f = activeStair(s);
  return f && (onRiserTile(s, f) || !f.treads) ? 'wall' : 'floor';
};

const laid = new WeakMap<StairFlight, StairLayout>();
export function stairLayout(f: StairFlight): StairLayout {
  let l = laid.get(f);
  if (!l) laid.set(f, (l = layoutStair(f)));
  return l;
}
/** Edge trim to buy, whole mm. */
export const trimOf = (f: StairFlight) => Math.round(stairTrim(f, stairLayout(f)));

export function newFlight(id: string, name: string, system: MeasurementSystem): StairFlight {
  const i = MM_PER_INCH;
  const tile: TileConfig = system === 'imperial' ? { width: 24 * i, height: 12 * i, grout: i / 8, pattern: 'grid' } : { width: 600, height: 300, grout: 3, pattern: 'grid' };
  const size = system === 'imperial' ? { width: 36 * i, rise: 7.5 * i, run: 10 * i, nosing: i } : { width: 900, rise: 180, run: 270, nosing: 20 };
  return { id, name, risers: 13, ...size, thickness: defaultThickness(tile), top: 'floor', treads: true, faces: true, tileConfig: tile, left: 'wall', right: 'wall', edge: 'trim', align: 'auto' };
}

export function nextFlightName(list: StairFlight[]): string {
  const names = new Set(list.map((f) => f.name));
  if (!names.has('Stairs')) return 'Stairs';
  let n = 2;
  while (names.has(`Stairs ${n}`)) n++;
  return `Stairs ${n}`;
}

const held = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/** An edit that keeps a flight a flight: sizes in range, something tiled, no riser tile where it cannot be. */
export function withStair(f: StairFlight, patch: Partial<StairFlight>): StairFlight {
  const out: StairFlight = { ...f, ...patch, id: f.id };
  out.name = out.name.trim().slice(0, 60) || f.name;
  out.risers = Math.round(held(out.risers, [1, MAX_RISERS]));
  // One riser up to the upper floor has no tread of its own.
  if (stairTreads(out) === 0) out.faces = true;
  for (const k of ['width', 'rise', 'run', 'nosing', 'thickness'] as const) out[k] = held(out[k], STAIR_LIMITS[k]);
  if (out.firstRise === undefined) delete out.firstRise;
  else out.firstRise = held(out.firstRise, STAIR_LIMITS.rise);
  if (!out.treads && !out.faces) out[patch.treads === false ? 'faces' : 'treads'] = true;
  if (!out.shift) delete out.shift;
  else out.shift = held(out.shift, [-out.width, out.width]);
  // Only one of them tiled: one tile.
  if (out.riserTile && !(out.treads && out.faces)) {
    if (!out.treads) out.tileConfig = out.riserTile;
    delete out.riserTile;
  }
  if (!out.riserTile) delete out.riserTile;
  return out;
}

export const ALIGN: Record<AlignmentMode, StairFlight['align']> = { optimize: 'auto', 'center-tile': 'tile', 'center-grout': 'joint' };
export const alignmentOf = (f: StairFlight): AlignmentMode => (f.align === 'auto' ? 'optimize' : f.align === 'tile' ? 'center-tile' : 'center-grout');

const num = (v: unknown, [lo, hi]: readonly [number, number]): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo - 1e-6 && v <= hi + 1e-6;

/** Saved flights, checked: one that is malformed is left out rather than guessed at. */
export function parseStairs(raw: unknown): StairFlight[] {
  if (!Array.isArray(raw)) return [];
  const out: StairFlight[] = [];
  for (const v of raw.slice(0, MAX_FLIGHTS) as Partial<StairFlight>[]) {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !v.id || out.some((f) => f.id === v.id)) continue;
    const tile = validTile(v.tileConfig);
    const riser = v.riserTile === undefined ? undefined : validTile(v.riserTile);
    if (!tile || riser === null) continue;
    if (!(['width', 'rise', 'run', 'nosing', 'thickness'] as const).every((k) => num(v[k], STAIR_LIMITS[k]))) continue;
    if (!Number.isInteger(v.risers) || !num(v.risers, [1, MAX_RISERS]) || (v.firstRise !== undefined && !num(v.firstRise, STAIR_LIMITS.rise))) continue;
    const side = (x: unknown) => (x === 'open' ? 'open' : 'wall');
    const f: StairFlight = {
      id: v.id.slice(0, 40), name: typeof v.name === 'string' && v.name ? v.name.slice(0, 60) : 'Stairs',
      width: v.width!, risers: v.risers!, rise: v.rise!, run: v.run!, nosing: v.nosing!, thickness: v.thickness!,
      ...(v.firstRise !== undefined ? { firstRise: v.firstRise } : {}),
      top: v.top === 'tread' ? 'tread' : 'floor', treads: v.treads !== false, faces: v.faces !== false,
      tileConfig: tile, ...(riser ? { riserTile: riser } : {}),
      left: side(v.left), right: side(v.right), edge: v.edge === 'tile' ? 'tile' : 'trim',
      align: v.align === 'tile' || v.align === 'joint' ? v.align : 'auto',
      ...(num(v.shift, [-6000, 6000]) && v.shift ? { shift: v.shift } : {}),
    };
    out.push(withStair(f, {}));
  }
  return out;
}
