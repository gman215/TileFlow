/**
 * Triangles for flat polygons (020 T2): a tile piece, a feature, a strip of
 * wall. Ear clipping — the pieces are a handful of vertices, sometimes concave
 * (a notched tile), never holed (holes are handled by `bandsOf` below), so a
 * small routine beats a dependency in the pure package.
 */

import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Ring } from 'polygon-clipping';
import type { Polygon, Vec2 } from '../types';

const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function signedArea(v: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

const same = (p: Vec2, q: Vec2) => Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9;

/**
 * Inside or ON triangle abc (counter-clockwise), other than at its corners.
 * Touching counts: a notched piece's inner corner lying exactly on the
 * candidate diagonal means that diagonal leaves the piece — a strict test let
 * it through and an L came out as a full square.
 */
function inTriangle(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  if (same(p, a) || same(p, b) || same(p, c)) return false;
  const e = -1e-9;
  return cross(a, b, p) >= e && cross(b, c, p) >= e && cross(c, a, p) >= e;
}

/**
 * Indices (into `poly.vertices`) of triangles covering a simple polygon,
 * three per triangle, all wound the same way as the polygon. Repeated and
 * collinear points are skipped; a degenerate polygon gives no triangles.
 */
export function triangulate(poly: Polygon): number[] {
  const v = poly.vertices;
  if (v.length < 3) return [];
  const ccw = signedArea(v) > 0;
  // Work counter-clockwise; flip the output back to the input's winding.
  let idx = v.map((_, i) => i);
  if (!ccw) idx.reverse();
  // Drop repeated points.
  idx = idx.filter((i, k) => {
    const j = idx[(k + 1) % idx.length];
    return Math.hypot(v[i].x - v[j].x, v[i].y - v[j].y) > 1e-9;
  });

  const out: number[] = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < 10_000) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length];
      const ib = idx[k];
      const ic = idx[(k + 1) % idx.length];
      const a = v[ia], b = v[ib], c = v[ic];
      const turn = cross(a, b, c);
      if (Math.abs(turn) < 1e-9) {
        // Collinear: b adds nothing.
        idx.splice(k, 1);
        clipped = true;
        break;
      }
      if (turn < 0) continue; // reflex
      if (idx.some((ip) => ip !== ia && ip !== ib && ip !== ic && inTriangle(v[ip], a, b, c))) continue;
      out.push(ia, ib, ic);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    // A self-touching or numerically awkward ring: fan the rest rather than loop.
    if (!clipped) {
      for (let k = 1; k + 1 < idx.length; k++) out.push(idx[0], idx[k], idx[k + 1]);
      idx = [];
    }
  }
  if (idx.length === 3 && Math.abs(cross(v[idx[0]], v[idx[1]], v[idx[2]])) > 1e-9) out.push(idx[0], idx[1], idx[2]);
  if (!ccw) for (let t = 0; t < out.length; t += 3) [out[t + 1], out[t + 2]] = [out[t + 2], out[t + 1]];
  return out;
}

const ring = (p: Polygon): Ring => p.vertices.map((q) => [q.x, q.y] as [number, number]);
const fromRing = (r: Ring): Polygon => ({ vertices: r.slice(0, -1).map(([x, y]) => ({ x, y })) });

/**
 * A region with holes as simple polygons: cut into horizontal bands at every
 * vertex height. No hole can sit inside a band without a vertex in it, so each
 * band's pieces have no holes and can be ear-clipped.
 */
export function bandsOf(outer: Polygon, holes: Polygon[]): Polygon[] {
  const region: MultiPolygon = holes.length
    ? polygonClipping.difference([ring(outer)], ...holes.map((h) => [ring(h)]))
    : [[ring(outer)]];
  const ys = [...new Set(region.flatMap((poly) => poly.flatMap((r) => r.map(([, y]) => Math.round(y * 1e6) / 1e6))))].sort((a, b) => a - b);
  let minX = Infinity;
  let maxX = -Infinity;
  for (const p of outer.vertices) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
  }
  const out: Polygon[] = [];
  for (let i = 0; i + 1 < ys.length; i++) {
    const y0 = ys[i];
    const y1 = ys[i + 1];
    if (y1 - y0 < 1e-6) continue;
    const band: Ring = [[minX - 1, y0], [maxX + 1, y0], [maxX + 1, y1], [minX - 1, y1], [minX - 1, y0]];
    for (const poly of polygonClipping.intersection(region, [band])) {
      out.push(fromRing(poly[0]));
    }
  }
  return out;
}
