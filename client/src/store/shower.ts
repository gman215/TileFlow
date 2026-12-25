import type { AlignmentMode, CurbTile, Plan, Room, ShowerFloor, Vec2 } from '@tileflow/geometry';
import { DEFAULT_CURB_HEIGHT, DEFAULT_GRATE, DEFAULT_SHOWER_SLOPE, MM_PER_INCH, polygonCentroid } from '@tileflow/geometry';
import type { MeasurementSystem } from '../utils/measurements';

/**
 * 016 — the shower on the room, kept in step with its grate set-out (D5): a
 * grate "on a tile" or "on a joint" is 011's point anchor at the drain with
 * Centre a tile / Centre a joint. Pure, so the store's actions stay one line.
 */
const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y) < 0.5;

/** The room's point anchor, wherever it lives (rectangle or outline). */
function pointAnchor(room: Room): Vec2 | null {
  const a = room.shape ? room.shape.anchor : room.anchor;
  return a?.kind === 'point' ? a.at : null;
}

function withAnchor(room: Room, at: Vec2 | null): Room {
  if (!room.shape) {
    const { anchor: _a, ...rest } = room;
    return at ? { ...rest, anchor: { kind: 'point', at } } : rest;
  }
  const { anchor: _a, ...shape } = room.shape;
  return { ...room, shape: at ? { ...shape, anchor: { kind: 'point', at } } : shape };
}

/**
 * The grate set-out in force: tile or joint only while the layout really is set
 * out from the drain (the anchor on it, Centre a tile / a joint). A step-4 card
 * or a step-5 fix can move the anchor or change the alignment; then it is free,
 * whatever was stored — so the panel never shows a stale choice and moving the
 * drain never quietly forces the old one back.
 */
export function effectiveSetOut(room: Room, alignment: AlignmentMode): 'free' | 'tile' | 'joint' {
  const d = room.shower?.drain;
  if (d?.kind !== 'centre') return 'free';
  const anchor = pointAnchor(room);
  if (!anchor || !near(anchor, d.at)) return 'free';
  return alignment === 'center-tile' ? 'tile' : alignment === 'center-grout' ? 'joint' : 'free';
}

/** The room and alignment after setting `next` as its shower (null removes it). */
export function applyShower(room: Room, alignment: AlignmentMode, next: ShowerFloor | null): { room: Room; alignment: AlignmentMode } {
  const prev = room.shower;
  const prevAt = prev?.drain.kind === 'centre' && effectiveSetOut(room, alignment) !== 'free' ? prev.drain.at : null;
  const { shower: _s, curbTile, ...bare } = room;
  let out: Room = next ? { ...bare, shower: next, ...(curbTile ? { curbTile } : {}) } : bare;
  // An anchor this shower put on the old drain goes; an anchor the user set elsewhere stays.
  const anchor = pointAnchor(room);
  if (prevAt && anchor && near(anchor, prevAt)) out = withAnchor(out, null);
  if (next?.drain.kind === 'centre' && next.drain.setOut && next.drain.setOut !== 'free') {
    out = withAnchor(out, next.drain.at);
    return { room: out, alignment: next.drain.setOut === 'tile' ? 'center-tile' : 'center-grout' };
  }
  return { room: out, alignment };
}

/** A new shower for this floor: a centre drain in the middle on a joint, ¼ in/ft, a 4 in curb on the bottom wall. */
export function defaultShower(room: Room, system: MeasurementSystem): ShowerFloor {
  const at = room.shape ? polygonCentroid(room.shape.boundary) : { x: room.width / 2, y: room.height / 2 };
  const metric = system === 'metric';
  return {
    drain: { kind: 'centre', at, size: metric ? 100 : DEFAULT_GRATE, setOut: 'joint' },
    slope: DEFAULT_SHOWER_SLOPE,
    curb: { wall: 2, height: metric ? 100 : DEFAULT_CURB_HEIGHT },
  };
}

/** 039 — a new curb tile: the floor's, 5 in (125 mm) wide. Never put on by itself. */
export const newCurbTile = (system: MeasurementSystem, length?: number): CurbTile => ({ on: true, width: system === 'metric' ? 125 : 5 * MM_PER_INCH, ...(length ? { length } : {}) });

/** 039 — the one doorway in a plan shower's curb wall, mm: the curb runs across it, not along the solid wall. */
export function curbDoorway(plan: Plan | null, roomId: string | null): number | undefined {
  const wall = plan?.rooms.find((r) => r.id === roomId)?.shower?.curb?.wall?.id;
  const doors = wall ? plan!.openings.filter((o) => o.wallId === wall && o.kind !== 'window') : [];
  return doors.length === 1 ? doors[0].roughWidth : undefined;
}

/** 039 — with a change made to it; a size that is not one is left as it was. */
export function withCurbTile(c: CurbTile, patch: Partial<CurbTile>): CurbTile {
  const next = { ...c, ...patch };
  if (!(next.width >= 1 && next.width <= 1000)) next.width = c.width;
  if (next.length !== undefined && !(next.length >= 1)) next.length = c.length;
  // Absent, not undefined: what is saved is what is compared and laid.
  if (next.length === undefined) delete next.length;
  if (!next.tile) delete next.tile;
  return next;
}

/** The shower's starting floor: 60 × 36 in (1500 × 900 mm). */
export function showerSize(system: MeasurementSystem): { width: number; height: number } {
  return system === 'metric' ? { width: 1500, height: 900 } : { width: 60 * MM_PER_INCH, height: 36 * MM_PER_INCH };
}
