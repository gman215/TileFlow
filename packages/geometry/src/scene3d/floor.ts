/**
 * 024 R4 — a floor in 3D: a room's (or a whole plan's) own layouts lying in
 * their rooms, the plan's walls standing round them at a reduced height with
 * doorways open, and cut-outs as plain blocks. Pure: the client copies these
 * arrays into GPU buffers. Every tile piece is a piece of the room's existing
 * `LayoutResult` (Constitution I) — the same layout, not a new one.
 */

import type { BaseLayout, CurbLayout, LayoutResult, Plan, Polygon, Room, TileConfig, Vec2 } from '../types';
import type { DerivedFloors } from '../plan/derive';
import type { RoomTileSettings } from '../plan/adapter';
import { planFromRoom } from '../plan/adapter';
import { wallGeometry, nodeMap } from '../plan/walls';
import { BUCKETS, Builder, bucketOf, easeSize, type Bucket, type MeshBucket, type Solid } from '../walls/mesh';
import type { Vec3 } from '../walls/fold';
import type { CameraPreset } from '../walls/camera';
import { CAMERA_FOV, EYE_HEIGHT } from '../walls/camera';
import { textureFrame, textureUV } from '../finish/texture';
import { extrude } from './solid';
import { curbPoint } from '../shower/curb';
import { pointInPolygon, signedArea } from '../utils/math';

export interface FloorMeshOptions {
  /** How far a tile's face stands above the subfloor, mm (drawing only) */
  tileThickness: number;
  /** The grout's surface below the tile face, mm */
  groutRecess: number;
}
export const DEFAULT_FLOOR_OPTIONS: FloorMeshOptions = { tileThickness: 8, groutRecess: 1.5 };

/** Walls drawn this high so the floor is seen and the room still reads, mm */
export const GHOST_WALL_HEIGHT = 1100;
const MIN_GHOST_WALL = 600;

/**
 * How high the walls round a floor stand: 1100 mm, but lower in a small room
 * (0.4 × the short side of the largest room shown, at least 600 mm) — in a
 * 5 ft bathroom a 1100 mm wall hides the floor it is there to frame.
 */
export function ghostWallHeight(outlines: Polygon[]): number {
  let side = 0;
  for (const o of outlines) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const v of o.vertices) {
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
    }
    side = Math.max(side, Math.min(maxX - minX, maxY - minY));
  }
  return Math.round(Math.min(GHOST_WALL_HEIGHT, Math.max(MIN_GHOST_WALL, side * 0.4)));
}
/** Cut-outs (island, tub, column — a polygon has no kind) as blocks this high, mm */
export const BLOCK_HEIGHT = 900;

/** 039 — a bench on the floor's own 3D view, whatever its height: a block this high, mm */
export const BENCH_BLOCK = 450;

const both = (a: Solid, b: Solid): Solid => {
  const n = a.positions.length / 3;
  return { positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...b.indices].map((i, k) => (k < a.indices.length ? i : i + n))) };
};

const UP: Vec3 = { x: 0, y: 1, z: 0 };

export interface FloorTiles {
  faces: Record<Bucket, MeshBucket>;
  sides: Record<Bucket, MeshBucket>;
  /** One per drawn piece, for the tip: the room's cut list keys pieces by tile id and piece */
  tiles: { tileId: number; piece: number }[];
}

/**
 * A room's tiles, face up at the tile thickness, with edges down to the grout
 * surface; room-local layout coordinates placed at `origin` (plan (x, y) is
 * world (x, ·, y)).
 */
export function floorTiles(
  layout: LayoutResult,
  origin: Vec2,
  opts: FloorMeshOptions = DEFAULT_FLOOR_OPTIONS,
  /** 016 — a sloped floor: each vertex raised by the bed's height there (room-local), mm */
  heightAt?: (p: Vec2) => number
): FloorTiles {
  const T = opts.tileThickness;
  const g = T - opts.groutRecess;
  const faces = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const sides = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const tiles: FloorTiles['tiles'] = [];
  const at = (x: number, y: number, h: number): Vec3 => ({ x: x + origin.x, y: h + (heightAt ? heightAt({ x, y }) : 0), z: y + origin.y });
  for (const t of layout.tiles) {
    if (t.isOutside) continue;
    const b = bucketOf(t.isFull, t.variant);
    const tf = textureFrame(t.original ?? t.clipped);
    const uvOf = (x: number, y: number) => textureUV(tf, { x, y });
    const size = easeSize(t.original, tf);
    (t.pieces?.length ? t.pieces : [t.clipped]).forEach((poly, piece) => {
      if (poly.vertices.length < 3) return;
      const tag = tiles.length;
      if (!faces[b].polygon(poly, (x, y) => at(x, y, T), UP, tag, uvOf, size)) return;
      tiles.push({ tileId: t.id, piece });
      const v = poly.vertices;
      for (let i = 0; i < v.length; i++) {
        const p = v[i];
        const q = v[(i + 1) % v.length];
        sides[b].quad(at(p.x, p.y, g), at(q.x, q.y, g), at(q.x, q.y, T), at(p.x, p.y, T), tag);
      }
    });
  }
  const pack = (m: Record<Bucket, Builder>) => Object.fromEntries(BUCKETS.map((k) => [k, m[k].bucket()])) as Record<Bucket, MeshBucket>;
  return { faces: pack(faces), sides: pack(sides), tiles };
}

/**
 * 041 — a tile baseboard standing on the floor along its walls, piece by
 * piece: face, top and ends. `tiles` follow its cut list's ids.
 */
export function baseTiles(base: BaseLayout, origin: Vec2, opts: FloorMeshOptions = DEFAULT_FLOOR_OPTIONS): FloorTiles {
  const y0 = opts.tileThickness;
  const { height } = base.piece;
  const long = Math.max(base.piece.width, 1);
  const deep = base.source === 'own' ? height : Math.min(base.tileConfig.width, base.tileConfig.height);
  const faces = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const sides = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const tiles: FloorTiles['tiles'] = [];
  const box = (x0: number, x1: number, top: number): Polygon => ({ vertices: [{ x: x0, y: 0 }, { x: x1, y: 0 }, { x: x1, y: top }, { x: x0, y: top }] });
  for (const w of base.walls) {
    const u = { x: (w.b.x - w.a.x) / w.length, y: (w.b.y - w.a.y) / w.length };
    const n = { x: -u.y, y: u.x };
    const at = (s: number, d: number, h: number): Vec3 => ({ x: w.a.x + u.x * s + n.x * d + origin.x, y: y0 + h, z: w.a.y + u.y * s + n.y * d + origin.y });
    for (const p of w.runs.flatMap((r) => r.pieces)) {
      const tag = tiles.length;
      const b = bucketOf(p.full);
      const t = base.thickness;
      // Past an outside corner the back stops at the wall's end: a mitre from above.
      const [b0, b1] = [Math.max(0, p.from), Math.min(w.length, p.to)];
      const whole = box(p.from, p.from + long, deep);
      const tf = textureFrame(whole);
      faces[b].polygon(box(p.from, p.to, height), (s, h) => at(s, t, h), { x: n.x, y: 0, z: n.y }, tag, (x, y) => textureUV(tf, { x, y }), easeSize(whole, tf));
      tiles.push({ tileId: tag, piece: 0 });
      sides[b].polygon({ vertices: [{ x: b0, y: 0 }, { x: b1, y: 0 }, { x: p.to, y: t }, { x: p.from, y: t }] }, (s, d) => at(s, d, height), UP, tag);
      for (const [back, front, dir] of [[b0, p.from, -1], [b1, p.to, 1]]) {
        sides[b].polygon(box(0, 1, height), (k, h) => at(back + (front - back) * k, t * k, h), { x: u.x * dir, y: 0, z: u.y * dir }, tag);
      }
    }
  }
  const pack = (m: Record<Bucket, Builder>) => Object.fromEntries(BUCKETS.map((k) => [k, m[k].bucket()])) as Record<Bucket, MeshBucket>;
  return { faces: pack(faces), sides: pack(sides), tiles };
}

/**
 * 039 — a tiled curb where it stands: its tiles as the floor's are, and what
 * shows in their joints. `base` is the floor's height next to it, both sides alike.
 */
export function curbTiles(curb: CurbLayout, origin: Vec2, opts: FloorMeshOptions = DEFAULT_FLOOR_OPTIONS, base = 0): { tiles: FloorTiles; grout: Solid } {
  const { height: h, width: w, at: { along, out } } = curb;
  const faces = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const sides = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const grout = new Builder();
  const tiles: FloorTiles['tiles'] = [];
  const outward: Record<CurbLayout['faces'][number]['id'], Vec3> = {
    outside: { x: out.x, y: 0, z: out.y },
    top: UP,
    inside: { x: -out.x, y: 0, z: -out.y },
  };
  // Its finished size: the tile's face is on it, the grout a little inside.
  const place = (id: keyof typeof outward, x: number, y: number, off: number): Vec3 => {
    const n = outward[id];
    // On an arris the net's point belongs to either face: the same place.
    const p = curbPoint(curb, x, y);
    return { x: p.x + origin.x + n.x * off, y: p.z + base + opts.tileThickness + n.y * off, z: p.y + origin.y + n.z * off };
  };
  const g = -opts.groutRecess;
  for (const t of curb.result.tiles) {
    const b = bucketOf(t.isFull, t.variant);
    const tf = textureFrame(t.original);
    (t.pieces?.length ? t.pieces : [t.clipped]).forEach((poly, piece) => {
      if (poly.vertices.length < 3) return;
      const mid = poly.vertices.reduce((a, v) => a + v.y, 0) / poly.vertices.length;
      const id = mid <= h ? 'outside' : mid <= h + w ? 'top' : 'inside';
      const tag = tiles.length;
      if (!faces[b].polygon(poly, (x, y) => place(id, x, y, 0), outward[id], tag, (x, y) => textureUV(tf, { x, y }), easeSize(t.original, tf))) return;
      tiles.push({ tileId: t.id, piece });
      poly.vertices.forEach((p, i) => {
        const q = poly.vertices[(i + 1) % poly.vertices.length];
        sides[b].quad(place(id, p.x, p.y, g), place(id, q.x, q.y, g), place(id, q.x, q.y, 0), place(id, p.x, p.y, 0), tag);
      });
    });
  }
  for (const f of curb.faces) grout.polygon({ vertices: [{ x: 0, y: f.y }, { x: curb.length, y: f.y }, { x: curb.length, y: f.y + f.height }, { x: 0, y: f.y + f.height }] }, (x, y) => place(f.id, x, y, g), outward[f.id]);
  // Its two ends, plain.
  for (const x of [0, curb.length]) {
    const end = { x: along.x * (x ? 1 : -1), y: 0, z: along.y * (x ? 1 : -1) };
    grout.polygon({ vertices: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] }, (o, z) => ({ x: curb.at.a.x + along.x * x + out.x * o + origin.x, y: base + opts.tileThickness + g + z, z: curb.at.a.y + along.y * x + out.y * o + origin.y }), end);
  }
  const pack = (m: Record<Bucket, Builder>) => Object.fromEntries(BUCKETS.map((k) => [k, m[k].bucket()])) as Record<Bucket, MeshBucket>;
  return { tiles: { faces: pack(faces), sides: pack(sides), tiles }, grout: grout.solid() };
}

/** The floor's height next to a curb: its lowest, as the drain rules take it (016). */
const curbBase = (curb: CurbLayout, slope?: FloorSlope): number => {
  if (!slope) return 0;
  const { a, along } = curb.at;
  return Math.min(slope.heightAt(a), slope.heightAt({ x: a.x + along.x * curb.length, y: a.y + along.y * curb.length }));
};

/** The plan with the wall over a tiled curb open: it is the shower's entry, and the curb would stand inside the wall. Drawing only. */
function openAt(plan: Plan, wallId: string | undefined, curb: CurbLayout, origin: Vec2): Plan {
  const wall = plan.walls.find((w) => w.id === wallId);
  const nodes = nodeMap(plan);
  const A = wall && nodes.get(wall.a)?.position;
  const B = wall && nodes.get(wall.b)?.position;
  if (!wall || !A || !B || plan.openings.some((o) => o.wallId === wall.id && o.kind !== 'window')) return plan;
  const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
  const mid = { x: curb.at.a.x + (curb.at.along.x * curb.length) / 2 + origin.x, y: curb.at.a.y + (curb.at.along.y * curb.length) / 2 + origin.y };
  const center = ((mid.x - A.x) * (B.x - A.x) + (mid.y - A.y) * (B.y - A.y)) / len;
  return { ...plan, openings: [...plan.openings, { id: 'curb', wallId: wall.id, kind: 'cased-opening', center, roughWidth: curb.length, roughHeight: 1e6 }] };
}

/** A flat plan polygon at height `y`, facing up (the grout surface, the subfloor). */
export function flatSolid(polys: Polygon[], y: number): Solid {
  const b = new Builder();
  for (const p of polys) b.polygon(p, (x, z) => ({ x, y, z }), UP);
  return b.solid();
}

/** 016 — planar pieces of a sloped surface, each vertex at `y` + its height; room-local, placed at `origin`. */
export function slopedSolid(polys: Polygon[], y: number, heightAt: (p: Vec2) => number, origin: Vec2 = { x: 0, y: 0 }): Solid {
  const b = new Builder();
  for (const p of polys) b.polygon(p, (x, z) => ({ x: x + origin.x, y: y + heightAt({ x, y: z }), z: z + origin.y }), UP);
  return b.solid();
}

/** Cut-outs as plain blocks (no kind is stored, so all alike). */
export function cutoutBlocks(holes: Polygon[], height = BLOCK_HEIGHT): Solid {
  const b = new Builder();
  for (const h of holes) extrude(b, h, 0, height);
  return b.solid();
}

// ─── Walls ────────────────────────────────────────────────────────────────────

/** The part of a convex polygon whose projection on `u` from `a` lies in [lo, hi]. */
function clipAlong(poly: Polygon, a: Vec2, u: Vec2, lo: number, hi: number): Polygon | null {
  const cut = (vs: Vec2[], keep: (t: number) => boolean, at: number): Vec2[] => {
    const out: Vec2[] = [];
    const tOf = (p: Vec2) => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
    for (let i = 0; i < vs.length; i++) {
      const p = vs[i];
      const q = vs[(i + 1) % vs.length];
      const tp = tOf(p), tq = tOf(q);
      if (keep(tp)) out.push(p);
      if (keep(tp) !== keep(tq) && tp !== tq) {
        const s = (at - tp) / (tq - tp);
        out.push({ x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s });
      }
    }
    return out;
  };
  let vs = poly.vertices;
  if (Number.isFinite(lo)) vs = cut(vs, (t) => t >= lo, lo);
  if (Number.isFinite(hi)) vs = cut(vs, (t) => t <= hi, hi);
  return vs.length >= 3 && Math.abs(signedArea({ vertices: vs })) > 1 ? { vertices: vs } : null;
}

/**
 * Every plan wall standing, from its finish-level footprint (009's mitred
 * solids, the plan's real thicknesses), `height` tall. Along each wall an
 * opening is a gap: a door or cased opening up to its head (so a gap through
 * a ghost wall), a window from its sill to its head.
 */
export function planShell(plan: Plan, height = GHOST_WALL_HEIGHT): Solid {
  const geo = wallGeometry(plan, 'finish');
  const nodes = nodeMap(plan);
  const b = new Builder();
  for (const s of geo.solids) {
    const wall = plan.walls.find((w) => w.id === s.wallId);
    const A = wall && nodes.get(wall.a)?.position;
    const B = wall && nodes.get(wall.b)?.position;
    if (!wall || !A || !B) continue;
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    if (len < 1e-6) continue;
    const u = { x: (B.x - A.x) / len, y: (B.y - A.y) / len };
    const openings = plan.openings
      .filter((o) => o.wallId === wall.id)
      .map((o) => ({ lo: o.center - o.roughWidth / 2, hi: o.center + o.roughWidth / 2, o }))
      .sort((p, q) => p.lo - q.lo);
    let from = -Infinity;
    for (const { lo, hi, o } of openings) {
      const solid = clipAlong(s.polygon, A, u, from, lo);
      if (solid) extrude(b, solid, 0, height);
      const gap = clipAlong(s.polygon, A, u, lo, hi);
      if (gap) {
        // What stands in the opening: under a window's sill, over any head.
        if (o.kind === 'window' && (o.sillHeight ?? 0) > 0) extrude(b, gap, 0, Math.min(o.sillHeight ?? 0, height));
        if (o.roughHeight < height) extrude(b, gap, o.roughHeight, height, { bottom: true });
      }
      from = Math.max(from, hi);
    }
    const rest = clipAlong(s.polygon, A, u, from, Infinity);
    if (rest) extrude(b, rest, 0, height);
  }
  for (const c of geo.caps) extrude(b, c, 0, height);
  return b.solid();
}

// ─── Camera ───────────────────────────────────────────────────────────────────

export type FloorPresetId = 'doorway' | 'corner' | 'overhead';

export interface Doorway {
  /** The opening's middle, on the wall's location line */
  at: Vec2;
  /** Unit vector into the room */
  inward: Vec2;
}

/** Plan doorways (doors and cased openings) that open into `outline`. */
export function doorwaysInto(plan: Plan, outline: Polygon): Doorway[] {
  const nodes = nodeMap(plan);
  const out: Doorway[] = [];
  for (const o of plan.openings) {
    if (o.kind === 'window') continue;
    const w = plan.walls.find((x) => x.id === o.wallId);
    const A = w && nodes.get(w.a)?.position;
    const B = w && nodes.get(w.b)?.position;
    if (!A || !B) continue;
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const u = { x: (B.x - A.x) / len, y: (B.y - A.y) / len };
    const at = { x: A.x + u.x * o.center, y: A.y + u.y * o.center };
    for (const n of [{ x: -u.y, y: u.x }, { x: u.y, y: -u.x }]) {
      if (pointInPolygon({ x: at.x + n.x * 400, y: at.y + n.y * 400 }, outline)) {
        out.push({ at, inward: n });
        break;
      }
    }
  }
  return out;
}

function centroid(p: Polygon): Vec2 {
  const a = signedArea(p);
  if (Math.abs(a) < 1e-9) {
    const n = p.vertices.length || 1;
    return { x: p.vertices.reduce((s, v) => s + v.x, 0) / n, y: p.vertices.reduce((s, v) => s + v.y, 0) / n };
  }
  let cx = 0, cy = 0;
  const v = p.vertices;
  for (let i = 0; i < v.length; i++) {
    const q = v[(i + 1) % v.length];
    const f = v[i].x * q.y - q.x * v[i].y;
    cx += (v[i].x + q.x) * f;
    cy += (v[i].y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** Distance at which a sphere of radius r fills the view's height, with a margin. */
const fit = (r: number, fov = CAMERA_FOV) => (r / Math.sin(((fov / 2) * Math.PI) / 180)) * 1.02;

/**
 * Where to look at a floor from (AC-4.5), in this order: **Corner** — high,
 * out past the first corner, looking at the middle (the default); **Doorway** — standing just inside
 * the first doorway at eye height, looking across the room (with no doorway,
 * from just inside the longest wall's middle, labelled Front);
 * **Overhead** — above the middle.
 */
export function floorPresets(outlines: Polygon[], doors: Doorway[] = [], wallHeight = GHOST_WALL_HEIGHT): CameraPreset[] {
  const pts = outlines.flatMap((o) => o.vertices);
  if (pts.length < 3) return [];
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const main = outlines.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
  const mid = outlines.length === 1 ? centroid(main) : { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const r = Math.hypot(maxX - minX, maxY - minY) / 2;
  const presets: CameraPreset[] = [];

  /**
   * Standing at `p` facing `dir` (into the room): look at a point two thirds
   * of the way to the far side, a little above the floor — across the room,
   * not down at one's feet.
   */
  const across = (p: Vec2, dir: Vec2): Vec3 => {
    let far = 0;
    for (const q of main.vertices) far = Math.max(far, (q.x - p.x) * dir.x + (q.y - p.y) * dir.y);
    const k = Math.max(600, far * 0.66);
    return v3(p.x + dir.x * k, 300, p.y + dir.y * k);
  };

  // Doorway
  const door = doors[0];
  if (door) {
    const p = { x: door.at.x + door.inward.x * 300, y: door.at.y + door.inward.y * 300 };
    presets.push({ id: 'doorway', label: 'Doorway', position: v3(p.x, EYE_HEIGHT, p.y), target: across(p, door.inward) });
  } else {
    // The longest edge of the main outline; outward is away from the middle.
    const v = main.vertices;
    let best = 0, bi = 0;
    for (let i = 0; i < v.length; i++) {
      const q = v[(i + 1) % v.length];
      const l = Math.hypot(q.x - v[i].x, q.y - v[i].y);
      if (l > best) (best = l), (bi = i);
    }
    const a = v[bi], q = v[(bi + 1) % v.length];
    const m = { x: (a.x + q.x) / 2, y: (a.y + q.y) / 2 };
    let out = { x: -(q.y - a.y) / best, y: (q.x - a.x) / best };
    if ((m.x + out.x - mid.x) ** 2 + (m.y + out.y - mid.y) ** 2 < (m.x - mid.x) ** 2 + (m.y - mid.y) ** 2) out = { x: -out.x, y: -out.y };
    // Standing just inside that wall, as if come in through it.
    const p = { x: m.x - out.x * 300, y: m.y - out.y * 300 };
presets.push({ id: 'doorway', label: 'Front', position: v3(p.x, EYE_HEIGHT, p.y), target: across(p, { x: -out.x, y: -out.y }) });
  }

  // Corner: out past the bounding box's corner nearest the first outline vertex.
  {
    const c0 = main.vertices[0];
    const cx = Math.abs(c0.x - minX) < Math.abs(c0.x - maxX) ? minX : maxX;
    const cy = Math.abs(c0.y - minY) < Math.abs(c0.y - maxY) ? minY : maxY;
    const dir = { x: cx - mid.x, y: cy - mid.y };
    const l = Math.hypot(dir.x, dir.y) || 1;
    const d = fit(r) * 1.05 + wallHeight * 0.5;
    // 55° down: over the ghost walls into even a small room.
    const h = d * Math.sin((55 * Math.PI) / 180);
    const flat = d * Math.cos((55 * Math.PI) / 180);
    presets.push({ id: 'corner', label: 'Corner', position: v3(mid.x + (dir.x / l) * flat, h, mid.y + (dir.y / l) * flat), target: v3(mid.x, 0, mid.y) });
  }

  // The corner view first: the whole room standing, the most telling single
  // picture of a floor; then standing in it, then from above.
  presets.unshift(...presets.splice(presets.findIndex((p) => p.id === 'corner'), 1));

  // Overhead: nudged toward +y (the plan's bottom edge) so the plan reads as on screen;
  // the walls stand up toward the eye, so it stands back by their height too.
  {
    const d = fit(r * 1.15) + wallHeight;
    presets.push({ id: 'overhead', label: 'Overhead', position: v3(mid.x, d, mid.y + d * 0.02), target: v3(mid.x, 0, mid.y) });
  }
  return presets;
}

// ─── Scenes ───────────────────────────────────────────────────────────────────

export interface FloorRoomScene {
  /** The room's id in a plan, or 'room' for a single room — keys its cut list. A border, rug or frame adds `:border` etc. */
  key: string;
  tiles: FloorTiles;
  /** The grout's surface: the tiled outline, at the grout level */
  grout: Solid;
  /** Outline the camera presets fit, plan space */
  outline: Polygon;
}

/** 016 — a shower floor in 3D: the bed's height above the drain and its planes, room-local. */
export interface FloorSlope {
  heightAt: (p: Vec2) => number;
  planes: Polygon[];
}

export interface FloorScene {
  rooms: FloorRoomScene[];
  /** The walls round the floor(s), ghost height, doorways open */
  shell: Solid;
  /** The subfloor under the expansion gap and round the tile: the clear room(s) at 0 */
  subfloor: Solid;
  /** Cut-outs as blocks */
  blocks: Solid;
  presets: CameraPreset[];
}

/** A single room (no plan): its outline wrapped in walls (008's adapter), its cut-outs as blocks. */
export function singleRoomScene(
  room: Room,
  layout: LayoutResult,
  tileConfig: TileConfig,
  settings: Omit<RoomTileSettings, 'tileConfig'>,
  opts: {
    wallHeight?: number;
    mesh?: FloorMeshOptions;
    /** 016 — a shower floor: the bed's height above the drain, and its planes (the grout follows them) */
    slope?: FloorSlope;
  } = {}
): FloorScene {
  const walls = planFromRoom(room, { ...settings, tileConfig });
  const plan = layout.curb ? openAt(walls, walls.walls[room.shower?.curb?.wall ?? -1]?.id, layout.curb, { x: 0, y: 0 }) : walls;
  const outline = room.shape?.boundary ?? { vertices: [{ x: 0, y: 0 }, { x: room.width, y: 0 }, { x: room.width, y: room.height }, { x: 0, y: room.height }] };
  const holes = room.shape?.holes ?? [];
  const g = (opts.mesh ?? DEFAULT_FLOOR_OPTIONS).tileThickness - (opts.mesh ?? DEFAULT_FLOOR_OPTIONS).groutRecess;
  const wallHeight = opts.wallHeight ?? ghostWallHeight([outline]);
  return {
    rooms: [
      {
        key: 'room',
        tiles: floorTiles(layout, { x: 0, y: 0 }, opts.mesh, opts.slope?.heightAt),
        grout: opts.slope ? slopedSolid(opts.slope.planes, g, opts.slope.heightAt) : flatSolid([outline], g),
        outline,
      },
      // 017 — the border, rug and frame, each its own product (the grout plane is the room's, above)
      ...(layout.regions ?? []).map((r) => ({ key: `room:${r.id}`, tiles: floorTiles(r.result, { x: 0, y: 0 }, opts.mesh, opts.slope?.heightAt), grout: flatSolid([], g), outline })),
      // 041 — the tile baseboard on the walls
      ...(layout.base ? [{ key: 'room:base', tiles: baseTiles(layout.base, { x: 0, y: 0 }, opts.mesh), grout: flatSolid([], g), outline }] : []),
      ...(layout.curb ? [{ key: 'room:curb', ...curbTiles(layout.curb, { x: 0, y: 0 }, opts.mesh, curbBase(layout.curb, opts.slope)), outline }] : []),
    ],
    shell: planShell(plan, wallHeight),
    subfloor: flatSolid([outline], 0),
    blocks: cutoutBlocks(holes),
    presets: floorPresets([outline], [], wallHeight),
  };
}

/**
 * Plan rooms with their layouts — one (a room) or all (the dollhouse). Only
 * a room's hand-drawn cut-outs become blocks; `derived.holes` also lists
 * free-standing walls, and those are drawn as walls by `planShell`.
 */
export function planFloorScene(
  plan: Plan,
  derived: DerivedFloors,
  layouts: Record<string, LayoutResult>,
  origins: Record<string, Vec2>,
  roomIds: string[],
  opts: { wallHeight?: number; mesh?: FloorMeshOptions; /** 031 — per room id */ slopes?: Record<string, FloorSlope> } = {}
): FloorScene {
  const m = opts.mesh ?? DEFAULT_FLOOR_OPTIONS;
  const g = m.tileThickness - m.groutRecess;
  const rooms: FloorRoomScene[] = [];
  const clear: Polygon[] = [];
  const holes: Polygon[] = [];
  // 039 — benches of linked walls, as low blocks: their tile is in the walls' own view.
  const benches: Polygon[] = [];
  let shell = plan;
  for (const id of roomIds) {
    const d = derived.rooms.get(id);
    const r = plan.rooms.find((x) => x.id === id);
    const layout = layouts[id];
    const origin = origins[id];
    if (!d || !r || d.status !== 'ok' || !d.tileBoundary || !layout || !origin) continue;
    const slope = opts.slopes?.[id];
    const outline = d.finishBoundary ?? d.tileBoundary;
    rooms.push({
      key: id,
      tiles: floorTiles(layout, origin, m, slope?.heightAt),
      grout: slope ? slopedSolid(slope.planes, g, slope.heightAt, origin) : flatSolid([d.tileBoundary], g),
      outline,
    });
    // 017 — the border, rug and frame, each its own product
    for (const x of layout.regions ?? []) {
      rooms.push({ key: `${id}:${x.id}`, tiles: floorTiles(x.result, origin, m, slope?.heightAt), grout: flatSolid([], g), outline });
    }
    if (layout.base) rooms.push({ key: `${id}:base`, tiles: baseTiles(layout.base, origin, m), grout: flatSolid([], g), outline });
    if (layout.curb) {
      rooms.push({ key: `${id}:curb`, ...curbTiles(layout.curb, origin, m, curbBase(layout.curb, slope)), outline });
      shell = openAt(shell, r.shower?.curb?.wall?.id, layout.curb, origin);
    }
    clear.push(d.finishBoundary ?? d.tileBoundary);
    holes.push(...r.holes);
    benches.push(...(d.benches ?? []));
  }
  // `clear` is one outline per room; `rooms` repeats it for each region.
  const doors = clear.flatMap((o) => doorwaysInto(plan, o));
  const wallHeight = opts.wallHeight ?? ghostWallHeight(clear);
  return {
    rooms,
    shell: planShell(shell, wallHeight),
    subfloor: flatSolid(clear, 0),
    blocks: benches.length ? both(cutoutBlocks(holes), cutoutBlocks(benches, BENCH_BLOCK)) : cutoutBlocks(holes),
    presets: floorPresets(clear, doors, wallHeight),
  };
}
