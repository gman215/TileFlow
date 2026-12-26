/**
 * Wall runs from the floor plan (014 R5).
 *
 * A linked panel is a plan wall seen from inside one room: its width is that
 * room's finish face along the wall, and the wall's 009 windows and doors are
 * features on it. Both are read from the plan every time — never copied — so
 * they follow every plan edit. The engine never sees a link: `resolveRun`
 * hands it a plain run.
 */

import type { Plan, Vec2, WallFeature, WallPanel, WallTop, WallRun } from '../types';
import { highestOver } from './top';
import type { DerivedFloors } from '../plan/derive';
import { edgeWallsFor } from '../plan/derive';

/** Prefix of a feature that is a plan opening; the rest is the opening's id */
export const PLAN_FEATURE = 'plan:';
export const isPlanFeature = (id: string) => id.startsWith(PLAN_FEATURE);

/** The room-side finish face of a wall, as you face it: start on your left. */
export interface PlanFace {
  /** Left end as you face the wall from inside the room, plan space */
  start: Vec2;
  end: Vec2;
  /** Unit vector from start to end — the panel's x axis in plan space */
  along: Vec2;
  length: number;
  /** The wall shows more than one face in this room (a partition meets it); the longest is used */
  split: boolean;
}

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;

export function planFace(derived: DerivedFloors, wallId: string, roomId: string): PlanFace | null {
  const d = derived.rooms.get(roomId);
  const ring = d?.finishBoundary;
  if (!d || d.status !== 'ok' || !ring) return null;
  const walls = edgeWallsFor(ring, derived.finishGeometry);
  const v = ring.vertices;
  const edges = walls
    .map((w, i) => ({ w, a: v[i], b: v[(i + 1) % v.length] }))
    .filter((e) => e.w === wallId)
    .map((e) => ({ ...e, len: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) }))
    .sort((p, q) => q.len - p.len);
  if (edges.length === 0) return null;
  const { a, b, len } = edges[0];
  if (len < 1e-6) return null;

  // Facing the wall from inside: `out` points from the room to the wall. In
  // plan space (y down) the viewer's right is `out` turned (x, y) → (−y, x),
  // and the panel's x runs left to right.
  const inside = d.labelPoint ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const t = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const n = { x: -t.y, y: t.x };
  const out = dot(sub({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, inside), n) >= 0 ? n : { x: -n.x, y: -n.y };
  const right = { x: -out.y, y: out.x };
  const [start, end] = dot(sub(b, a), right) >= 0 ? [a, b] : [b, a];
  return { start, end, along: { x: (end.x - start.x) / len, y: (end.y - start.y) / len }, length: len, split: edges.length > 1 };
}

/**
 * A wall's windows and doors on its panel, in panel elevation coordinates and
 * clipped to the panel: a window above a backsplash is left off; one running
 * past the top is cut at it. A door is a cut-out from the floor.
 */
export function planFeatures(plan: Plan, face: PlanFace, wallId: string, panelHeight: number, top?: WallTop): WallFeature[] {
  const wall = plan.walls.find((w) => w.id === wallId);
  const a = wall && plan.nodes.find((n) => n.id === wall.a)?.position;
  const b = wall && plan.nodes.find((n) => n.id === wall.b)?.position;
  if (!wall || !a || !b) return [];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const out: WallFeature[] = [];
  for (const o of plan.openings) {
    if (o.wallId !== wallId) continue;
    // The opening's centre on the location line, carried across the wall onto the face.
    const c = { x: a.x + u.x * o.center, y: a.y + u.y * o.center };
    const cx = dot(sub(c, face.start), face.along);
    const bottom = o.kind === 'window' ? o.sillHeight ?? 0 : 0;
    const x0 = Math.max(0, cx - o.roughWidth / 2);
    const x1 = Math.min(face.length, cx + o.roughWidth / 2);
    const y1 = Math.min(panelHeight, o.roughHeight);
    if (x1 - x0 < 1 || y1 - bottom < 1 || bottom >= panelHeight) continue;
    // 043 — wholly over the slope is over the wall. One that crosses it stays, for the layout to report.
    if (top && bottom >= highestOver({ width: face.length, height: panelHeight, top }, x0, x1)) continue;
    out.push({
      id: `${PLAN_FEATURE}${o.id}`,
      kind: o.kind === 'window' ? 'window' : 'cut-out',
      x: x0,
      y: bottom,
      width: x1 - x0,
      height: y1 - bottom,
    });
  }
  return out;
}

export interface ResolvedRun {
  /** The run as the engine lays it: plan widths, plan openings added */
  run: WallRun;
  /** Linked panels whose wall or room is gone (they keep their stored width) */
  lost: string[];
  /** Linked panels where the wall shows several faces in the room */
  split: string[];
}

/** A run with every linked panel read from the plan. Unlinked runs come back as they are. */
export function resolveRun(run: WallRun, plan: Plan | null, derived: DerivedFloors | null): ResolvedRun {
  if (!run.panels.some((p) => p.source)) return { run, lost: [], split: [] };
  const lost: string[] = [];
  const split: string[] = [];
  const panels = run.panels.map((p): WallPanel => {
    if (!p.source) return p;
    const face = plan && derived ? planFace(derived, p.source.wallId, p.source.roomId) : null;
    if (!plan || !face) {
      lost.push(p.id);
      return p;
    }
    if (face.split) split.push(p.id);
    return { ...p, width: face.length, features: [...p.features, ...planFeatures(plan, face, p.source.wallId, p.height, p.top)] };
  });
  return { run: { ...run, panels }, lost, split };
}

/**
 * Panels for the chosen walls of a room, in the order you meet them facing
 * the walls left to right, with each corner inside (a convex room corner) or
 * outside. Null when a wall does not bound the room or the walls are not one
 * unbroken stretch round it.
 */
export function panelsFromPlan(
  derived: DerivedFloors,
  roomId: string,
  wallIds: string[],
  height: number,
  newId: () => string
): WallPanel[] | null {
  const faces = wallIds.map((w) => ({ w, f: planFace(derived, w, roomId) }));
  if (faces.length === 0 || faces.some((x) => !x.f)) return null;
  // Order them as a chain: each face's end is the next one's start.
  const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.y - q.y) < 1;
  const remaining = [...faces];
  const first = remaining.find((x) => !remaining.some((y) => y !== x && near(y.f!.end, x.f!.start))) ?? remaining[0];
  const chain = [first];
  remaining.splice(remaining.indexOf(first), 1);
  while (remaining.length) {
    const tail = chain[chain.length - 1].f!;
    const next = remaining.find((x) => near(x.f!.start, tail.end));
    if (!next) return null;
    chain.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return chain.map(({ w, f }, i) => {
    const panel: WallPanel = { id: newId(), width: f!.length, height, features: [], source: { wallId: w, roomId } };
    const nx = chain[i + 1]?.f;
    if (nx) {
      // Walking the faces left to right, a turn toward the room is an inside
      // corner: facing the walls, the next one comes toward you.
      const cross = f!.along.x * nx.along.y - f!.along.y * nx.along.x;
      const toward = { x: -f!.along.y, y: f!.along.x }; // the viewer's side (y down)
      panel.corner = dot(nx.along, toward) > 0 || Math.abs(cross) < 1e-9 ? 'inside' : 'outside';
    }
    return panel;
  });
}

/** The walls that bound a room, once each, in order round its finish outline. */
export function roomWalls(derived: DerivedFloors, roomId: string): string[] {
  const d = derived.rooms.get(roomId);
  if (!d || d.status !== 'ok' || !d.finishBoundary) return [];
  const out: string[] = [];
  for (const w of edgeWallsFor(d.finishBoundary, derived.finishGeometry)) {
    if (w && !out.includes(w)) out.push(w);
  }
  return out;
}
