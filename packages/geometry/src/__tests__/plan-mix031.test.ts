import { describe, it, expect } from 'vitest';
import type { AlignmentMode, LayoutResult, Plan, Room, RoomMix, TileConfig } from '../types';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import { computeLayout, optimize } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { cutPieces } from '../cuts';
import { withMix } from '../mix';
import { deriveFloors } from '../plan/derive';
import { planFromRoom, toLayoutRoom, moveMix } from '../plan/adapter';
import { groupFrame, optimizeGroup } from '../plan/group';
import { polygonArea } from '../utils/math';
import { planFloorScene, singleRoomScene } from '../scene3d/floor';
import { IN, FT } from './plan-fixtures';

const W = DEFAULT_OPTIMIZATION_CONFIG.weights;
const g = IN / 8;
const tile: TileConfig = { width: 12 * IN, height: 12 * IN, grout: g, pattern: 'grid' };
const band = { width: 6 * IN, height: 3 * IN, rows: 1, corners: 'mitre' as const };
const border: RoomMix = { border: { ...band, inset: 0 } };
const rug: RoomMix = {
  inlay: { x: 2.5 * FT, y: 3 * FT, width: 3 * FT, height: 4 * FT, tile: { width: 8 * IN, height: 8 * IN, pattern: 'grid' }, alignment: 'center-tile', frame: { ...band, height: 2 * IN } } as RoomMix['inlay'],
};
const both: RoomMix = { ...border, ...rug };
const bath = (mix?: RoomMix, extra: Partial<Room> = {}): Room => ({ width: 8 * FT, height: 10 * FT, ...(mix ? { mix } : {}), ...extra });
const settings = (alignment: AlignmentMode = 'optimize') => ({ tileConfig: tile, alignment, weights: W });

/** The worker's own steps. */
function lay(room: Room, alignment: AlignmentMode = 'optimize'): LayoutResult {
  const o = alignment === 'optimize' ? { offsetX: 0, offsetY: 0 } : computeAlignmentOffset(room, tile, alignment);
  const l = alignment === 'optimize' ? optimize(room, tile, DEFAULT_OPTIMIZATION_CONFIG).bestLayout : computeLayout(room, tile, o.offsetX, o.offsetY, W);
  return withMix(l, room, tile);
}
const cuts = (l: LayoutResult) => cutPieces(l, tile).map((c) => `${c.width.toFixed(1)}x${c.height.toFixed(1)}`).sort();
const summary = (l: LayoutResult) => ({
  field: [l.fullTileCount, l.cutTileCount],
  cuts: cuts(l),
  regions: (l.regions ?? []).map((r) => [r.id, r.result.fullTileCount, r.result.cutTileCount, Math.round(r.result.roomArea)]),
});
function derivedRoom(plan: Plan, i = 0) {
  const d = deriveFloors(plan).rooms.get(plan.rooms[i].id)!;
  return { d, lr: toLayoutRoom(d, plan.rooms[i])! };
}
function shift(plan: Plan, dx: number, dy: number): Plan {
  const mv = (p: { x: number; y: number }) => ({ x: p.x + dx, y: p.y + dy });
  return {
    ...plan,
    nodes: plan.nodes.map((n) => ({ ...n, position: mv(n.position) })),
    rooms: plan.rooms.map((r) => ({ ...r, seed: mv(r.seed), ...(r.mix ? { mix: moveMix(r.mix, dx, dy) } : {}) })),
  };
}
const withDoor = (plan: Plan, wall: number, center = 3 * FT): Plan => ({
  ...plan,
  openings: [{ id: 'o1', wallId: plan.walls[wall].id, center, kind: 'door', roughWidth: 32 * IN, roughHeight: 82 * IN, sillHeight: 0, floorTransition: 'centerline' } as Plan['openings'][number]],
});

describe('031 border and rug on a plan room', () => {
  for (const [name, mix] of [['border', border], ['rug', rug], ['both', both]] as const) {
    for (const alignment of ['optimize', 'center-tile'] as const) {
      it(`${name}, ${alignment}: the same as the single room, also away from the origin`, () => {
        const single = summary(lay(bath(mix), alignment));
        const plan = planFromRoom(bath(mix), settings(alignment));
        expect(summary(lay(derivedRoom(plan).lr.room, alignment))).toEqual(single);
        const far = derivedRoom(shift(plan, 5000, -3000)).lr;
        expect(far.origin).toEqual({ x: 5000, y: -3000 });
        expect(summary(lay(far.room, alignment))).toEqual(single);
      });
    }
  }

  it('a room without a mix gives the same Room as before, even with a doorway', () => {
    const plan = withDoor(planFromRoom(bath(), settings()), 0);
    expect(Object.keys(derivedRoom(plan).lr.room).sort()).toEqual(['height', 'shape', 'width']);
  });

  it('a rug stays where it is when the left wall moves', () => {
    const plan = planFromRoom(bath(rug), settings());
    const moved: Plan = { ...plan, nodes: plan.nodes.map((n) => (n.position.x === 0 ? { ...n, position: { x: -300, y: n.position.y } } : n)) };
    const { lr } = derivedRoom(moved);
    expect(lr.origin.x).toBeCloseTo(-300, 6);
    expect(lr.room.mix!.inlay!.x + lr.origin.x).toBeCloseTo(rug.inlay!.x, 6);
  });

  it('a border runs straight across a doorway; the field fills the doorway with a joint between', () => {
    const plain = derivedRoom(planFromRoom(bath(border), settings())).lr.room;
    const { lr } = derivedRoom(withDoor(planFromRoom(bath(border), settings()), 0));
    expect(lr.room.wallLine).toBeDefined();
    const a = lay(plain, 'center-tile');
    const b = lay(lr.room, 'center-tile');
    expect(b.regions![0].result.roomArea).toBeCloseTo(a.regions![0].result.roomArea, 3);
    expect(b.regions![0].result.tiles.length).toBe(a.regions![0].result.tiles.length);
    // The doorway strip: rough width × half the wall, less the joint against the border.
    const strip = polygonArea(lr.room.shape!.boundary) - polygonArea(lr.room.wallLine!);
    expect(strip).toBeGreaterThan(0);
    expect(b.roomArea - a.roomArea).toBeCloseTo(strip - 32 * IN * g, 0);
    expect(b.floorArea!).toBeCloseTo(a.floorArea! + strip, 0);
  });

  it('a border too big for the room is left out, and the field covers the floor', () => {
    const small = { ...bath({ border: { ...band, inset: 5 * FT } }) };
    const l = lay(derivedRoom(planFromRoom(small, settings())).lr.room);
    expect(l.regions).toEqual([]);
    expect(l.roomArea).toBeCloseTo(8 * 10 * FT * FT, 0);
  });

  it('in a pattern group the field keeps clear of the border, on the shared lattice', () => {
    const plan = planFromRoom(bath(border), settings());
    const group = { id: 'g', roomIds: [plan.rooms[0].id], tileConfig: tile, alignment: 'center-tile' as const, weights: W };
    plan.rooms[0] = { ...plan.rooms[0], groupId: 'g' };
    const derived = deriveFloors(plan).rooms;
    const m = toLayoutRoom(derived.get(plan.rooms[0].id)!, plan.rooms[0])!;
    const res = optimizeGroup([m], tile, DEFAULT_OPTIMIZATION_CONFIG, 'center-tile', groupFrame(plan, group, derived)!);
    expect(summary(withMix(res.layouts[0], m.room, tile))).toEqual(summary(lay(bath(border), 'center-tile')));
  });

  it('conversion keeps the set-out anchor', () => {
    const room = bath(undefined, { anchor: { kind: 'point', at: { x: 700, y: 900 } } });
    const plan = planFromRoom(room, settings('center-grout'));
    expect(plan.rooms[0].anchor).toEqual(room.anchor);
    expect(cuts(lay(derivedRoom(plan).lr.room, 'center-grout'))).toEqual(cuts(lay(room, 'center-grout')));
  });
});

describe('031 in 3D', () => {
  it('a plan scene has the border and rug where the single room has them, moved to the room', () => {
    const plan = shift(planFromRoom(bath(both), settings('center-tile')), 5000, -3000);
    const derived = deriveFloors(plan);
    const id = plan.rooms[0].id;
    const lr = toLayoutRoom(derived.rooms.get(id)!, plan.rooms[0])!;
    const layout = lay(lr.room, 'center-tile');
    const s = planFloorScene(plan, derived, { [id]: layout }, { [id]: lr.origin }, [id]);
    const one = singleRoomScene(bath(both), lay(bath(both), 'center-tile'), tile, { alignment: 'center-tile', weights: W });
    expect(s.rooms.map((r) => r.key)).toEqual([id, `${id}:border`, `${id}:inlay`, `${id}:frame`]);
    expect(s.rooms.map((r) => r.tiles.tiles.length)).toEqual(one.rooms.map((r) => r.tiles.tiles.length));
    const xs = Object.values(s.rooms[1].tiles.faces).flatMap((b) => Array.from(b.positions).filter((_, i) => i % 3 === 0));
    expect(Math.min(...xs)).toBeCloseTo(5000, 1);
    expect(s.presets.length).toBe(3);
  });

  it('a sloped plan room: tiles and grout rise from the drain at the room’s own place', () => {
    const plan = shift(planFromRoom(bath(), settings('center-tile')), 5000, -3000);
    const derived = deriveFloors(plan);
    const id = plan.rooms[0].id;
    const lr = toLayoutRoom(derived.rooms.get(id)!, plan.rooms[0])!;
    const sq = { vertices: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }] };
    const s = planFloorScene(plan, derived, { [id]: lay(lr.room, 'center-tile') }, { [id]: lr.origin }, [id], {
      slopes: { [id]: { heightAt: (p) => p.x / 100, planes: [sq] } },
    });
    const p = Array.from(s.rooms[0].grout.positions);
    for (let i = 0; i < p.length; i += 3) expect(p[i + 1]).toBeCloseTo(6.5 + (p[i] - 5000) / 100, 3);
  });
});
