/**
 * 043 — the cuts along a wall's sloped top: which pieces they are, and how an
 * installer marks them. A layout says where its walls slope (`slopes`), so the
 * readers of a layout need nothing else. Panel coordinates, y down.
 */
import type { LayoutResult, PlacedTile, Polygon, Slope, TileConfig, Vec2 } from '../types';
import { cutPieces, type CutPiece, type Slant } from '../cuts';
import { polygonArea } from '../utils/math';

/** Lengths closer than this are the same — the cut list's own tolerance, mm */
const LEN_TOL = 0.5;
/** How near its line an edge cut by a slope is, mm */
const ON = 0.05;
const AREA_TOL = 0.005;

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

/** Whether the tile stands square on the wall: its corners can then be named. */
const upright = (t: PlacedTile): boolean =>
  t.original.vertices.length === 4 && t.original.vertices.every((p, i, v) => { const q = v[(i + 1) % 4]; return Math.abs(p.x - q.x) < 1e-6 || Math.abs(p.y - q.y) < 1e-6; });

/** Parallel to one of the tile's sides: a straight cut on the tile, however the wall slopes. */
const alongTile = (t: PlacedTile, [a, b]: [Vec2, Vec2]): boolean => {
  const e = sub(b, a);
  return t.original.vertices.some((p, i, v) => {
    const s = sub(v[(i + 1) % v.length], p);
    return Math.abs(cross(e, s)) / Math.hypot(s.x, s.y) <= LEN_TOL;
  });
};

/** The piece's edges cut by a slope at an angle to its tile. */
export const slantEdges = (t: PlacedTile, poly: Polygon, slopes: Slope[] | undefined): [Vec2, Vec2][] => slopeEdges(poly, slopes).filter((e) => !alongTile(t, e));

const degrees = (rad: number) => (rad * 180) / Math.PI;
/** From level, 0–90° */
const angleOf = ([a, b]: [Vec2, Vec2]): number => degrees(Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)));

function slantOf(t: PlacedTile, poly: Polygon, edges: [Vec2, Vec2][]): Slant {
  const xs = poly.vertices.map((p) => p.x);
  const ys = poly.vertices.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = { width: x1 - x0, height: y1 - y0 };
  const angle = Math.max(...edges.map(angleOf));
  if (upright(t)) {
    // The box less one or two top corners: every cut a slope alone makes.
    const off = edges.map((e): Slant['off'][number] => {
      const [l, r] = e[0].x < e[1].x ? e : [e[1], e[0]];
      return { corner: l.y > r.y ? 'left' : 'right', across: r.x - l.x, down: Math.abs(l.y - r.y) };
    });
    const box = (x1 - x0) * (y1 - y0);
    const rest = box - off.reduce((s, c) => s + (c.across * c.down) / 2, 0);
    const atCorner = edges.every((e) => e.some((p) => p.x - x0 < ON || x1 - p.x < ON) && e.some((p) => p.y - y0 < ON));
    if (atCorner && new Set(off.map((c) => c.corner)).size === off.length && Math.abs(rest - polygonArea(poly)) <= AREA_TOL * box) return { angle, off, box: size };
  }
  // Notched too, or a turned tile: no two lengths say it. Its outline keeps unlike pieces apart.
  const v = poly.vertices.map((p) => ({ x: p.x - x0, y: p.y - y0 }));
  const first = v.reduce((m, p, i) => (p.y < v[m].y - LEN_TOL || (Math.abs(p.y - v[m].y) <= LEN_TOL && p.x < v[m].x) ? i : m), 0);
  return { angle, off: [], box: size, outline: [...v.slice(first), ...v.slice(0, first)] };
}

/** `cutPieces` for a wall: a piece cut along its sloped top is angled, and says how. */
export function wallCutPieces(result: LayoutResult, tile: TileConfig, slopes?: Slope[]): CutPiece[] {
  const pieces = cutPieces(result, tile);
  if (!slopes) return pieces;
  const tiles = new Map(result.tiles.map((t) => [t.id, t]));
  return pieces.map((p) => {
    const t = tiles.get(p.tileId)!;
    const poly = (t.pieces?.length ? t.pieces : [t.clipped])[p.piece];
    const edges = slantEdges(t, poly, slopes);
    if (!edges.length) return p;
    const { notch: _n, ...rest } = p;
    return { ...rest, kind: 'angled' as const, slant: slantOf(t, poly, edges) };
  });
}

/** For "best fit": the smallest cut that is not on the slope, whose points are there wherever the tile goes. Infinity: none. */
export function smallestOffSlope(result: LayoutResult, slopes: Slope[]): number {
  let min = Infinity;
  for (const t of result.tiles) {
    if (t.isFull) continue;
    for (const poly of t.pieces?.length ? t.pieces : [t.clipped]) if (!slantEdges(t, poly, slopes).length) min = Math.min(min, polygonArea(poly));
  }
  return min;
}
