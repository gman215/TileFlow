/**
 * 043 — which edges of a piece a wall's sloped top cut. Apart from `slant.ts`
 * so the layout itself can ask. Panel coordinates, y down.
 */
import type { Polygon, Slope, Vec2 } from '../types';

/** Shorter than this is a rub, mm */
const LEN_TOL = 0.5;
/** How near its line an edge cut by a slope is, mm */
const ON = 0.05;
/** A point smaller than this is filled with the joint, not cut from a tile: about 3/8 × 3/4 in, mm² */
const FILLED = 100;

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a: Vec2, b: Vec2) => a.x * b.y - a.y * b.x;

/** The piece's edges that lie along a slope, longer than a rub. */
export function slopeEdges(poly: Polygon, slopes: Slope[] | undefined): [Vec2, Vec2][] {
  if (!slopes) return [];
  const v = poly.vertices;
  return v.flatMap((a, i): [Vec2, Vec2][] => {
    const b = v[(i + 1) % v.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) <= LEN_TOL) return [];
    return slopes.some(([p, q]) => {
      const u = sub(q, p);
      const l = Math.hypot(u.x, u.y);
      return [a, b].every((c) => Math.abs(cross(u, sub(c, p))) / l <= ON && c.x >= p.x - ON && c.x <= q.x + ON);
    })
      ? [[a, b]]
      : [];
  });
}

/**
 * The layout leaves out scraps under 1 % of a tile. Along a slope that is a
 * hole you can see (3 × 2 in of a 24 × 12), so there only what a joint fills is.
 */
export const isSlopePiece = (pieces: Polygon[], area: number, slopes: Slope[] | undefined): boolean =>
  slopes !== undefined && area >= FILLED && pieces.some((p) => slopeEdges(p, slopes).length > 0);
