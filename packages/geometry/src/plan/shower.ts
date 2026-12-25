/**
 * 031 — a shower floor in a plan. The shower engine names walls by edge index;
 * in a plan the edges are re-derived on every edit, so a plan room keeps wall
 * references (`WallRef`) and they are resolved to indices here.
 */
import type { DerivedRoom, Plan, PlanRoom, PlanShower, Polygon, ShowerFloor, Vec2, WallRef } from '../types';

export function edgeMiddle(poly: Polygon, i: number): Vec2 {
  const v = poly.vertices;
  const a = v[i];
  const b = v[(i + 1) % v.length];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Distance from a point to edge i, and the edge's length. */
export function toEdge(p: Vec2, poly: Polygon, i: number): { d: number; len: number } {
  const v = poly.vertices;
  const a = v[i];
  const b = v[(i + 1) % v.length];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const t = len > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len))) : 0;
  return { d: Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y)), len };
}

/** A wall's id for edge i: the wall at its middle, or any wall along it. */
const idOfEdge = (d: DerivedRoom, i: number): string | null => d.edgeWalls[i] ?? d.edgeWallIds?.[i]?.[0] ?? null;

/** A reference to edge i of a derived room; null when no wall lies along it. */
export function edgeRef(derived: DerivedRoom, i: number): WallRef | null {
  if (!derived.tileBoundary || !derived.tileBoundary.vertices[i]) return null;
  const id = idOfEdge(derived, i);
  return id ? { id, near: edgeMiddle(derived.tileBoundary, i) } : null;
}

/**
 * Which edge of the room a reference means, or -1 when it is lost. The edge its
 * wall lies along (the one nearest `near` if there are several); when that wall
 * is no longer on this room — halves merged, or the room kept the other half —
 * the edge that still passes through the same spot.
 */
export function resolveWallRef(derived: DerivedRoom, ref: WallRef | null): number {
  const ring = derived.tileBoundary;
  if (!ref || !ring) return -1;
  const all = ring.vertices.map((_, i) => ({ i, ...toEdge(ref.near, ring, i) }));
  const on = all.filter(({ i }) => derived.edgeWalls[i] === ref.id || derived.edgeWallIds?.[i]?.includes(ref.id));
  const pool = on.length > 0 ? on : all.filter(({ d }) => d < 1);
  pool.sort((p, q) => (Math.abs(p.d - q.d) > 1e-6 ? p.d - q.d : q.len - p.len));
  return pool[0]?.i ?? -1;
}

/** The engine's shower for a derived room. A lost wall gets an index past the last edge, which the engine flags. */
export function showerFor(derived: DerivedRoom, shower: PlanShower, origin: Vec2): ShowerFloor {
  const none = derived.tileBoundary?.vertices.length ?? 0;
  const index = (ref: WallRef | null) => {
    const i = resolveWallRef(derived, ref);
    return i < 0 ? none : i;
  };
  const { drain, curb } = shower;
  return {
    ...shower,
    drain:
      drain.kind === 'centre'
        ? { ...drain, at: { x: drain.at.x - origin.x, y: drain.at.y - origin.y } }
        : { ...drain, wall: index(drain.wall) },
    curb: curb && { ...curb, wall: index(curb.wall) },
  };
}

/** The other way: an engine shower as a plan room keeps it. */
export function planShower(shower: ShowerFloor, origin: Vec2, refOf: (edge: number, what: 'curb' | 'drain') => WallRef | null): PlanShower {
  const { drain, curb } = shower;
  return {
    ...shower,
    drain:
      drain.kind === 'centre'
        ? { ...drain, at: { x: drain.at.x + origin.x, y: drain.at.y + origin.y } }
        : { ...drain, wall: refOf(drain.wall, 'drain') },
    curb: curb && { ...curb, wall: refOf(curb.wall, 'curb') },
  };
}

/** Which of a room's shower walls cannot be found. Empty while the room itself is not enclosed. */
export function lostShowerWalls(derived: DerivedRoom | undefined, room: PlanRoom): ('curb' | 'drain')[] {
  const s = room.shower;
  if (!s || room.groupId || derived?.status !== 'ok') return [];
  const lost: ('curb' | 'drain')[] = [];
  if (s.drain.kind === 'linear' && resolveWallRef(derived, s.drain.wall) < 0) lost.push('drain');
  if (s.curb && resolveWallRef(derived, s.curb.wall) < 0) lost.push('curb');
  return lost;
}

/** After an edit: point each reference at where its wall is now. Returns the same plan when nothing moved. */
export function refreshShowerWalls(plan: Plan, rooms: Map<string, DerivedRoom>): Plan {
  let changed = false;
  const next = plan.rooms.map((r) => {
    const d = rooms.get(r.id);
    if (!r.shower || r.groupId || d?.status !== 'ok') return r;
    const fresh = (ref: WallRef | null): WallRef | null => {
      const i = resolveWallRef(d, ref);
      const now = i >= 0 ? edgeRef(d, i) : null;
      if (!ref || !now) return ref;
      // Keep the wall's own id while it is still along the edge.
      const id = d.edgeWallIds?.[i]?.includes(ref.id) ? ref.id : now.id;
      if (id === ref.id && Math.hypot(now.near.x - ref.near.x, now.near.y - ref.near.y) < 1e-6) return ref;
      return { id, near: now.near };
    };
    const { drain, curb } = r.shower;
    const drainWall = drain.kind === 'linear' ? fresh(drain.wall) : null;
    const curbWall = curb ? fresh(curb.wall) : null;
    if ((drain.kind !== 'linear' || drainWall === drain.wall) && (!curb || curbWall === curb.wall)) return r;
    changed = true;
    return {
      ...r,
      shower: { ...r.shower, drain: drain.kind === 'linear' ? { ...drain, wall: drainWall } : drain, curb: curb && { ...curb, wall: curbWall } },
    };
  });
  return changed ? { ...plan, rooms: next } : plan;
}
