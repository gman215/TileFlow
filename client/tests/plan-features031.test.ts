import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planToJSON } from './helpers031';
import type { RoomMix, WallRef } from '@tileflow/geometry';
import { activeMix, layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { defaultPlanShower, pickableWalls, roomFeatureNotes } from '../src/store/planFeatures';
import { PlanSchema } from '../../server/src/validation';

// 031 T2, T5 — borders, rugs and showers on plan rooms in the store: undo, save, load, groups.
const IN = 25.4;
const FT = 12 * IN;
const initial = store.getState();
beforeEach(() => store.setState(initial, true));
afterEach(() => store.setState(initial, true));

const border: RoomMix = { border: { width: 6 * IN, height: 3 * IN, rows: 1, inset: 0, corners: 'mitre' } };
const rug: RoomMix = { inlay: { x: 2 * FT, y: 3 * FT, width: 3 * FT, height: 4 * FT, tile: { width: 200, height: 200, pattern: 'grid' }, alignment: 'center-tile' } };
const s = () => store.getState();
const room = (i = 0) => s().plan!.rooms[i];
const active = () => s().plan!.rooms.find((r) => r.id === s().activeRoomId)!;
const derived = (id: string) => s().derived!.rooms.get(id)!;
/** Two 8 × 10 ft rooms side by side, the first at (2000, 1000). */
function twoRooms() {
  s().startEmptyPlan();
  s().addRoomRect({ x: 2000, y: 1000 }, { x: 2000 + 8 * FT, y: 1000 + 10 * FT });
  s().addRoomRect({ x: 2000 + 8 * FT, y: 1000 }, { x: 2000 + 16 * FT, y: 1000 + 10 * FT });
  expect(s().plan!.rooms.length).toBe(2);
  s().setActiveRoom(room(0).id);
}
function addShower() {
  const { plan, activeRoomId, room: r, roomOrigins, system } = s();
  s().setShower(defaultPlanShower(plan!, derived(activeRoomId!), r, roomOrigins[activeRoomId!], system));
}

describe('border and rug', () => {
  it('are set per room, the rug in plan space, one undo step each', () => {
    twoRooms();
    s().setMix(border);
    s().setMix({ ...border, ...rug });
    const o = s().roomOrigins[room(0).id];
    expect(room(0).mix!.inlay!.x).toBeCloseTo(2 * FT + o.x, 6);
    expect(activeMix(s())!.inlay!.x).toBeCloseTo(2 * FT, 6);
    expect(layoutRoom(s()).mix).toEqual(activeMix(s()));
    expect(room(1).mix).toBeUndefined();
    s().setActiveRoom(room(1).id);
    expect(activeMix(s())).toBeNull();
    s().undoShape();
    expect(room(0).mix).toEqual(border);
    s().undoShape();
    expect(room(0).mix).toBeUndefined();
    s().redoShape();
    expect(room(0).mix).toEqual(border);
  });

  it('a room with no floor does not show another room’s border', () => {
    twoRooms();
    s().setMix(border);
    const other = room(1).id;
    // Open room 2 by taking its right wall away.
    const right = s().plan!.walls.find((w) => {
      const at = (id: string) => s().plan!.nodes.find((n) => n.id === id)!.position.x;
      return at(w.a) > 2000 + 15 * FT && at(w.b) > 2000 + 15 * FT;
    })!;
    s().deletePlanWall(right.id);
    s().setActiveRoom(room(0).id);
    expect(s().room.mix).toBeDefined();
    s().setActiveRoom(other);
    expect(derived(other).status).not.toBe('ok');
    expect(s().room.mix).toBeUndefined();
    s().setMix(rug); // nothing to set it on
    expect(active().mix).toBeUndefined();
  });

  it('a border that stops fitting is said on its room', () => {
    twoRooms();
    s().setMix({ border: { ...border.border!, inset: 5 * FT } });
    expect(roomFeatureNotes(s().plan!, s().derived, room(0))[0]).toMatch(/border does not fit.*not laid or counted/);
    expect(roomFeatureNotes(s().plan!, s().derived, room(1))).toEqual([]);
  });
});

describe('conversion', () => {
  it('keeps border, rug, shower and anchor; undo gives the single room back with its border', () => {
    s().makeShowerFloor();
    s().moveDrain({ x: 20 * IN, y: 15 * IN });
    s().setMix(border);
    const before = layoutRoom(s());
    s().convertToPlan();
    expect(room(0).mix).toEqual(border);
    expect(s().room.mix).toEqual(before.mix);
    expect(s().room.shower!.drain).toEqual(before.shower!.drain);
    expect(s().room.shape!.anchor).toEqual(before.anchor);
    expect(room(0).alignment).toBe('center-grout');
    const curb = room(0).shower!.curb!.wall!;
    expect(curb.id).toBe(s().plan!.walls[2].id);
    s().undoShape();
    expect(s().plan).toBeNull();
    expect(layoutRoom(s())).toEqual(before);
  });
});

describe('shower', () => {
  it('adds, moves its drain and anchor together, removes; one undo step each', () => {
    twoRooms();
    addShower();
    const o = s().roomOrigins[room(0).id];
    const d = () => room(0).shower!.drain as { at: { x: number; y: number } };
    expect(room(0).anchor).toEqual({ kind: 'point', at: d().at });
    expect(room(0).alignment).toBe('center-grout');
    // The curb is on the lowest wall when there is no doorway.
    expect(room(0).shower!.curb!.wall!.near.y).toBeGreaterThan(1000 + 9 * FT);
    s().moveDrain({ x: 600, y: 700 });
    expect(d().at.x).toBeCloseTo(600 + o.x, 6);
    expect((room(0).anchor as { at: { y: number } }).at.y).toBeCloseTo(700 + o.y, 6);
    s().setShower(null);
    expect(room(0).shower).toBeUndefined();
    expect(room(0).anchor).toBeUndefined();
    s().undoShape();
    s().undoShape();
    s().undoShape();
    expect(room(0).shower).toBeUndefined();
    expect(room(0).alignment).toBe(room(1).alignment);
  });

  it('the curb starts at the doorway, and the pan stops there', () => {
    twoRooms();
    const walls = pickableWalls(s().plan!, derived(room(0).id));
    const top = walls.find((w) => {
      const v = derived(room(0).id).tileBoundary!.vertices;
      return v[w.edge].y < 1200 && v[(w.edge + 1) % v.length].y < 1200;
    })!;
    expect(s().addOpening(top.id, 'door')).toBe(true);
    const doorways = derived(room(0).id).tileBoundary!.vertices.length;
    addShower();
    expect(room(0).shower!.curb!.wall!.id).toBe(top.id);
    expect(derived(room(0).id).tileBoundary!.vertices.length).toBeLessThan(doorways);
    expect((room(0).shower!.drain as { at: { y: number } }).at.y).toBeCloseTo(1000 + 5 * FT, 0);
  });

  it('a pattern group and a shower refuse each other, with the reason', () => {
    twoRooms();
    addShower();
    s().continuePattern(room(1).id);
    expect(s().plan!.groups).toEqual([]);
    expect(s().planNotice).toMatch(/is a shower/);
    s().setActiveRoom(room(1).id);
    s().continuePattern(room(0).id);
    expect(s().plan!.groups).toEqual([]);
    s().setActiveRoom(room(0).id);
    s().setShower(null);
    s().continuePattern(room(1).id);
    expect(s().plan!.groups.length).toBe(1);
    addShower();
    expect(room(0).shower).toBeUndefined();
    expect(s().planNotice).toMatch(/shared pattern/);
  });

  it('losing the curb’s wall is said once, stays on the room, and keeps the reference through another edit', () => {
    twoRooms();
    addShower();
    const y = 1000 + 10 * FT;
    // A second bay below room 1, then the wall between them (the curb's) goes.
    s().addRoomRect({ x: 2000, y }, { x: 2000 + 8 * FT, y: y + 5 * FT });
    s().setActiveRoom(room(0).id);
    const ref = room(0).shower!.curb!.wall as WallRef;
    s().deletePlanRoom(s().plan!.rooms[2].id);
    s().deletePlanWall(ref.id);
    expect(s().planNotice).toMatch(/curb’s wall is gone/);
    expect(roomFeatureNotes(s().plan!, s().derived, room(0))).toEqual([expect.stringMatching(/Pick its wall again/)]);
    expect(s().room.shower!.curb!.wall).toBe(s().room.shape!.boundary.vertices.length);
    s().setShower({ ...s().room.shower!, slope: 1 / 24 });
    expect(room(0).shower!.curb!.wall).toEqual(ref);
    expect(s().planNotice).toBeNull();
    // It still saves.
    const saved = PlanSchema.safeParse(projectPayload().plan);
    expect(saved.success).toBe(true);
    // Pick a wall again.
    const w = pickableWalls(s().plan!, derived(room(0).id))[0];
    s().setShower({ ...s().room.shower!, curb: { wall: w.edge, height: 100 } });
    expect(room(0).shower!.curb!.wall!.id).toBe(w.id);
    expect(roomFeatureNotes(s().plan!, s().derived, room(0))).toEqual([]);
  });
});

describe('save and load', () => {
  it('payload → server schema → load gives the same rooms', () => {
    twoRooms();
    s().setMix({ ...border, ...rug });
    s().setActiveRoom(room(1).id);
    addShower();
    const p = projectPayload();
    const plan = PlanSchema.parse(planToJSON(p.plan));
    expect(plan.rooms).toEqual(planToJSON(p.plan).rooms);
    const rooms = s().plan!.rooms;
    store.setState(initial, true);
    expect(applyProject({ id: 'p', name: 'Flat', room: p.room, tileConfig: p.tileConfig, plan, walls: null } as Parameters<typeof applyProject>[0]).ok).toBe(true);
    expect(s().plan!.rooms).toEqual(rooms);
  });

  it('a malformed border or shower is dropped, the plan still opens; an old plan is untouched', () => {
    twoRooms();
    const old = planToJSON(s().plan);
    const load = (plan: unknown) => applyProject({ id: 'p', name: 'x', room: null, tileConfig: null, plan, walls: null } as Parameters<typeof applyProject>[0]).ok;
    expect(load(old)).toBe(true);
    expect(planToJSON(s().plan).rooms).toEqual(old.rooms);
    const bad = planToJSON(old);
    bad.rooms[0].mix = { border: { width: -5 } };
    bad.rooms[0].shower = { drain: 'x', slope: 9 };
    bad.rooms[1].shower = { drain: { kind: 'centre', at: { x: 5000, y: 2000 }, size: 100 }, slope: 1 / 48, curb: { wall: null, height: 100 } };
    expect(load(bad)).toBe(true);
    expect(room(0).mix).toBeUndefined();
    expect(room(0).shower).toBeUndefined();
    expect(room(1).shower!.curb).toEqual({ wall: null, height: 100 });
  });
});
