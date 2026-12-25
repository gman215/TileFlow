/**
 * 016 R4 — movement joints (TCNA EJ171) on a floor: the perimeter joint, and
 * field joints at no more than the spacing for the exposure, moved onto a
 * grout line that runs straight through where there is one (design.md D6).
 */
import type { LayoutResult, Polygon, Room, TileConfig, Vec2 } from '../types';
import { patternFrameFor } from '../shape';
import { polygonPerimeter, rectShape } from '../utils/math';
import { EJ171, type Exposure } from './rules';

export interface FieldJoint {
  /** 'x': a line across the frame's x axis (it runs along y); 'y': the other way */
  axis: 'x' | 'y';
  /** Its position along that axis, frame coordinates, mm */
  at: number;
  /** The pieces of it inside the floor, room coordinates */
  segments: [Vec2, Vec2][];
  /** No grout line runs straight through near here: the joint crosses tiles */
  throughTiles: boolean;
}

export interface MovementJoints {
  exposure: Exposure;
  /** Most a bay may be, mm */
  maxSpacing: number;
  bays: { x: number; y: number };
  /** The bay length each way, mm (the floor's extent ÷ bays) */
  spacing: { x: number; y: number };
  field: FieldJoint[];
  /** The perimeter joint: the outline, and each cut-out */
  perimeter: Polygon[];
  length: { field: number; perimeter: number };
}

const SNAP_TOL = 0.5; // mm: a tile edge this close to a line is on it

/**
 * Movement joints for a floor. `layout` supplies the grout lines; without
 * one the lines stay where the bays put them.
 */
export function movementJoints(room: Room, layout: LayoutResult | null, tile: TileConfig, exposure: Exposure): MovementJoints {
  const shape = room.shape ?? rectShape(room.width, room.height);
  const rings = [shape.boundary, ...shape.holes];
  const angle = patternFrameFor(room)?.angle ?? 0;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const toFrame = (p: Vec2): Vec2 => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c });
  const toRoom = (u: number, v: number): Vec2 => ({ x: u * c - v * s, y: u * s + v * c });
  const framed = rings.map((r) => r.vertices.map(toFrame));
  const rule = EJ171[exposure];

  // Tile boxes in frame coordinates: where grout lines are, and what they cross.
  const boxes = (layout?.tiles ?? [])
    .filter((t) => !t.isOutside)
    .map((t) => {
      const f = t.original.vertices.map(toFrame);
      return {
        minX: Math.min(...f.map((p) => p.x)),
        maxX: Math.max(...f.map((p) => p.x)),
        minY: Math.min(...f.map((p) => p.y)),
        maxY: Math.max(...f.map((p) => p.y)),
      };
    });
  const g = tile.grout / 2;

  const field: FieldJoint[] = [];
  const bays = { x: 1, y: 1 };
  const spacing = { x: 0, y: 0 };
  for (const axis of ['x', 'y'] as const) {
    const vals = framed[0].map((p) => p[axis]);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const L = hi - lo;
    const n = Math.max(1, Math.ceil(L / rule.max - 1e-9));
    bays[axis] = n;
    spacing[axis] = L / n;
    if (n <= 1) continue;
    const minK = axis === 'x' ? 'minX' : 'minY';
    const maxK = axis === 'x' ? 'maxX' : 'maxY';
    const candidates = [...new Set(boxes.flatMap((b) => [Math.round((b[minK] - g) * 10) / 10, Math.round((b[maxK] + g) * 10) / 10]))];
    const straight = (at: number) => !boxes.some((b) => b[minK] + SNAP_TOL < at && at < b[maxK] - SNAP_TOL);
    for (let k = 1; k < n; k++) {
      const target = lo + (k * L) / n;
      const near = candidates.filter((x) => Math.abs(x - target) <= L / n / 2).sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
      const hit = near.find(straight);
      const at = hit ?? target;
      field.push({ axis, at, segments: clipLine(framed, axis, at).map(([a, b]) => [toRoomAxis(axis, at, a, toRoom), toRoomAxis(axis, at, b, toRoom)]), throughTiles: hit === undefined && boxes.length > 0 });
    }
  }

  const fieldLength = field.reduce((sum, f) => sum + f.segments.reduce((t, [a, b]) => t + Math.hypot(b.x - a.x, b.y - a.y), 0), 0);
  return {
    exposure,
    maxSpacing: rule.max,
    bays,
    spacing,
    field,
    perimeter: rings,
    length: { field: fieldLength, perimeter: rings.reduce((sum, r) => sum + polygonPerimeter(r), 0) - 2 * contact(rings) },
  };
}

/** Where two outlines run along the same line there is no floor between them: a bench or cut-out against a wall. Its length, mm. */
function contact(rings: Polygon[]): number {
  const edges = rings.map(({ vertices: v }) => v.map((p, i): [Vec2, Vec2] => [p, v[(i + 1) % v.length]]));
  let sum = 0;
  edges.forEach((ring, i) => {
    for (const [a, b] of ring) {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < SNAP_TOL) continue;
      const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      for (const [p, q] of edges.slice(i + 1).flat()) {
        const off = (r: Vec2) => Math.abs((r.x - a.x) * -u.y + (r.y - a.y) * u.x);
        if (off(p) > SNAP_TOL || off(q) > SNAP_TOL) continue;
        const [s, t] = [p, q].map((r) => (r.x - a.x) * u.x + (r.y - a.y) * u.y);
        const both = Math.min(len, Math.max(s, t)) - Math.max(0, Math.min(s, t));
        if (both > SNAP_TOL) sum += both;
      }
    }
  });
  return sum;
}

function toRoomAxis(axis: 'x' | 'y', at: number, along: number, toRoom: (u: number, v: number) => Vec2): Vec2 {
  return axis === 'x' ? toRoom(at, along) : toRoom(along, at);
}

/** Where the line {axis = at} is inside the rings (even–odd, so cut-outs are left out): [from, to] along the other axis. */
function clipLine(rings: Vec2[][], axis: 'x' | 'y', at: number): [number, number][] {
  const other = axis === 'x' ? 'y' : 'x';
  const hits: number[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (a[axis] < at !== b[axis] < at) {
        const t = (at - a[axis]) / (b[axis] - a[axis]);
        hits.push(a[other] + t * (b[other] - a[other]));
      }
    }
  }
  hits.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1e-6) out.push([hits[i], hits[i + 1]]);
  return out;
}
