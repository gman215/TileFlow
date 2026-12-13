/**
 * 024 — plain solids for the room round the tile: walls, blocks, fixtures.
 * Plan space (x, y) is world (x, ·, y), as everywhere in 3D (020). These carry
 * no figures; they are there so the tile is seen in a room.
 */

import type { Polygon, Vec2 } from '../types';
import { signedArea } from '../utils/math';
import { Builder, type Solid } from '../walls/mesh';
import type { Vec3 } from '../walls/fold';

const UP: Vec3 = { x: 0, y: 1, z: 0 };
const DOWN: Vec3 = { x: 0, y: -1, z: 0 };

/**
 * A plan polygon stood up from `y0` to `y1`: its top, and its sides wound to
 * face outward (so a renderer can cull back faces); `bottom` adds the
 * underside (a slab seen from below — a counter's overhang).
 */
export function extrude(b: Builder, poly: Polygon, y0: number, y1: number, opts: { top?: boolean; bottom?: boolean } = {}): void {
  const v = poly.vertices;
  if (v.length < 3 || !(y1 > y0)) return;
  if (opts.top !== false) b.polygon(poly, (x, y) => ({ x, y: y1, z: y }), UP);
  if (opts.bottom) b.polygon(poly, (x, y) => ({ x, y: y0, z: y }), DOWN);
  // Plan y is world z: a ring counter-clockwise in (x, y) on screen is
  // clockwise seen from above (+y). Pick the quad order that faces outward.
  const ccw = signedArea(poly) > 0;
  for (let i = 0; i < v.length; i++) {
    const p = v[i];
    const q = v[(i + 1) % v.length];
    if (Math.hypot(q.x - p.x, q.y - p.y) < 1e-6) continue;
    const a: Vec3 = { x: p.x, y: y0, z: p.y };
    const c: Vec3 = { x: q.x, y: y0, z: q.y };
    const d: Vec3 = { x: q.x, y: y1, z: q.y };
    const e: Vec3 = { x: p.x, y: y1, z: p.y };
    if (ccw) b.quad(a, e, d, c);
    else b.quad(a, c, d, e);
  }
}

export function extrudeSolid(polys: Polygon[], y0: number, y1: number): Solid {
  const b = new Builder();
  for (const p of polys) extrude(b, p, y0, y1);
  return b.solid();
}

/**
 * A convex polygon moved in by `d` on every side, or null when it is not
 * convex or too small for it — callers then do without (a tub with no basin).
 */
export function insetConvex(poly: Polygon, d: number): Polygon | null {
  const v = poly.vertices;
  const n = v.length;
  if (n < 3) return null;
  const s = Math.sign(signedArea(poly));
  if (!s) return null;
  // Convex: every turn the same way.
  for (let i = 0; i < n; i++) {
    const a = v[i], b = v[(i + 1) % n], c = v[(i + 2) % n];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross * s < -1e-9) return null;
  }
  // Each edge's line moved inward; corners where neighbouring lines meet.
  const lines = v.map((p, i) => {
    const q = v[(i + 1) % n];
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const dir = { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
    // Inward normal: left of the edge for a positive (y-down CCW-on-screen) ring.
    const inN = { x: -dir.y * s, y: dir.x * s };
    return { p: { x: p.x + inN.x * d, y: p.y + inN.y * d }, dir };
  });
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const L1 = lines[(i + n - 1) % n];
    const L2 = lines[i];
    const cross = L1.dir.x * L2.dir.y - L1.dir.y * L2.dir.x;
    if (Math.abs(cross) < 1e-9) {
      out.push(L2.p);
      continue;
    }
    const t = ((L2.p.x - L1.p.x) * L2.dir.y - (L2.p.y - L1.p.y) * L2.dir.x) / cross;
    out.push({ x: L1.p.x + L1.dir.x * t, y: L1.p.y + L1.dir.y * t });
  }
  const res = { vertices: out };
  // Collapsed or turned inside out: too small to inset.
  if (Math.sign(signedArea(res)) !== s || Math.abs(signedArea(res)) < 1) return null;
  return res;
}
