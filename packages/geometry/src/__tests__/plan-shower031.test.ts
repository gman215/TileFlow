import { describe, it, expect } from 'vitest';
import type { AlignmentMode, Plan, Room, ShowerFloor, TileConfig } from '../types';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import { computeLayout } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { cutPieces } from '../cuts';
import { showerSlope, splitShowerLayout, tileSuitability, movementJoints } from '../index';
import { deriveFloors } from '../plan/derive';
import { planFromRoom, toLayoutRoom } from '../plan/adapter';
import { addWallChain, deleteWall, moveWallParallel } from '../plan/edit';
import { lostShowerWalls, refreshShowerWalls, resolveWallRef } from '../plan/shower';
import { IN, FT } from './plan-fixtures';

const W = DEFAULT_OPTIMIZATION_CONFIG.weights;
const tile: TileConfig = { width: 6 * IN, height: 6 * IN, grout: IN / 8, pattern: 'grid' };
const settings = { tileConfig: tile, alignment: 'center-tile' as AlignmentMode, weights: W };
const at = { x: 24 * IN, y: 17 * IN };
const centre: ShowerFloor = { drain: { kind: 'centre', at, size: 4 * IN, setOut: 'joint' }, slope: 1 / 48, curb: { wall: 2, height: 4 * IN } };
const linear: ShowerFloor = { drain: { kind: 'linear', wall: 0, offset: 3 * IN, length: 40 * IN, width: 3 * IN }, slope: 1 / 48, curb: { wall: 2, height: 4 * IN } };
const pan = (shower: ShowerFloor): Room => ({ width: 60 * IN, height: 36 * IN, shower, anchor: { kind: 'point', at } });

function summary(room: Room) {
  const o = computeAlignmentOffset(room, tile, 'center-tile');
  const l = computeLayout(room, tile, o.offsetX, o.offsetY, W);
  const s = showerSlope(room)!;
  const split = splitShowerLayout(l, s, true);
  const v = s.outline.vertices;
  const mid = (i: number) => [(v[i].x + v[(i + 1) % v.length].x) / 2, (v[i].y + v[(i + 1) % v.length].y) / 2].map(Math.round);
  return {
    count: [l.fullTileCount, l.cutTileCount],
    cuts: cutPieces(split.layout, tile).map((c) => `${c.width.toFixed(1)}x${c.height.toFixed(1)}`).sort(),
    rise: s.rise.toFixed(6),
    volume: Math.round(s.volume),
    curb: s.curb && { at: mid(s.curb.wall), above: s.curb.aboveDrain.toFixed(4) },
    flags: s.flags.map((f) => f.kind),
    fit: tileSuitability(s, tile).fit,
    joints: movementJoints(room, l, tile, 'wet').length.perimeter.toFixed(3),
  };
}
const derive = (plan: Plan) => deriveFloors(plan).rooms;
const layoutRoomOf = (plan: Plan) => toLayoutRoom(derive(plan).get(plan.rooms[0].id)!, plan.rooms[0])!;
/** What the store does after an edit. */
const refreshed = (plan: Plan) => refreshShowerWalls(plan, derive(plan));
const curbMiddle = (plan: Plan) => {
  const lr = layoutRoomOf(plan);
  const s = showerSlope(lr.room)!;
  if (!s.curb) return null;
  const v = s.outline.vertices;
  const [a, b] = [v[s.curb.wall], v[(s.curb.wall + 1) % v.length]];
  return { x: (a.x + b.x) / 2 + lr.origin.x, y: (a.y + b.y) / 2 + lr.origin.y };
};
const style = { assemblyId: 'interior-2x4', locationLine: 'centerline' as const };

describe('031 shower on a plan room', () => {
  for (const [name, sh] of [['centre drain', centre], ['linear drain', linear]] as const) {
    it(`${name}: tiles, cuts, slope, curb and joints as the single room`, () => {
      expect(summary(layoutRoomOf(planFromRoom(pan(sh), settings)).room)).toEqual(summary(pan(sh)));
    });
  }

  it('stays put when the plan is away from the origin and the left wall moves', () => {
    const plan = planFromRoom(pan(centre), settings);
    const left = plan.walls[3].id;
    const moved = refreshed(moveWallParallel(plan, left, { x: -200, y: 0 }));
    const lr = layoutRoomOf(moved);
    expect(lr.origin.x).toBeCloseTo(-200, 6);
    const d = lr.room.shower!.drain as { at: { x: number } };
    expect(d.at.x + lr.origin.x).toBeCloseTo(at.x, 6);
    expect((lr.room.shape!.anchor as { at: { x: number } }).at.x).toBeCloseTo(d.at.x, 6);
  });

  it('the curb follows its wall', () => {
    const plan = planFromRoom(pan(centre), settings);
    const moved = refreshed(moveWallParallel(plan, plan.walls[2].id, { x: 0, y: 150 }));
    expect(curbMiddle(moved)!.y).toBeCloseTo(36 * IN + 150, 3);
    expect(moved.rooms[0].shower!.curb!.wall!.near.y).toBeCloseTo(36 * IN + 150, 3);
    // Nothing to refresh: the same plan object.
    expect(refreshed(moved)).toBe(moved);
  });

  it('a partition outside splits the curb wall: the curb stays on the whole edge', () => {
    const plan = planFromRoom(pan(centre), settings);
    for (const x of [12 * IN, 50 * IN]) {
      const y = 36 * IN;
      const split = addWallChain(plan, [{ x, y }, { x, y: y + 4 * FT }], style);
      expect(split.walls.length).toBe(plan.walls.length + 2);
      expect(lostShowerWalls(derive(split).get(plan.rooms[0].id), split.rooms[0])).toEqual([]);
      const mid = curbMiddle(refreshed(split))!;
      expect(mid.x).toBeCloseTo(30 * IN, 1);
      expect(mid.y).toBeCloseTo(y, 1);
      // …and stays when the partition goes and the halves merge again.
      const part = split.walls[split.walls.length - 1].id;
      expect(curbMiddle(refreshed(deleteWall(refreshed(split), part)))!.x).toBeCloseTo(30 * IN, 1);
    }
  });

  it('a partition across the room: the half with the drain keeps a curb on that wall, or flags it — never another wall', () => {
    const plan = planFromRoom(pan(centre), settings);
    for (const x of [35 * IN, 45 * IN]) {
      const cut = addWallChain(plan, [{ x, y: 0 }, { x, y: 36 * IN }], style);
      const m = curbMiddle(refreshed(cut));
      if (m) expect(m.y).toBeCloseTo(36 * IN, 1);
      else expect(showerSlope(layoutRoomOf(cut).room)!.flags.map((f) => f.kind)).toContain('bad-wall');
    }
  });

  it('a wall that is gone is flagged, not moved and not curbless', () => {
    for (const sh of [centre, linear]) {
      const plan = planFromRoom(pan(sh), settings);
      // Two feet further down: a new wall; then the curb's own wall is deleted.
      const y = 60 * IN;
      let next = addWallChain(plan, [{ x: 0, y: 36 * IN }, { x: 0, y }, { x: 60 * IN, y }, { x: 60 * IN, y: 36 * IN }], style);
      next = refreshed(next);
      next = refreshed(deleteWall(next, plan.walls[2].id));
      const d = derive(next).get(plan.rooms[0].id)!;
      expect(d.status).toBe('ok');
      expect(lostShowerWalls(d, next.rooms[0])).toEqual(['curb']);
      const room = layoutRoomOf(next).room;
      expect(room.shower!.curb!.wall).toBe(room.shape!.boundary.vertices.length);
      const kinds = showerSlope(room)!.flags.map((f) => f.kind);
      expect(kinds).toContain('bad-wall');
      expect(kinds).not.toContain('curbless');
      // The reference is kept, so drawing the wall back (or undo) finds it.
      expect(next.rooms[0].shower!.curb!.wall).toEqual(refreshed(plan).rooms[0].shower!.curb!.wall);
    }
  });

  it('a doorway does not change the pan, on the curb wall or another', () => {
    for (const w of [2, 1]) {
      const plan = planFromRoom(pan(centre), settings);
      plan.openings = [{ id: 'o', wallId: plan.walls[w].id, kind: 'door', center: 18 * IN, roughWidth: 26 * IN, roughHeight: 80 * IN }];
      expect(summary(layoutRoomOf(plan).room)).toEqual(summary(pan(centre)));
    }
  });

  it('in a pattern group the shower is ignored and the doorway is tiled again', () => {
    const plan = planFromRoom(pan(centre), settings);
    plan.rooms[0].groupId = 'g';
    const d = derive(plan).get(plan.rooms[0].id)!;
    expect(d.edgeWallIds).toBeUndefined();
    expect(toLayoutRoom(d, plan.rooms[0])!.room.shower).toBeUndefined();
  });

  it('a lost reference (null) resolves to nothing', () => {
    const plan = planFromRoom(pan({ ...centre, curb: { wall: 9, height: 100 } }), settings);
    expect(plan.rooms[0].shower!.curb!.wall).toBeNull();
    expect(resolveWallRef(derive(plan).get(plan.rooms[0].id)!, null)).toBe(-1);
    expect(showerSlope(layoutRoomOf(plan).room)!.flags.map((f) => f.kind)).toContain('bad-wall');
  });
});
