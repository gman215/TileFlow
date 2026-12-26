import type { AlignmentMode, DerivedFloors, DerivedRoom, Plan, PlanRoom, Room, ShowerFloor, Vec2, WallRun } from '@tileflow/geometry';
import { edgeRef, isShowerRoom, lostShowerWalls, mixIssues, planShower, pointInPolygon, polygonCentroid, toLayoutRoom } from '@tileflow/geometry';
import type { MeasurementSystem } from '../utils/measurements';
import { parseMix } from '../utils/mix';
import { validCurbTile, validPlanShower } from '../utils/shower';
import { baseNotes, parseBaseboard } from './baseboard';
import { parseHeat } from './heat';
import { applyShower, defaultShower } from './shower';
import { settingsOf } from './planHelpers';

/**
 * 031 — borders, rugs and showers on a plan's rooms: how the store writes them
 * and what is wrong with them after an edit. Pure.
 */

export const SHOWER_IN_GROUP =
  'This room shares its pattern with another. A shower is set out from its own drain, so take the room out of the shared pattern first.';

const LOST = { curb: 'the curb’s wall is gone', drain: 'the linear drain’s wall is gone' };

/** What of a room's border and rug is not laid. */
export function mixNotes(plan: Plan, d: DerivedRoom, room: PlanRoom): string[] {
  const lr = room.mix ? toLayoutRoom(d, room) : null;
  return lr ? mixIssues(lr.room, settingsOf(plan, room).tileConfig.grout).map((t) => `${t} It is not laid or counted.`) : [];
}

/** What is wrong with a room's border, rug or shower, in plain words, for its row in the plan and the sheet. */
export function roomFeatureNotes(plan: Plan, derived: DerivedFloors | null, room: PlanRoom): string[] {
  const d = derived?.rooms.get(room.id);
  if (!d || d.status !== 'ok') return [];
  const notes = mixNotes(plan, d, room);
  for (const what of lostShowerWalls(d, room)) notes.push(`Shower: ${LOST[what]}. Pick its wall again.`);
  if (room.shower && room.groupId) notes.push('Shower ignored: this room shares its pattern with another.');
  notes.push(...baseNotes(plan, derived, room.id));
  return notes;
}

/** The notice for showers that had their walls before an edit and do not after it; null for none. */
export function newlyLost(plan: Plan, derived: DerivedFloors, was: Plan | null, wasDerived: DerivedFloors | null): string | null {
  const out: string[] = [];
  for (const r of plan.rooms) {
    if (!r.shower) continue;
    const before = was?.rooms.find((x) => x.id === r.id);
    const old = before ? lostShowerWalls(wasDerived?.rooms.get(r.id), before) : [];
    for (const what of lostShowerWalls(derived.rooms.get(r.id), r)) if (!old.includes(what)) out.push(`${r.name}: ${LOST[what]}`);
  }
  return out.length ? `${out.join('; ')}. Pick it again in Shower floor.` : null;
}

/** A stored plan is outside input: a malformed border, rug or shower is dropped, the room kept. */
export function cleanFeatures(plan: Plan): Plan {
  if (!plan.rooms.some((r) => 'mix' in r || 'shower' in r || 'curbTile' in r || 'baseboard' in r || 'heat' in r)) return plan;
  return {
    ...plan,
    rooms: plan.rooms.map((r) => {
      const { mix, shower, curbTile, baseboard, heat, ...rest } = r;
      const m = parseMix(mix, 1e6);
      const s = validPlanShower(shower);
      const b = parseBaseboard(baseboard, true);
      const c = s && validCurbTile(curbTile);
      const h = parseHeat(heat);
      const kept = m && (m.border || m.inlay) ? { ...(m.border ? { border: m.border } : {}), ...(m.inlay ? { inlay: m.inlay } : {}) } : null;
      return { ...rest, ...(kept ? { mix: kept } : {}), ...(s ? { shower: s } : {}), ...(c ? { curbTile: c } : {}), ...(b ? { baseboard: b } : {}), ...(h ? { heat: h } : {}) };
    }),
  };
}

/** The room with a new shower (null removes it), its grate's set-out anchor and alignment kept in step. */
export function planRoomWithShower(
  pr: PlanRoom,
  derived: DerivedRoom,
  view: Room,
  origin: Vec2,
  alignment: AlignmentMode,
  next: ShowerFloor | null
): PlanRoom {
  const applied = applyShower(view, alignment, next);
  const { shower: old, ...rest } = pr;
  const out: PlanRoom = { ...rest, alignment: applied.alignment };
  const anchor = applied.room.shape?.anchor;
  if (anchor !== view.shape?.anchor) {
    if (anchor?.kind === 'point') out.anchor = { kind: 'point', at: { x: anchor.at.x + origin.x, y: anchor.at.y + origin.y } };
    else delete out.anchor;
  }
  if (!next) delete out.curbTile;
  if (next) {
    // A wall that is already lost comes in as an index past the last edge: keep the reference it had.
    out.shower = planShower(next, origin, (i, what) => edgeRef(derived, i) ?? (what === 'curb' ? old?.curb?.wall : old?.drain.kind === 'linear' ? old.drain.wall : null) ?? null);
  }
  return out;
}

/** The walls of a derived room a curb or linear drain can go on: edge index and wall id, in plan order. */
export function pickableWalls(plan: Plan, derived: DerivedRoom | undefined): { edge: number; id: string; name: string }[] {
  if (!derived) return [];
  return derived.edgeWalls
    .map((_, edge) => ({ edge, id: edgeRef(derived, edge)?.id ?? '' }))
    .filter((w) => w.id !== '')
    .map((w) => ({ ...w, n: plan.walls.findIndex((x) => x.id === w.id) }))
    .sort((a, b) => a.n - b.n || a.edge - b.edge)
    .map(({ edge, id, n }) => ({ edge, id, name: `W${n + 1}` }));
}

/** A plan's own wall numbers for a room's edges. */
export function planWallNames(plan: Plan, derived: DerivedRoom | undefined): (edge: number) => string {
  return (edge) => {
    const id = derived ? edgeRef(derived, edge)?.id : undefined;
    const n = id ? plan.walls.findIndex((w) => w.id === id) : -1;
    return n >= 0 ? `wall W${n + 1}` : 'the end of a wall';
  };
}

/** Is the active room a floor laid on its own (enclosed, and not in a pattern group)? */
export function ownFloor(s: { plan: Plan | null; derived: DerivedFloors | null; activeRoomId: string | null }): boolean {
  const r = s.plan?.rooms.find((x) => x.id === s.activeRoomId);
  return Boolean(r && !r.groupId && s.derived?.rooms.get(r.id)?.status === 'ok');
}

/** How many shower floors the job has — each has a drain to price. */
export function showerCount(s: { plan: Plan | null; derived: DerivedFloors | null; room: Room }): number {
  if (!s.plan) return s.room.shower ? 1 : 0;
  return s.plan.rooms.filter((r) => isShowerRoom(r) && s.derived?.rooms.get(r.id)?.status === 'ok').length;
}

/** Said where a shower room has a doorway: its floor stops at the wall. Null when it has none. */
export function showerDoorNote(plan: Plan, room: PlanRoom, derived: DerivedRoom | undefined): string | null {
  if (!derived || derived.status !== 'ok' || !isShowerRoom(room)) return null;
  const walls = new Set(derived.edgeWallIds?.flat() ?? []);
  const n = plan.openings.filter((o) => o.kind !== 'window' && walls.has(o.wallId)).length;
  if (n === 0) return null;
  return `The pan stops at the wall face, so the floor in ${n === 1 ? 'the doorway' : `the ${n} doorways`} is not tiled or counted here.`;
}

/** 039 — the walls of a room that have a bench standing against them. */
export const benchWalls = (runs: WallRun[], roomId: string): Set<string> =>
  new Set(runs.flatMap((r) => r.panels.flatMap((p) => (p.bench?.on && p.source?.roomId === roomId ? [p.source.wallId] : []))));

/** Where a new curb goes: a wall with a doorway into this room, else the one lowest on the plan — not one with a bench on it. */
function entryEdge(plan: Plan, d: DerivedRoom, benches: Set<string>): number {
  const v = d.tileBoundary?.vertices ?? [];
  const all = pickableWalls(plan, d);
  const clear = all.filter((w) => !benches.has(w.id));
  const walls = clear.length ? clear : all;
  const midY = (i: number) => (v[i].y + v[(i + 1) % v.length].y) / 2;
  const len = (i: number) => Math.hypot(v[(i + 1) % v.length].x - v[i].x, v[(i + 1) % v.length].y - v[i].y);
  const doors = new Set(plan.openings.filter((o) => o.kind !== 'window').map((o) => o.wallId));
  const byDoor = walls.filter((w) => doors.has(w.id)).sort((a, b) => len(b.edge) - len(a.edge))[0];
  const lowest = [...walls].sort((a, b) => midY(b.edge) - midY(a.edge) || len(b.edge) - len(a.edge))[0];
  return (byDoor ?? lowest)?.edge ?? 0;
}

/** 016's starting shower, for a plan room: the drain in the middle of the walls, the curb at the way in. */
export function defaultPlanShower(plan: Plan, d: DerivedRoom, room: Room, origin: Vec2, system: MeasurementSystem, benches: Set<string> = new Set()): ShowerFloor {
  const base = defaultShower(room, system);
  const ring = d.wallLine ?? d.tileBoundary;
  const c = ring && polygonCentroid(ring);
  return {
    ...base,
    drain: c && ring && pointInPolygon(c, ring) && base.drain.kind === 'centre' ? { ...base.drain, at: { x: c.x - origin.x, y: c.y - origin.y } } : base.drain,
    curb: base.curb && { ...base.curb, wall: entryEdge(plan, d, benches) },
  };
}
