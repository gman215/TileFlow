/**
 * 044 — where electric floor heating can go: the floor less its cut-outs, what
 * the user keeps clear, and the maker's clearance from all of it. Real polygons,
 * so what overlaps comes off once. Parts that do not join are kept apart: one
 * cable cannot heat two of them.
 */
import polygonClipping, { type MultiPolygon, type Polygon as PcPolygon, type Ring } from 'polygon-clipping';
import type { Polygon, Room, Vec2 } from '../types';
import { MM_PER_INCH } from '../types';
import { showerSlope } from '../shower/slope';
import { rectShape, rectToPolygon, signedArea } from '../utils/math';
import type { HeatSpec, KeepOut } from './systems';

export interface HeatPart {
  outline: Polygon;
  holes: Polygon[];
  areaMm2: number;
}

export interface HeatZone {
  /** 'shower': a sloped shower floor, left out until the user includes it. 'failed': the outline could not be worked out. */
  status: 'ok' | 'shower' | 'failed';
  /** Largest first */
  parts: HeatPart[];
  areaMm2: number;
  /** The tiled floor, cut-outs off */
  floorMm2: number;
}

/** 4 in (100 mm) from a drain: Schluter's handbook, p. 20. */
export const DRAIN_CLEARANCE = 4 * MM_PER_INCH;
/** Slivers of rounding, not floor: 1 in². */
const DUST = MM_PER_INCH ** 2;

const near = (n: number) => Math.round(n * 1000) / 1000;
const ringOf = (v: Vec2[]): Ring => [...v, v[0]].map((p): [number, number] => [near(p.x), near(p.y)]);
const pointsOf = (r: Ring): Vec2[] => r.slice(0, -1).map(([x, y]) => ({ x, y }));

/** Without the corners nobody could see: rounding leaves them, and every one is another strip. */
function tidy(v: Vec2[]): Vec2[] {
  const out = [...v];
  for (let i = 0, still = 0; out.length > 3 && still < out.length; ) {
    const n = out.length;
    const [a, p, b] = [out[(i + n - 1) % n], out[i % n], out[(i + 1) % n]];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const off = l < 1e-6 ? 0 : Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l;
    if (off < 0.02 || Math.hypot(p.x - a.x, p.y - a.y) < 0.02) {
      out.splice(i % n, 1);
      still = 0;
    } else {
      i++;
      still++;
    }
    i %= out.length;
  }
  return out;
}

/** How far a strip reaches over its edge, mm: it overlaps what it meets, and never just touches it. */
const LIP = 1;

/**
 * Everything within `d` of a ring, on its left (`side` 1: the inside of an
 * outline as the library winds it) or its right (-1): one strip an edge. Where
 * the strips part, on the outside of a turn, each runs on to the mitre, or by
 * `d` round a corner too sharp for one, so nothing nearer than `d` is missed.
 */
function strips(ring: Vec2[], d: number, side: 1 | -1): PcPolygon[] {
  const v = tidy(ring);
  const n = v.length;
  if (n < 3 || !(d > 0)) return [];
  const u = v.map((p, i) => {
    const q = v[(i + 1) % n];
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
  });
  // At each corner: how far its two strips run on.
  const on = v.map((_, i) => {
    const [a, b] = [u[(i + n - 1) % n], u[i]];
    const turn = -side * Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
    return turn <= 0 ? 0 : turn > Math.PI / 2 + 0.01 ? d : d * Math.tan(turn / 2);
  });
  return v.map((p, i) => {
    const q = v[(i + 1) % n];
    const at = (r: Vec2, along: number, k: number): Vec2 => ({ x: r.x + u[i].x * along - u[i].y * k * side, y: r.y + u[i].y * along + u[i].x * k * side });
    const [from, to] = [-on[i], on[(i + 1) % n]];
    return [ringOf([at(p, from, -LIP), at(q, to, -LIP), at(q, to, d), at(p, from, d)])];
  });
}

const moved = (g: PcPolygon, by: number): PcPolygon => g.map((r) => r.map(([x, y]): [number, number] => [x + by, y + by * 0.7]));
/**
 * Now and then the library loses its place where edges all but coincide. A few
 * hundredths of a millimetre aside, they do not.
 */
function steady(op: 'difference' | 'union' | 'intersection', a: MultiPolygon, b: MultiPolygon): MultiPolygon {
  for (const by of [0, 0.013, -0.029, 0.071, -0.17]) {
    try {
      return polygonClipping[op](a, by ? b.map((p) => moved(p, by)) : b);
    } catch {
      /* the next one */
    }
  }
  throw new Error('outline');
}
// One at a time: many at once are what it loses its place among.
const less = (from: MultiPolygon, off: PcPolygon[]): MultiPolygon => off.reduce((a, p) => (a.length ? steady('difference', a, [p]) : a), from);
const plus = (from: MultiPolygon, on: PcPolygon[]): MultiPolygon => on.reduce((a, p) => steady('union', a, [p]), from);

const pc = (p: Polygon): PcPolygon => [ringOf(p.vertices)];
/** Wound the library's way: an outline's inside on its left, and a hole's outside. */
const wound = (p: Polygon): MultiPolygon => polygonClipping.union([pc(p)]);
const within = (g: MultiPolygon, d: number): PcPolygon[] => g.flatMap((p) => p.flatMap((r) => strips(pointsOf(r), d, 1)));
const around = (g: MultiPolygon, d: number): PcPolygon[] => g.flatMap((p) => p.flatMap((r) => strips(pointsOf(r), d, -1)));
const grown = (p: Polygon, d: number): PcPolygon[] => (p.vertices.length >= 3 ? [pc(p), ...around(wound(p), d)] : []);

const ringArea = (r: Ring) => Math.abs(signedArea({ vertices: pointsOf(r) }));
const areaOf = (p: PcPolygon) => p.reduce((a, r, i) => (i === 0 ? ringArea(r) : a - ringArea(r)), 0);
const total = (g: MultiPolygon) => g.reduce((a, p) => a + areaOf(p), 0);

export const keepOutPolygon = (k: Pick<KeepOut, 'x' | 'y' | 'width' | 'height'>): Polygon => rectToPolygon(k.x, k.y, k.width, k.height);

/**
 * The heatable floor of `room`. `spacing` is one cable run's: a strip narrower
 * than that is left out. `blocked`: what else stands on this floor (a
 * neighbour's curb), room space.
 */
export function heatZone(room: Room, spec: Pick<HeatSpec, 'keepOuts' | 'shower'>, opts: { clearance: number; spacing: number; blocked?: Polygon[] }): HeatZone {
  const shape = room.shape ?? rectShape(room.width, room.height);
  const { clearance: d, spacing } = opts;
  try {
    const floor = less(wound(shape.boundary), shape.holes.filter((h) => h.vertices.length >= 3).map(pc));
    const floorMm2 = total(floor);
    if (room.shower && !spec.shower) return { status: 'shower', parts: [], areaMm2: 0, floorMm2 };
    const drain = room.shower ? showerSlope(room)?.footprint : undefined;
    // A shower whose drain cannot be placed has nothing to measure from.
    if (room.shower && !(drain && drain.vertices.length >= 3)) return { status: 'failed', parts: [], areaMm2: 0, floorMm2 };
    const clear = less(floor, [
      ...within(floor, d),
      ...(spec.keepOuts ?? []).filter((k) => k.width > 0 && k.height > 0).map((k) => pc(rectToPolygon(k.x - d, k.y - d, k.width + 2 * d, k.height + 2 * d))),
      ...(opts.blocked ?? []).flatMap((p) => grown(p, d)),
      ...(drain ? grown(drain, Math.max(d, DRAIN_CLEARANCE)) : []),
    ]);
    // An opening: in by half a run and out again. What is too narrow for a run does not come back.
    const core = less(clear, within(clear, spacing / 2)).filter((p) => areaOf(p) > 0);
    const wide = core.length ? steady('intersection', clear, plus(core, around(core, spacing / 2))) : [];
    const parts = wide
      .map((p): HeatPart => {
        const [outline, ...holes] = p.map((r): Polygon => ({ vertices: tidy(pointsOf(r)) }));
        return { outline, holes, areaMm2: areaOf(p) };
      })
      .filter((p) => p.areaMm2 > DUST)
      .sort((a, b) => b.areaMm2 - a.areaMm2);
    return { status: 'ok', parts, areaMm2: parts.reduce((a, p) => a + p.areaMm2, 0), floorMm2 };
  } catch {
    return { status: 'failed', parts: [], areaMm2: 0, floorMm2: 0 };
  }
}
