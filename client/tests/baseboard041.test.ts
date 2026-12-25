import { writeFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Baseboard } from '@tileflow/geometry';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { activeBaseboard, defaultBaseboard, tiledWalls } from '../src/store/baseboard';
import { nextGesture } from '../src/store/history';
import { roomFeatureNotes } from '../src/store/planFeatures';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { BEFORE, everything, IN, L_ROOM, layAll, reset, s, setUp, twoRooms } from './helpers041';
import before from './fixtures/before041.json';

// 041 — a row of tile along the bottom of a room's walls.

afterAll(reset);

describe('a floor without a baseboard is what it was (written down at dacaddb, before 041)', () => {
  const now = (name: string) => (setUp(name), everything());
  if (process.env.WRITE_041) writeFileSync(new URL('./fixtures/before041.json', import.meta.url), `${JSON.stringify(Object.fromEntries(Object.keys(BEFORE).map((n) => [n, now(n)])), null, 1)}\n`);
  it.each(Object.keys(BEFORE))('%s', (name) => {
    expect(now(name)).toEqual((before as Record<string, unknown>)[name]);
  });
});

const BASE: Baseboard = { on: true, height: 4 * IN, source: 'floor', corner: 'mitre' };
const OWN: Baseboard = { ...BASE, source: 'own', tile: { width: 12 * IN, height: 3 * IN } };
const saved = () => JSON.parse(JSON.stringify(projectPayload()));

describe('in the store', () => {
  beforeEach(() => reset());

  it('is laid with the single room, one undo step an edit', () => {
    s().setBaseboard(BASE);
    layAll();
    expect(s().layout!.base!.walls).toHaveLength(4);
    nextGesture();
    s().setBaseboard({ ...BASE, skip: [0] });
    expect(layoutRoom(s()).base!.rings[0].edges[0].skip).toBe(true);
    s().undoShape();
    expect(s().baseboard).toEqual(BASE);
    s().undoShape();
    expect(s().baseboard).toBeNull();
    expect(layoutRoom(s())).toBe(s().room);
    s().redoShape();
    expect(s().baseboard).toEqual(BASE);
  });

  it('keeps its walls when a corner goes, and says so when one was left out', () => {
    store.setState({ room: L_ROOM });
    s().setBaseboard({ ...BASE, skip: [0, 5] });
    s().deleteShapeVertex(0, 2);
    expect(s().baseboard!.skip).toEqual([0, 4]);
    expect(s().baseNotice).toBeNull();
    s().undoShape();
    expect(s().baseboard!.skip).toEqual([0, 5]);
    s().setBaseboard({ ...BASE, skip: [1] });
    s().deleteShapeVertex(0, 2);
    expect(s().baseboard!.skip).toBeUndefined();
    expect(s().baseNotice).toMatch(/Check the baseboard/);
    s().undoShape();
    expect([s().baseboard!.skip, s().baseNotice]).toEqual([[1], null]);
  });

  it('goes with the room into a floor plan and back by undo; each room has its own', () => {
    s().setBaseboard({ ...OWN, skip: [1], openings: [{ wall: 0, width: 800 }] });
    layAll();
    const before = s().layout!.base!;
    s().convertToPlan();
    layAll();
    expect(s().layout!.base!.length).toBeCloseTo(before.length, 6);
    expect(s().layout!.base!.result.cutTileCount).toBe(before.result.cutTileCount);
    expect(saved().mix).toBeNull();
    s().undoShape();
    expect(s().plan).toBeNull();
    expect(s().baseboard!.skip).toEqual([1]);
    twoRooms();
    s().setBaseboard(OWN);
    expect(s().plan!.rooms.map((r) => !!r.baseboard)).toEqual([true, false]);
    s().setActiveRoom(s().plan!.rooms[1].id);
    expect([activeBaseboard(s()), s().room.base]).toEqual([null, undefined]);
  });

  it('a new project has none', () => {
    s().setBaseboard(BASE);
    s().loadTemplate('l-kitchen');
    expect(s().baseboard).toBeNull();
    s().setBaseboard(BASE);
    expect(applyProject({ ...saved(), mix: null, id: null } as never).ok).toBe(true);
    expect(s().baseboard).toBeNull();
  });

  it('finds the walls a wall run tiles already, to leave out first', () => {
    twoRooms();
    const room = s().plan!.rooms[0].id;
    s().setBaseboard(OWN);
    const base = () => s().derived!.rooms.get(room)!.base;
    expect(tiledWalls(room, base(), s().wallRuns)).toEqual([]);
    const edge = base()!.rings[0].edges[0];
    s().addRunFromPlan(room, [edge.ref!.id]);
    const skip = tiledWalls(room, base(), s().wallRuns);
    expect(skip).toEqual([edge.ref]);
    s().setBaseboard({ ...OWN, skip });
    expect(base()!.rings[0].edges.map((e) => !!e.skip)).toEqual([true, false, false, false]);
  });

  it('says when a plan’s left-out wall is gone', () => {
    twoRooms();
    s().setBaseboard(OWN);
    const room = s().plan!.rooms[0];
    s().setBaseboard({ ...OWN, skip: [{ id: 'gone', near: { x: -5000, y: 0 } }] });
    expect(roomFeatureNotes(s().plan!, s().derived, s().plan!.rooms[0]).join()).toMatch(/Baseboard: a wall/);
    expect(s().room.base).not.toHaveProperty('lost');
    s().setBaseboard(OWN);
    expect(roomFeatureNotes(s().plan!, s().derived, s().plan!.rooms.find((r) => r.id === room.id)!)).toEqual([]);
  });

  it('starts as strips of the floor tile, or in its own where it gives none', () => {
    const tile = { width: 12 * IN, height: 12 * IN, grout: 3, pattern: 'grid' as const };
    expect(defaultBaseboard(tile, 'imperial')).toMatchObject({ source: 'floor', height: 4 * IN });
    expect(defaultBaseboard({ ...tile, pattern: 'hexagon' }, 'metric')).toMatchObject({ source: 'own', tile: { width: 300, height: 75 } });
    expect(defaultBaseboard({ ...tile, width: 50, height: 50 }, 'metric').source).toBe('own');
  });
});
