/**
 * 016 R2 — a shower floor's slope: the planes it is screeded to, the rise at
 * the walls and the curb, the mortar it takes and what is wrong with it.
 *
 * Level perimeter (design.md D2): every wall is at the same height H and the
 * floor falls to the drain. For a centre drain each wall gets its own plane
 * through the drain, so the planes meet on straight lines from the drain to
 * the corners (the "envelope"). For a linear drain the floor falls straight to
 * the channel. Pure: every figure the UI shows comes from here (Constitution I).
 */
import polygonClipping from 'polygon-clipping';
import type { Ring } from 'polygon-clipping';
import type { Polygon, Room, ShowerFloor, Vec2 } from '../types';
import { pointInPolygon, polygonArea, rectShape, signedArea } from '../utils/math';
import { triangulate } from '../walls/triangulate';
import { CURB_ABOVE_DRAIN_MIN, DEFAULT_MAX_RISE, MAX_SHOWER_SLOPE, MIN_BED } from './rules';

/** One plane of the floor. */
export interface ShowerFacet {
  /** The wall it rises to (centre drain), or -1 for a linear drain's sides */
  wall: number;
  /** Where it is: the triangle drain–corner–corner, or a side of the channel */
  region: Polygon;
  /** Uphill gradient (dz/dx, dz/dy); its length is the facet's slope */
  grad: Vec2;
  /** Fall per unit run */
  slope: number;
}

/** A line where two facets meet — drain to corner. */
export interface EnvelopeLine {
  from: Vec2;
  to: Vec2;
  /** The corner (outline vertex) it runs to */
  corner: number;
  /** The facets either side: walls corner-1 and corner */
  facets: [number, number];
}

export type ShowerFlag =
  | { kind: 'steep'; wall: number; slope: number; max: number }
  | { kind: 'rise'; rise: number; limit: number }
  | { kind: 'curb-low'; aboveDrain: number; min: number }
  | { kind: 'curbless'; recess: number }
  | { kind: 'outside' }
  | { kind: 'not-star' }
  | { kind: 'holes'; count: number }
  /** A drain or curb names a wall the outline no longer has (an outline edit took it) */
  | { kind: 'bad-wall'; what: 'drain' | 'curb' };

export interface ShowerSlope {
  outline: Polygon;
  kind: 'centre' | 'linear';
  /** Centre: the drain point. Linear: the channel's centre line, end to end. */
  drain: { at: Vec2 } | { line: [Vec2, Vec2] };
  /** What is not tiled over the drain: the grate square or the channel */
  footprint: Polygon;
  facets: ShowerFacet[];
  /** Envelope lines (centre drain only) */
  lines: EnvelopeLine[];
  /** Perimeter rise above the drain at the highest point, mm */
  rise: number;
  /** Highest rise along each wall, mm */
  wallRise: number[];
  /** The curb: rise of the floor under it (lowest point along it), and its top above the drain */
  curb: { wall: number; floorRise: number; aboveDrain: number } | null;
  minSlope: number;
  maxSlope: number;
  /** Height above the drain anywhere on the floor, mm */
  heightAt: (p: Vec2) => number;
  area: number;
  /** Mortar: the slope wedge plus the minimum bed, mm³ */
  volume: number;
  flags: ShowerFlag[];
  /** False when the drain cannot be sloped to (outside, not star-shaped, a bad wall) */
  ok: boolean;
}

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;

/** The room's outline: the drawn boundary or its rectangle. */
export function showerOutline(room: Room): Polygon {
  return (room.shape ?? rectShape(room.width, room.height)).boundary;
}

/** Unit normal of edge i pointing into the outline. */
export function inwardNormal(outline: Polygon, i: number): Vec2 {
  const v = outline.vertices;
  const a = v[i];
  const b = v[(i + 1) % v.length];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const s = signedArea(outline) >= 0 ? 1 : -1;
  return { x: (-(b.y - a.y) / len) * s, y: ((b.x - a.x) / len) * s };
}

/** A triangle wound the way `clipPolygon` treats as inside (as `rectToPolygon`). */
function wound(p: Polygon): Polygon {
  return signedArea(p) >= 0 ? p : { vertices: [...p.vertices].reverse() };
}

function square(c: Vec2, side: number): Polygon {
  const h = side / 2;
  return {
    vertices: [
      { x: c.x - h, y: c.y - h },
      { x: c.x + h, y: c.y - h },
      { x: c.x + h, y: c.y + h },
      { x: c.x - h, y: c.y + h },
    ],
  };
}

/** ∫ z dA of a function linear on each triangle of `poly`: Σ area · mean corner height. */
function integrate(poly: Polygon, z: (p: Vec2) => number): number {
  const idx = triangulate(poly);
  const v = poly.vertices;
  let sum = 0;
  for (let k = 0; k < idx.length; k += 3) {
    const a = v[idx[k]];
    const b = v[idx[k + 1]];
    const c = v[idx[k + 2]];
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
    sum += (area * (z(a) + z(b) + z(c))) / 3;
  }
  return sum;
}

const toRing = (p: Polygon): Ring => p.vertices.map((v) => [v.x, v.y] as [number, number]);

/** The part of `poly` on the side of line (p0, n) where n·(P − p0) ≥ 0. */
function halfOf(poly: Polygon, p0: Vec2, n: Vec2): Polygon[] {
  const big = 1e7;
  const t = { x: -n.y, y: n.x };
  const q = (a: number, b: number): [number, number] => [p0.x + t.x * a + n.x * b, p0.y + t.y * a + n.y * b];
  const half: Ring = [q(-big, 0), q(big, 0), q(big, big), q(-big, big)];
  const out = polygonClipping.intersection([toRing(poly)], [half]);
  return out.map((mp) => ({ vertices: mp[0].slice(0, -1).map(([x, y]) => ({ x, y })) })).filter((p) => p.vertices.length >= 3);
}

/**
 * The slope of a shower floor. Null when the room is not a shower.
 */
export function showerSlope(room: Room): ShowerSlope | null {
  const shower = room.shower;
  if (!shower) return null;
  return slopeOf(showerOutline(room), shower, room.shape?.holes.length ?? 0);
}

export function slopeOf(outline: Polygon, shower: ShowerFloor, holes = 0): ShowerSlope {
  const v = outline.vertices;
  const n = v.length;
  const s = shower.slope;
  const flags: ShowerFlag[] = [];
  if (holes > 0) flags.push({ kind: 'holes', count: holes });
  const area = polygonArea(outline);
  const limit = shower.maxRise ?? DEFAULT_MAX_RISE;
  const drain = shower.drain;

  const fail = (flag: ShowerFlag, d: ShowerSlope['drain'], footprint: Polygon): ShowerSlope => ({
    outline,
    kind: drain.kind,
    drain: d,
    footprint,
    facets: [],
    lines: [],
    rise: 0,
    wallRise: v.map(() => 0),
    curb: null,
    minSlope: 0,
    maxSlope: 0,
    heightAt: () => 0,
    area,
    volume: area * MIN_BED,
    flags: [...flags, flag],
    ok: false,
  });

  let facets: ShowerFacet[] = [];
  let lines: EnvelopeLine[] = [];
  let heightAt: (p: Vec2) => number;
  let footprint: Polygon;
  let drainOut: ShowerSlope['drain'];
  let H: number;
  let wedge = 0;

  if (drain.kind === 'centre') {
    const D = drain.at;
    footprint = square(D, drain.size);
    drainOut = { at: D };
    if (!pointInPolygon(D, outline)) return fail({ kind: 'outside' }, drainOut, footprint);
    // Distance from the drain to each wall's line, measured inward.
    const dist = v.map((a, i) => dot(sub(D, a), inwardNormal(outline, i)));
    if (dist.some((d) => d <= 1)) return fail({ kind: 'not-star' }, drainOut, footprint);
    H = s * Math.max(...dist);
    facets = v.map((a, i) => {
      const nIn = inwardNormal(outline, i);
      const slope = H / dist[i];
      return {
        wall: i,
        region: wound({ vertices: [D, a, v[(i + 1) % n]] }),
        grad: { x: -nIn.x * slope, y: -nIn.y * slope },
        slope,
      };
    });
    // Facet i: z = H · (1 − dᵢ(P)/dᵢ(D)) — the plane through wall i at H and the drain at 0.
    const zOn = (i: number, p: Vec2) => H * (1 - dot(sub(p, v[i]), inwardNormal(outline, i)) / dist[i]);
    lines = v.map((c, k) => ({ from: D, to: c, corner: k, facets: [(k - 1 + n) % n, k] as [number, number] }));
    heightAt = (p) => {
      for (let i = 0; i < n; i++) if (pointInPolygon(p, facets[i].region)) return Math.max(0, zOn(i, p));
      // On an edge or outside: the highest facet plane, which is the surface on a convex outline.
      return Math.max(0, Math.min(H, Math.max(...v.map((_, i) => zOn(i, p)))));
    };
    // Each facet is a triangle with z = 0, H, H at its corners: area · 2H/3.
    wedge = facets.reduce((sum, f) => sum + (polygonArea(f.region) * 2 * H) / 3, 0);
    for (const f of facets) {
      if (f.slope > MAX_SHOWER_SLOPE + 1e-9) flags.push({ kind: 'steep', wall: f.wall, slope: f.slope, max: MAX_SHOWER_SLOPE });
    }
  } else {
    const w = drain.wall;
    if (!Number.isInteger(w) || w < 0 || w >= n) {
      return fail({ kind: 'bad-wall', what: 'drain' }, { line: [v[0], v[0]] }, { vertices: [] });
    }
    const a = v[w];
    const b = v[(w + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const t = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const nIn = inwardNormal(outline, w);
    const L0 = { x: a.x + nIn.x * drain.offset, y: a.y + nIn.y * drain.offset };
    const half = Math.min(drain.length, len) / 2;
    const mid = { x: L0.x + t.x * (len / 2), y: L0.y + t.y * (len / 2) };
    const e1 = { x: mid.x - t.x * half, y: mid.y - t.y * half };
    const e2 = { x: mid.x + t.x * half, y: mid.y + t.y * half };
    drainOut = { line: [e1, e2] };
    const hw = drain.width / 2;
    footprint = wound({
      vertices: [
        { x: e1.x - nIn.x * hw, y: e1.y - nIn.y * hw },
        { x: e2.x - nIn.x * hw, y: e2.y - nIn.y * hw },
        { x: e2.x + nIn.x * hw, y: e2.y + nIn.y * hw },
        { x: e1.x + nIn.x * hw, y: e1.y + nIn.y * hw },
      ],
    });
    if (!pointInPolygon(mid, outline)) return fail({ kind: 'outside' }, drainOut, footprint);
    const signed = (p: Vec2) => dot(sub(p, L0), nIn);
    heightAt = (p) => s * Math.abs(signed(p));
    H = Math.max(...v.map(heightAt));
    for (const side of [1, -1]) {
      const nSide = { x: nIn.x * side, y: nIn.y * side };
      for (const region of halfOf(outline, L0, nSide)) {
        if (polygonArea(region) < 1) continue;
        facets.push({ wall: -1, region: wound(region), grad: { x: nSide.x * s, y: nSide.y * s }, slope: s });
        wedge += integrate(region, heightAt);
      }
    }
  }

  // Each wall's highest point: heights are linear along a wall within a facet,
  // so the ends (and for a linear drain, nothing in between) carry the maximum.
  const wallRise = v.map((a, i) => Math.max(heightAt(a), heightAt(v[(i + 1) % n])));
  let curb: ShowerSlope['curb'] = null;
  if (shower.curb && shower.curb.wall >= 0 && shower.curb.wall < n) {
    const a = v[shower.curb.wall];
    const b = v[(shower.curb.wall + 1) % n];
    // The water goes over the curb's lowest point.
    const floorRise = drain.kind === 'centre' ? H : Math.min(heightAt(a), heightAt(b));
    curb = { wall: shower.curb.wall, floorRise, aboveDrain: floorRise + shower.curb.height };
    if (curb.aboveDrain < CURB_ABOVE_DRAIN_MIN - 1e-6) flags.push({ kind: 'curb-low', aboveDrain: curb.aboveDrain, min: CURB_ABOVE_DRAIN_MIN });
  } else if (!shower.curb) {
    flags.push({ kind: 'curbless', recess: H });
  } else {
    flags.push({ kind: 'bad-wall', what: 'curb' });
  }
  if (H > limit + 1e-6) flags.push({ kind: 'rise', rise: H, limit });

  const slopes = facets.map((f) => f.slope);
  return {
    outline,
    kind: drain.kind,
    drain: drainOut,
    footprint,
    facets,
    lines,
    rise: H,
    wallRise,
    curb,
    minSlope: slopes.length ? Math.min(...slopes) : 0,
    maxSlope: slopes.length ? Math.max(...slopes) : 0,
    heightAt,
    area,
    volume: wedge + area * MIN_BED,
    flags,
    ok: true,
  };
}
