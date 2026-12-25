/**
 * 041 — where a tile baseboard runs: a saved `Baseboard` resolved to lines
 * along a room's walls, left to right as you face each one, with the doors and
 * other gaps on it. The single room's outline, or a plan room's finish faces.
 */
import type { BaseEdge, BaseGap, Baseboard, DerivedRoom, Plan, PlanRoom, Polygon, Room, RoomBase, Vec2, WallRef } from '../types';
import type { WallGeometry } from '../plan/walls';
import { rectShape, signedArea } from '../utils/math';
import { edgeMiddle, toEdge } from '../plan/shower';

/** A cut-out this close to a wall stands against it: no baseboard behind it, mm. */
const AGAINST = 30;

const axis = (a: Vec2, b: Vec2) => {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const u = len > 0 ? { x: (b.x - a.x) / len, y: (b.y - a.y) / len } : { x: 1, y: 0 };
  // Out from the wall, toward whoever faces it (y is down, a to b runs left to right).
  const n = { x: -u.y, y: u.x };
  return {
    len,
    along: (p: Vec2) => (p.x - a.x) * u.x + (p.y - a.y) * u.y,
    off: (p: Vec2) => (p.x - a.x) * n.x + (p.y - a.y) * n.y,
  };
};

/** The stretch of wall a–b that something stands against, or null. */
function against(a: Vec2, b: Vec2, poly: Polygon, below: boolean): [number, number] | null {
  const { len, along, off } = axis(a, b);
  let lo = Infinity, hi = -Infinity;
  const v = poly.vertices;
  v.forEach((p, i) => {
    const q = v[(i + 1) % v.length];
    let [s0, d0, s1, d1] = [along(p), off(p), along(q), off(q)];
    // The part of this side within reach of the wall.
    for (const [edge, keep] of [[AGAINST, (d: number) => d <= AGAINST], [-AGAINST, (d: number) => below || d >= -AGAINST]] as const) {
      if (!keep(d0) && !keep(d1)) return;
      if (keep(d0) !== keep(d1)) {
        const t = (edge - d0) / (d1 - d0);
        const s = s0 + (s1 - s0) * t;
        if (keep(d0)) [s1, d1] = [s, edge];
        else [s0, d0] = [s, edge];
      }
    }
    lo = Math.min(lo, s0, s1);
    hi = Math.max(hi, s0, s1);
  });
  lo = Math.max(0, lo);
  hi = Math.min(len, hi);
  return hi - lo > 1 ? [lo, hi] : null;
}

/** An outline's edges, each left to right as seen from the floor. */
function edgesOf(ring: Polygon, island: boolean): BaseEdge[] {
  const v = ring.vertices;
  const forward = signedArea(ring) > 0 !== island;
  const edges = v.map((p, wall): BaseEdge => {
    const q = v[(wall + 1) % v.length];
    return { a: { ...(forward ? p : q) }, b: { ...(forward ? q : p) }, wall, gaps: [] };
  });
  return forward ? edges : edges.reverse();
}

/** 039 — no baseboard behind a bench: the stretches these stand against are gaps. The same object when there are none. */
export function clearOf(base: RoomBase, benches: Polygon[] | undefined): RoomBase {
  if (!benches?.length) return base;
  return {
    ...base,
    rings: base.rings.map((r) => ({
      ...r,
      edges: r.edges.map((e) => ({ ...e, gaps: [...e.gaps, ...benches.flatMap((b) => { const g = against(e.a, e.b, b, !r.island); return g ? [g] : []; })] })),
    })),
  };
}

function gapOn(e: BaseEdge, g: Pick<BaseGap, 'width' | 'at'>): [number, number] | null {
  const len = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
  const lo = g.at ?? (len - g.width) / 2;
  const gap: [number, number] = [Math.max(0, lo), Math.min(len, lo + g.width)];
  return gap[1] - gap[0] > 0 ? gap : null;
}

function resolve(
  spec: Omit<Baseboard<unknown>, 'skip' | 'openings'>,
  boundary: Polygon,
  holes: Polygon[],
  mark: (edges: BaseEdge[], island: number | null) => void
): RoomBase {
  const walls = edgesOf(boundary, false);
  mark(walls, null);
  for (const e of walls) for (const h of holes) {
    const gap = against(e.a, e.b, h, true);
    if (gap) e.gaps.push(gap);
  }
  const rings: RoomBase['rings'] = [{ edges: walls }];
  if (spec.islands) {
    holes.forEach((h, i) => {
      const edges = edgesOf(h, true);
      mark(edges, i);
      for (const e of edges) for (const w of walls) {
        const gap = against(e.a, e.b, { vertices: [w.a, w.b] }, false);
        // A wall it runs into is only a point; one it stands against is a stretch.
        if (gap) e.gaps.push(gap);
      }
      rings.push({ island: true, edges });
    });
  }
  return {
    height: spec.height,
    source: spec.source,
    corner: spec.corner,
    ...(spec.tile ? { tile: spec.tile } : {}),
    ...(spec.cutEdges ? { cutEdges: true } : {}),
    rings,
  };
}

/** The single room's baseboard along its outline; null when it is off, or on a shower floor. */
export function roomBase(room: Room, spec: Baseboard | null | undefined): RoomBase | null {
  if (!spec?.on || room.shower) return null;
  const shape = room.shape ?? rectShape(room.width, room.height);
  return resolve(spec, shape.boundary, shape.holes, (edges, island) => {
    if (island !== null) return;
    for (const e of edges) {
      if (spec.skip?.includes(e.wall)) e.skip = true;
      for (const g of spec.openings ?? []) {
        const gap = g.wall === e.wall && gapOn(e, g);
        if (gap) e.gaps.push(gap);
      }
    }
  });
}

/** Which of a room's finish edges a reference means, or -1. */
export function baseEdgeOf(ring: Polygon, ids: string[][], ref: WallRef): number {
  const all = ring.vertices.map((_, i) => ({ i, ...toEdge(ref.near, ring, i) }));
  const on = all.filter(({ i }) => ids[i]?.includes(ref.id));
  const pool = on.length ? on : all.filter(({ d }) => d < 1);
  pool.sort((p, q) => (Math.abs(p.d - q.d) > 1e-6 ? p.d - q.d : q.len - p.len));
  return pool[0]?.i ?? -1;
}

/**
 * A plan room's, along its finish faces. Doors and cased openings are gaps by
 * their rough width; a window only when its sill is lower than the baseboard.
 */
export function planBase(
  plan: Plan,
  room: PlanRoom,
  boundary: Polygon,
  islands: Polygon[],
  wallsOf: (ring: Polygon) => string[][]
): RoomBase | null {
  const spec = room.baseboard;
  if (!spec?.on) return null;
  const at = new Map(plan.nodes.map((n) => [n.id, n.position]));
  const height = spec.source === 'own' && spec.tile ? spec.tile.height : spec.height;
  const ids = wallsOf(boundary);
  const skip = new Set((spec.skip ?? []).map((ref) => baseEdgeOf(boundary, ids, ref)));
  const openings = (spec.openings ?? []).map((g) => ({ ...g, wall: baseEdgeOf(boundary, ids, g.wall) }));
  const holes = [...islands, ...room.holes];
  const lost = (skip.has(-1) ? (spec.skip ?? []).filter((ref) => baseEdgeOf(boundary, ids, ref) < 0).length : 0) + openings.filter((g) => g.wall < 0).length;
  const out = resolve(spec, boundary, holes, (edges, island) => {
    const ring = island === null ? boundary : holes[island];
    const on = island === null ? ids : wallsOf(ring);
    for (const e of edges) {
      const id = on[e.wall]?.[0];
      if (island === null && id) e.ref = { id, near: edgeMiddle(ring, e.wall) };
      if (island === null && skip.has(e.wall)) e.skip = true;
      if (island === null) {
        for (const g of openings) {
          const gap = g.wall === e.wall && gapOn(e, g);
          if (gap) e.gaps.push(gap);
        }
      }
      const { len, along } = axis(e.a, e.b);
      for (const o of plan.openings ?? []) {
        if (!on[e.wall]?.includes(o.wallId) || (o.kind === 'window' && (o.sillHeight ?? 0) >= height)) continue;
        const w = plan.walls.find((x) => x.id === o.wallId);
        const a = w && at.get(w.a);
        const b = w && at.get(w.b);
        if (!a || !b) continue;
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const s = along({ x: a.x + ((b.x - a.x) / l) * o.center, y: a.y + ((b.y - a.y) / l) * o.center });
        const gap: [number, number] = [Math.max(0, s - o.roughWidth / 2), Math.min(len, s + o.roughWidth / 2)];
        if (gap[1] - gap[0] > 0) e.gaps.push(gap);
      }
    }
  });
  return lost ? { ...out, lost } : out;
}

/** After an edit: each reference at where its wall is now. The same plan when nothing moved. */
export function refreshBaseWalls(plan: Plan, rooms: Map<string, DerivedRoom>): Plan {
  let changed = false;
  const next = plan.rooms.map((r) => {
    const spec = r.baseboard;
    const walls = rooms.get(r.id)?.base?.rings[0]?.edges;
    if (!spec || !walls || !(spec.skip?.length || spec.openings?.length)) return r;
    const fresh = (ref: WallRef): WallRef => {
      const same = walls.filter((e) => e.ref?.id === ref.id);
      const near = (e: BaseEdge) => Math.hypot(e.ref!.near.x - ref.near.x, e.ref!.near.y - ref.near.y);
      const now = same.sort((p, q) => near(p) - near(q))[0]?.ref;
      return !now || near(same[0]) < 1e-6 ? ref : now;
    };
    const skip = spec.skip?.map(fresh);
    const openings = spec.openings?.map((g) => {
      const wall = fresh(g.wall);
      return wall === g.wall ? g : { ...g, wall };
    });
    if ((skip ?? []).every((x, i) => x === spec.skip![i]) && (openings ?? []).every((x, i) => x === spec.openings![i])) return r;
    changed = true;
    return { ...r, baseboard: { ...spec, ...(skip ? { skip } : {}), ...(openings ? { openings } : {}) } };
  });
  return changed ? { ...plan, rooms: next } : plan;
}

/** A baseboard moved with its room's origin. */
export function moveBase(base: RoomBase, dx: number, dy: number): RoomBase {
  const move = (p: Vec2) => ({ x: p.x + dx, y: p.y + dy });
  // The wall references are for the controls; the layout does without.
  const { lost: _l, ...rest } = base;
  return { ...rest, rings: base.rings.map((r) => ({ ...r, edges: r.edges.map(({ ref: _r, ...e }) => ({ ...e, a: move(e.a), b: move(e.b) })) })) };
}

/** The same baseboard with its walls named another way; a wall with no name there is dropped, and counted. */
export function renameBaseWalls<A, B>(spec: Baseboard<A>, to: (wall: A) => B | null): { baseboard: Baseboard<B>; lost: number } {
  const { skip, openings, ...rest } = spec;
  const s = (skip ?? []).map(to).filter((w): w is NonNullable<typeof w> => w !== null);
  const o = (openings ?? []).flatMap((g) => {
    const wall = to(g.wall);
    return wall === null ? [] : [{ ...g, wall }];
  });
  return {
    baseboard: { ...rest, ...(s.length ? { skip: s } : {}), ...(o.length ? { openings: o } : {}) },
    lost: (skip?.length ?? 0) - s.length + (openings?.length ?? 0) - o.length,
  };
}

/**
 * After a single room's outline changed: its left-out walls and gaps on their
 * own walls still. With as many corners as before they are the same edges;
 * else the edge that runs the same way for the same length, nearest to where
 * it was.
 */
export function carryBaseWalls(spec: Baseboard, was: Polygon, now: Polygon): { baseboard: Baseboard; lost: number } {
  if (was.vertices.length === now.vertices.length) return { baseboard: spec, lost: 0 };
  const side = (p: Polygon, i: number) => {
    const a = p.vertices[i], b = p.vertices[(i + 1) % p.vertices.length];
    return { x: b.x - a.x, y: b.y - a.y };
  };
  return renameBaseWalls(spec, (i) => {
    if (!was.vertices[i]) return null;
    const s = side(was, i);
    const m = edgeMiddle(was, i);
    const far = (j: number) => Math.hypot(edgeMiddle(now, j).x - m.x, edgeMiddle(now, j).y - m.y);
    return (
      now.vertices
        .map((_, j) => j)
        .filter((j) => Math.hypot(side(now, j).x - s.x, side(now, j).y - s.y) < 0.5)
        .sort((p, q) => far(p) - far(q))[0] ?? null
    );
  });
}
