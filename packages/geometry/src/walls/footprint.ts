/**
 * 039 — the floor under a bench. A bench on a wall that is linked to the plan
 * (014) stands on that room's floor, so its footprint is not tiled. A run with
 * no link says nothing about which floor it goes with: nothing comes off.
 */
import polygonClipping, { type MultiPolygon, type Pair } from 'polygon-clipping';
import type { DerivedRoom, Plan, Polygon, Vec2, WallRun } from '../types';
import type { DerivedFloors } from '../plan/derive';
import { polygonArea } from '../utils/math';
import { planBenches } from './bench-plan';
import { planFace, resolveRun } from './plan';

/** Less than this is rounding, or no floor at all, mm² */
const MIN_AREA = 100;

const ring = (p: Polygon): Pair[] => p.vertices.map((v) => [v.x, v.y]);
const polygon = (r: Pair[]): Polygon => ({ vertices: r.slice(0, -1).map(([x, y]) => ({ x, y })) });

/** The benches on a room's floor, plan space: inside what is tiled, clear of its other cut-outs and of each other. */
function footprints(room: DerivedRoom, rects: { start: Vec2; along: Vec2; into: Vec2; width: number; depth: number }[]): Polygon[] {
  if (!room.tileBoundary) return [];
  const out: Polygon[] = [];
  let taken = room.holes.map((h): MultiPolygon => [[ring(h)]]);
  let left = polygonArea(room.tileBoundary) - room.holes.reduce((a, h) => a + polygonArea(h), 0);
  for (const r of rects) {
    // Without its inner rings a piece round a column would count the column twice: cut there instead.
    const part = (from: number, to: number, depth: number): Polygon[] => {
      const at = (x: number, y: number): Pair => [r.start.x + r.along.x * x + r.into.x * y, r.start.y + r.along.y * x + r.into.y * y];
      const inside = polygonClipping.intersection([[at(from, 0), at(to, 0), at(to, r.depth), at(from, r.depth)]], [ring(room.tileBoundary!)]);
      const laid = taken.length && inside.length ? polygonClipping.difference(inside, ...taken) : inside;
      const column = laid.find((p) => p.length > 1)?.[1];
      if (column && depth < 8) {
        const xs = column.map(([x, y]) => (x - r.start.x) * r.along.x + (y - r.start.y) * r.along.y);
        const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
        return [...part(from, mid, depth + 1), ...part(mid, to, depth + 1)];
      }
      return laid.map((p) => polygon(p[0])).filter((p) => polygonArea(p) > MIN_AREA);
    };
    const pieces = part(0, r.width, 0);
    const area = pieces.reduce((a, p) => a + polygonArea(p), 0);
    // A floor that is all bench is not a floor: leave it be.
    if (!pieces.length || left - area < MIN_AREA) continue;
    left -= area;
    out.push(...pieces);
    taken = [...taken, ...pieces.map((p): MultiPolygon => [[ring(p)]])];
  }
  return out;
}

/**
 * The plan's floors with the benches of its linked wall runs on them. The very
 * same object when nothing about the benches changed.
 */
export function withBenches(derived: DerivedFloors, plan: Plan, runs: WallRun[]): DerivedFloors {
  const rects = new Map<string, Parameters<typeof footprints>[1]>();
  for (const stored of runs) {
    if (!stored.panels.some((p) => p.bench?.on)) continue;
    const { run } = resolveRun(stored, plan, derived);
    for (const b of planBenches(run).benches) {
      const source = run.panels.find((p) => p.id === b.panelId)?.source;
      const face = source && planFace(derived, source.wallId, source.roomId);
      if (!source || !face) continue;
      const start = { x: face.start.x + face.along.x * b.box.x, y: face.start.y + face.along.y * b.box.x };
      // Facing the wall, right is `out` turned (−y, x): the room is the other way from `out`.
      const into = { x: -face.along.y, y: face.along.x };
      rects.set(source.roomId, [...(rects.get(source.roomId) ?? []), { start, along: face.along, into, width: b.box.width, depth: b.depth }]);
    }
  }
  let rooms: Map<string, DerivedRoom> | null = null;
  for (const [id, room] of derived.rooms) {
    const list = rects.get(id);
    const benches = list ? footprints(room, list) : [];
    if (JSON.stringify(benches) === JSON.stringify(room.benches ?? [])) continue;
    const { benches: _was, ...rest } = room;
    rooms ??= new Map(derived.rooms);
    rooms.set(id, benches.length ? { ...rest, benches } : rest);
  }
  return rooms ? { ...derived, rooms } : derived;
}
