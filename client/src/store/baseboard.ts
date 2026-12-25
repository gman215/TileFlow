import { baseStrips, type BaseGap, type Baseboard, type DerivedFloors, type Plan, type RoomBase, type TileConfig, type WallRef, type WallRun } from '@tileflow/geometry';
import type { MeasurementSystem } from '../utils/measurements';

/**
 * 041 — a room's tile baseboard: what it starts as, whose it is, and what a
 * saved one may be. Pure.
 */

/** Of the single room (walls by edge) or of a plan room (walls by reference). */
export type AnyBaseboard = Baseboard | Baseboard<WallRef>;
type Wall = number | WallRef;

const IN = 25.4;

/** 4 in (100 mm) strips of the floor tile; where it gives none, a 12 × 3 in (300 × 75 mm) tile of its own. */
export function defaultBaseboard(tile: TileConfig, system: MeasurementSystem): Baseboard {
  const imperial = system === 'imperial';
  const height = imperial ? 4 * IN : 100;
  return {
    on: true,
    height,
    source: 'issue' in baseStrips(tile, height) ? 'own' : 'floor',
    tile: imperial ? { width: 12 * IN, height: 3 * IN } : { width: 300, height: 75 },
    corner: 'mitre',
  };
}

/** The baseboard of the floor being edited; null when it never had one. */
export function activeBaseboard(s: { plan: Plan | null; activeRoomId: string | null; baseboard: Baseboard | null }): AnyBaseboard | null {
  return s.plan ? s.plan.rooms.find((r) => r.id === s.activeRoomId)?.baseboard ?? null : s.baseboard;
}

/**
 * A plan room's walls that a wall run already tiles: left out when its
 * baseboard is first switched on, as those walls are tiled to the floor.
 */
export function tiledWalls(roomId: string, base: RoomBase | null | undefined, runs: WallRun[]): WallRef[] {
  const ids = new Set(runs.flatMap((r) => r.panels.flatMap((p) => (p.source?.roomId === roomId ? [p.source.wallId] : []))));
  return (base?.rings[0]?.edges ?? []).flatMap((e) => (e.ref && ids.has(e.ref.id) ? [e.ref] : []));
}

/** What the reader must know of a plan room's baseboard; none when all is well. */
export function baseNotes(plan: Plan, derived: DerivedFloors | null, roomId: string, runs: WallRun[] = []): string[] {
  const room = plan.rooms.find((r) => r.id === roomId);
  const d = derived?.rooms.get(roomId);
  if (!room?.baseboard?.on || d?.status !== 'ok') return [];
  const lost = d.base?.lost ?? 0;
  // A wall tiled after the baseboard was switched on: both are counted until one is left out.
  const laid = new Set((d.base?.rings[0]?.edges ?? []).flatMap((e) => (e.ref && !e.skip ? [e.ref] : [])));
  const both = tiledWalls(roomId, d.base, runs).filter((ref) => laid.has(ref)).length;
  const twice = both ? [`Baseboard: ${both === 1 ? 'a wall here has' : `${both} walls here have`} wall tile too, and both are counted. Untick ${both === 1 ? 'that wall' : 'those walls'} if the wall tile goes down to the floor.`] : [];
  return lost ? [...twice, `Baseboard: ${lost === 1 ? 'a wall that was left out or had a gap is' : `${lost} walls that were left out or had gaps are`} gone. Check its walls again.`] : twice;
}

/** Said where a shower floor has a baseboard switched on. */
export const SHOWER_BASE = 'A shower floor has no baseboard: its walls are tiled to the floor. Lay them as a wall run.';

// ─── Saved ────────────────────────────────────────────────────────────────────

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isEdge = (v: unknown): v is number => Number.isInteger(v) && num(v, 0, 10000);
const isRef = (v: unknown): v is WallRef => obj(v) && typeof v.id === 'string' && obj(v.near) && num(v.near.x, -1e6, 1e6) && num(v.near.y, -1e6, 1e6);

/** A stored baseboard is outside input: malformed, the room opens without it. `inPlan`: its walls are references. */
export function parseBaseboard(raw: unknown, inPlan: true): Baseboard<WallRef> | null;
export function parseBaseboard(raw: unknown, inPlan: false): Baseboard | null;
export function parseBaseboard(raw: unknown, inPlan: boolean): AnyBaseboard | null {
  if (!obj(raw) || typeof raw.on !== 'boolean' || !num(raw.height, 10, 1000)) return null;
  if (!['floor', 'own'].includes(raw.source as string) || !['mitre', 'butt'].includes(raw.corner as string)) return null;
  const t = raw.tile;
  const tile = obj(t) && num(t.width, 20, 3000) && num(t.height, 10, 1000) ? { width: t.width, height: t.height } : null;
  if (raw.source === 'own' && !tile) return null;
  const isWall = (v: unknown): v is Wall => (inPlan ? isRef(v) : isEdge(v));
  const wall = (v: Wall): Wall => (typeof v === 'number' ? v : { id: v.id, near: { x: v.near.x, y: v.near.y } });
  const skip = Array.isArray(raw.skip) ? raw.skip.filter(isWall).map(wall) : [];
  const openings = (Array.isArray(raw.openings) ? raw.openings : []).flatMap((g): BaseGap<Wall>[] =>
    obj(g) && isWall(g.wall) && num(g.width, 1, 100000) ? [{ wall: wall(g.wall), width: g.width, ...(num(g.at, 0, 100000) ? { at: g.at } : {}) }] : []
  );
  return {
    on: raw.on,
    height: raw.height,
    source: raw.source,
    ...(tile ? { tile } : {}),
    corner: raw.corner,
    ...(raw.cutEdges === true ? { cutEdges: true } : {}),
    ...(raw.islands === true ? { islands: true } : {}),
    ...(skip.length ? { skip } : {}),
    ...(openings.length ? { openings } : {}),
  } as AnyBaseboard;
}
