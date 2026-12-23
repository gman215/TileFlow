/**
 * 017 — the shapes of a border band and a rug: the outline offset inward, a
 * band cut into one piece per wall, and what the field must stay clear of.
 * Pure geometry; no clipping import, so `clipping/` can use it.
 */
import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Ring } from 'polygon-clipping';
import type { BandSpec, Polygon, Room, RoomShape, Vec2 } from '../types';
import { rectShape, signedArea } from '../utils/math';

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;
const add = (a: Vec2, b: Vec2, k = 1): Vec2 => ({ x: a.x + b.x * k, y: a.y + b.y * k });

export function ring(poly: Polygon): Ring {
  const r: Ring = poly.vertices.map((v) => [v.x, v.y] as [number, number]);
  if (r.length) r.push([r[0][0], r[0][1]]);
  return r;
}

export function unring(r: Ring): Polygon {
  const vertices = r.map(([x, y]) => ({ x, y }));
  if (vertices.length > 1) {
    const a = vertices[0];
    const b = vertices[vertices.length - 1];
    if (a.x === b.x && a.y === b.y) vertices.pop();
  }
  return { vertices };
}

/** A MultiPolygon as outlines with their holes. */
export function shapesOf(geom: MultiPolygon): RoomShape[] {
  return geom.filter((p) => p.length > 0).map((p) => ({ boundary: unring(p[0]), holes: p.slice(1).map(unring) }));
}

export function rectPolygon(x: number, y: number, w: number, h: number): Polygon {
  return { vertices: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] };
}

/** Each edge's unit direction and inward normal (whatever way round the outline was drawn). */
export function edgeFrames(poly: Polygon): { u: Vec2; n: Vec2; len: number }[] {
  const v = poly.vertices;
  const s = signedArea(poly) >= 0 ? 1 : -1;
  return v.map((a, i) => {
    const d = sub(v[(i + 1) % v.length], a);
    const len = Math.hypot(d.x, d.y);
    const u = len > 0 ? { x: d.x / len, y: d.y / len } : { x: 1, y: 0 };
    return { u, n: { x: -u.y * s, y: u.x * s }, len };
  });
}

/**
 * The outline moved `d` inward, mitred at the corners. Null when it no longer
 * is the same outline — an edge collapsed or turned round, or it crosses
 * itself (the room is too small for the band).
 */
export function insetPolygon(poly: Polygon, d: number): Polygon | null {
  const v = poly.vertices;
  const n = v.length;
  if (n < 3) return null;
  if (d === 0) return { vertices: v.map((p) => ({ ...p })) };
  const f = edgeFrames(poly);
  const out: Vec2[] = [];
  for (let k = 0; k < n; k++) {
    const i = (k - 1 + n) % n;
    const p1 = add(v[i], f[i].n, d);
    const p2 = add(v[k], f[k].n, d);
    const cross = f[i].u.x * f[k].u.y - f[i].u.y * f[k].u.x;
    if (Math.abs(cross) < 1e-9) {
      out.push(p2);
      continue;
    }
    // p1 + t·u_i = p2 + s·u_k
    const w = sub(p2, p1);
    const t = (w.x * f[k].u.y - w.y * f[k].u.x) / cross;
    out.push(add(p1, f[i].u, t));
  }
  const res = { vertices: out };
  // Every edge keeps its direction, and the outline does not cross itself.
  const g = edgeFrames(res);
  for (let i = 0; i < n; i++) {
    if (f[i].len > 0 && (g[i].len < 1e-6 || dot(g[i].u, f[i].u) < 0.999)) return null;
  }
  if (Math.sign(signedArea(res)) !== Math.sign(signedArea(poly))) return null;
  if (crosses(res)) return null;
  return res;
}

function crosses(poly: Polygon): boolean {
  const v = poly.vertices;
  const n = v.length;
  const orient = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = v[i], b = v[(i + 1) % n], c = v[j], d = v[(j + 1) % n];
      const d1 = orient(c, d, a), d2 = orient(c, d, b), d3 = orient(a, b, c), d4 = orient(a, b, d);
      if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return true;
    }
  }
  return false;
}

/** A band's width across: rows of the tile's short side with grout between them. */
export function bandWidth(b: BandSpec, grout: number): number {
  const W = Math.min(b.width, b.height);
  const rows = Math.max(1, Math.min(4, Math.round(b.rows)));
  return rows * W + (rows - 1) * grout;
}

/** One wall's share of a band: the piece's polygon, and the wall's frame to lay along. */
export interface BandPiece {
  polygon: Polygon;
  /** A point on the band's outer line, the direction along it and inward across it */
  origin: Vec2;
  u: Vec2;
  n: Vec2;
  /** Along-range of the piece, from `origin` */
  from: number;
  to: number;
}

/**
 * Cut a band `width` wide inside `outer` into one piece per wall. Mitred: the
 * quad between the outer line and the inner one. Butt: at a right-angle
 * corner the longer wall's piece runs through and the other stops against it;
 * other corners stay mitred. Null when the inner line does not fit.
 */
export function bandPieces(outer: Polygon, width: number, corners: 'mitre' | 'butt'): BandPiece[] | null {
  const inner = insetPolygon(outer, width);
  if (!inner) return null;
  const P = outer.vertices;
  const Q = inner.vertices;
  const n = P.length;
  const f = edgeFrames(outer);
  const pieces: BandPiece[] = [];
  for (let i = 0; i < n; i++) {
    const { u, n: nn, len } = f[i];
    if (len <= 0) continue;
    const j = (i + 1) % n;
    const at = (X: Vec2) => dot(sub(X, P[i]), u);
    const end = (k: number, prev: number, next: number, isStart: boolean) => {
      // Corner k between edge `prev` and edge `next`.
      const right = Math.abs(dot(f[prev].u, f[next].u)) < 1e-6;
      if (corners === 'mitre' || !right) return null;
      const through = f[i].len > f[isStart ? prev : next].len + 1e-6 || (Math.abs(f[i].len - f[isStart ? prev : next].len) <= 1e-6 && Math.abs(u.x) >= Math.abs(u.y));
      const a = at(P[k]);
      const b = at(Q[k]);
      return isStart ? (through ? Math.min(a, b) : Math.max(a, b)) : through ? Math.max(a, b) : Math.min(a, b);
    };
    const s = end(i, (i - 1 + n) % n, i, true);
    const e = end(j, i, j, false);
    const oS = s === null ? P[i] : add(P[i], u, s);
    const iS = s === null ? Q[i] : add(oS, nn, width);
    const oE = e === null ? P[j] : add(P[i], u, e);
    const iE = e === null ? Q[j] : add(oE, nn, width);
    const poly = { vertices: [oS, oE, iE, iS] };
    const ats = poly.vertices.map(at);
    pieces.push({ polygon: poly, origin: P[i], u, n: nn, from: Math.min(...ats), to: Math.max(...ats) });
  }
  return pieces;
}

export interface MixGeometry {
  /** What the field keeps clear of: border ring and rug (+ frame), each grown by a grout joint */
  exclusion: MultiPolygon;
  border?: { outer: Polygon; inner: Polygon; width: number };
  inlay?: { rect: Polygon; frameOuter?: Polygon; frameWidth?: number };
  /** Plain words when a part does not fit (it is then left out) */
  issues: string[];
}

const roomShape = (room: Room): RoomShape => room.shape ?? rectShape(room.width, room.height);

export function roomGeom(room: Room): MultiPolygon {
  const s = roomShape(room);
  return [[ring(s.boundary), ...s.holes.map(ring)]];
}

/** The border and rug's shapes for this room, with the field's exclusion. */
export function mixGeometry(room: Room, grout: number): MixGeometry | null {
  const mix = room.mix;
  if (!mix || (!mix.border && !mix.inlay)) return null;
  const g = Math.max(0, grout);
  const issues: string[] = [];
  const parts: MultiPolygon[] = [];
  const out: MixGeometry = { exclusion: [], issues };
  // At a doorway the border keeps to the wall line; the field tiles the strip beyond it.
  const boundary = room.wallLine ?? roomShape(room).boundary;

  const b = mix.border;
  if (b && b.width > 0 && b.height > 0) {
    const width = bandWidth(b, g);
    const inset = Math.max(0, b.inset);
    const outer = insetPolygon(boundary, inset);
    const inner = outer ? insetPolygon(boundary, inset + width) : null;
    const clearIn = inner ? insetPolygon(boundary, inset + width + g) : null;
    const clearOut = inset > g || room.wallLine ? insetPolygon(boundary, inset - g) : boundary;
    if (!outer || !inner || !clearIn || !clearOut) {
      issues.push('The border does not fit this room at that distance from the walls.');
    } else {
      out.border = { outer, inner, width };
      parts.push(polygonClipping.difference([[ring(clearOut)]], [[ring(clearIn)]]));
    }
  }

  const r = mix.inlay;
  if (r && r.width > 0 && r.height > 0) {
    const rect = rectPolygon(r.x, r.y, r.width, r.height);
    const fw = r.frame && r.frame.width > 0 && r.frame.height > 0 ? bandWidth(r.frame, g) + g : 0;
    const frameOuter = fw > 0 ? rectPolygon(r.x - fw, r.y - fw, r.width + 2 * fw, r.height + 2 * fw) : undefined;
    const clear = rectPolygon(r.x - fw - g, r.y - fw - g, r.width + 2 * (fw + g), r.height + 2 * (fw + g));
    out.inlay = { rect, ...(frameOuter ? { frameOuter, frameWidth: fw - g } : {}) };
    parts.push([[ring(clear)]]);
  }

  out.exclusion = parts.length ? (parts.length === 1 ? parts[0] : polygonClipping.union(parts[0], ...parts.slice(1))) : [];
  return out;
}

/** The field: the room less the exclusion. */
export function fieldGeom(room: Room, mg: MixGeometry): MultiPolygon {
  const r = roomGeom(room);
  return mg.exclusion.length ? polygonClipping.difference(r, mg.exclusion) : r;
}

export { polygonClipping };
