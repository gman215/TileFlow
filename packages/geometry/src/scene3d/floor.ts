/**
 * 024 R4 — a floor in 3D: a room's (or a whole plan's) own layouts lying in
 * their rooms, the plan's walls standing round them at a reduced height with
 * doorways open, and cut-outs as plain blocks. Pure: the client copies these
 * arrays into GPU buffers. Every tile piece is a piece of the room's existing
 * `LayoutResult` (Constitution I) — the same layout, not a new one.
 */

import type { LayoutResult, Plan, Polygon, Room, TileConfig, Vec2 } from '../types';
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
/** Cut-outs (island, tub, column — a polygon has no kind) as blocks this high, mm */
export const BLOCK_HEIGHT = 900;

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
export function floorTiles(layout: LayoutResult, origin: Vec2, opts: FloorMeshOptions = DEFAULT_FLOOR_OPTIONS): FloorTiles {
  const T = opts.tileThickness;
  const g = T - opts.groutRecess;
  const faces = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const sides = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const tiles: FloorTiles['tiles'] = [];
  const at = (x: number, y: number, h: number): Vec3 => ({ x: x + origin.x, y: h, z: y + origin.y });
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

/** A flat plan polygon at height `y`, facing up (the grout surface, the subfloor). */
export function flatSolid(polys: Polygon[], y: number): Solid {
  const b = new Builder();
  for (const p of polys) b.polygon(p, (x, z) => ({ x, y, z }), UP);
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
 * Where to look at a floor from (AC-4.5): **Doorway** — standing just inside
 * the first doorway at eye height, looking across the room (with no doorway,
 * from just outside the longest wall's middle, over the ghost wall);
 * **Corner** — high, out past the first corner, looking at the middle;
 * **Overhead** — above the middle.
 */
export function floorPresets(outlines: Polygon[], doors: Doorway[] = []): CameraPreset[] {
  const pts = outlines.flatMap((o) => o.vertices);
  if (pts.length < 3) return [];
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const main = outlines.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
  const mid = outlines.length === 1 ? centroid(main) : { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const r = Math.hypot(maxX - minX, maxY - minY) / 2;
  const presets: CameraPreset[] = [];

  // Doorway
  const door = doors[0];
  if (door) {
    const p = { x: door.at.x + door.inward.x * 300, y: door.at.y + door.inward.y * 300 };
    presets.push({ id: 'doorway', label: 'Doorway', position: v3(p.x, EYE_HEIGHT, p.y), target: v3(mid.x, 300, mid.y) });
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
    // Back far enough that the room's width fits, never closer than 1 m.
    const back = Math.max(1000, fit(best / 2) * 0.55);
    presets.push({ id: 'doorway', label: 'Doorway', position: v3(m.x + out.x * back, EYE_HEIGHT + 300, m.y + out.y * back), target: v3(mid.x, 0, mid.y) });
  }

  // Corner: out past the bounding box's corner nearest the first outline vertex.
  {
    const c0 = main.vertices[0];
    const cx = Math.abs(c0.x - minX) < Math.abs(c0.x - maxX) ? minX : maxX;
    const cy = Math.abs(c0.y - minY) < Math.abs(c0.y - maxY) ? minY : maxY;
    const dir = { x: cx - mid.x, y: cy - mid.y };
    const l = Math.hypot(dir.x, dir.y) || 1;
    const d = fit(r) * 0.95;
    // 35° down.
    const h = d * Math.sin((35 * Math.PI) / 180);
    const flat = d * Math.cos((35 * Math.PI) / 180);
    presets.push({ id: 'corner', label: 'Corner', position: v3(mid.x + (dir.x / l) * flat, h, mid.y + (dir.y / l) * flat), target: v3(mid.x, 0, mid.y) });
  }

  // Overhead: nudged toward +y (the plan's bottom edge) so the plan reads as on screen.
  {
    const d = fit(r);
    presets.push({ id: 'overhead', label: 'Overhead', position: v3(mid.x, d, mid.y + d * 0.02), target: v3(mid.x, 0, mid.y) });
  }
  return presets;
}

// ─── Scenes ───────────────────────────────────────────────────────────────────

export interface FloorRoomScene {
  /** The room's id in a plan, or 'room' for a single room — keys its cut list */
  key: string;
  tiles: FloorTiles;
  /** The grout's surface: the tiled outline, at the grout level */
  grout: Solid;
  /** Outline the camera presets fit, plan space */
  outline: Polygon;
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
  opts: { wallHeight?: number; mesh?: FloorMeshOptions } = {}
): FloorScene {
  const plan = planFromRoom(room, { ...settings, tileConfig });
  const outline = room.shape?.boundary ?? { vertices: [{ x: 0, y: 0 }, { x: room.width, y: 0 }, { x: room.width, y: room.height }, { x: 0, y: room.height }] };
  const holes = room.shape?.holes ?? [];
  const g = (opts.mesh ?? DEFAULT_FLOOR_OPTIONS).tileThickness - (opts.mesh ?? DEFAULT_FLOOR_OPTIONS).groutRecess;
  return {
    rooms: [{ key: 'room', tiles: floorTiles(layout, { x: 0, y: 0 }, opts.mesh), grout: flatSolid([outline], g), outline }],
    shell: planShell(plan, opts.wallHeight ?? GHOST_WALL_HEIGHT),
    subfloor: flatSolid([outline], 0),
    blocks: cutoutBlocks(holes),
    presets: floorPresets([outline]),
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
  opts: { wallHeight?: number; mesh?: FloorMeshOptions } = {}
): FloorScene {
  const m = opts.mesh ?? DEFAULT_FLOOR_OPTIONS;
  const g = m.tileThickness - m.groutRecess;
  const rooms: FloorRoomScene[] = [];
  const clear: Polygon[] = [];
  const holes: Polygon[] = [];
  for (const id of roomIds) {
    const d = derived.rooms.get(id);
    const r = plan.rooms.find((x) => x.id === id);
    const layout = layouts[id];
    const origin = origins[id];
    if (!d || !r || d.status !== 'ok' || !d.tileBoundary || !layout || !origin) continue;
    rooms.push({ key: id, tiles: floorTiles(layout, origin, m), grout: flatSolid([d.tileBoundary], g), outline: d.finishBoundary ?? d.tileBoundary });
    clear.push(d.finishBoundary ?? d.tileBoundary);
    holes.push(...r.holes);
  }
  const doors = rooms.flatMap((r) => doorwaysInto(plan, r.outline));
  return {
    rooms,
    shell: planShell(plan, opts.wallHeight ?? GHOST_WALL_HEIGHT),
    subfloor: flatSolid(clear, 0),
    blocks: cutoutBlocks(holes),
    presets: floorPresets(rooms.map((r) => r.outline), doors),
  };
}
