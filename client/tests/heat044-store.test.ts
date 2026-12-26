import type { HeatSpec } from '@tileflow/geometry';
import { heatPlan } from '@tileflow/geometry';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { memoryKV, setStorage } from '../src/offline/localProject';
import { parseFile, toFile } from '../src/offline/projectFile';
import { forgetPage, startProjects } from '../src/offline/projects';
import { floorUntouched } from '../src/store/floorCount';
import { parseHeat, withHeat } from '../src/store/heat';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { FT, IN, L_ROOM, reset, s, twoRooms } from './helpers041';

// 044 — the heating is kept with its room: edited, undone, saved and brought back.
const vanity = { kind: 'vanity' as const, x: 4 * FT, y: 0, width: 48 * IN, height: 21 * IN };
const undo = () => s().undoShape();
const redo = () => s().redoShape();
const near = (a: HeatSpec | undefined, b: HeatSpec) => {
  expect({ ...a, keepOuts: [] }).toEqual({ ...b, keepOuts: [] });
  a!.keepOuts!.forEach((k, i) => (['x', 'y', 'width', 'height'] as const).forEach((f) => expect(k[f]).toBeCloseTo(b.keepOuts![i][f], 6)));
};

beforeEach(async () => {
  vi.stubGlobal('navigator', { onLine: true });
  reset();
  forgetPage();
  setStorage(memoryKV());
  await startProjects();
});
afterEach(() => vi.unstubAllGlobals());

describe('the edit', () => {
  it('a single room and a plan room, each a step to undo and redo', () => {
    for (const inPlan of [false, true]) {
      reset();
      if (inPlan) twoRooms();
      s().setHeat({ keepOuts: [vanity] });
      expect(s().room.heat).toMatchObject({ on: true, system: 'cable-schluter', volts: 120 });
      near(s().room.heat, { on: true, system: 'cable-schluter', volts: 120, keepOuts: [vanity] });
      s().setHeat({ system: 'mesh-nuheat' });
      expect(s().room.heat!.system).toBe('mesh-nuheat');
      undo();
      expect(s().room.heat!.system).toBe('cable-schluter');
      undo();
      expect(s().room.heat).toBeUndefined();
      redo();
      near(s().room.heat, { on: true, system: 'cable-schluter', volts: 120, keepOuts: [vanity] });
    }
  });
  it('a plan keeps the keep-outs in its own space, and only in the room they are in', () => {
    twoRooms();
    s().setHeat({ keepOuts: [vanity] });
    const [a, b] = s().plan!.rooms;
    const o = s().roomOrigins[a.id];
    expect(o.x).toBeGreaterThan(1900);
    expect(a.heat!.keepOuts![0].x).toBeCloseTo(vanity.x + o.x, 6);
    expect(b.heat).toBeUndefined();
    s().setActiveRoom(b.id);
    expect(s().room.heat).toBeUndefined();
  });
  it('agrees with itself: no 240 V mesh, no spacing the membrane does not have', () => {
    const h: HeatSpec = { on: true, system: 'cable-warmup', volts: 240, spacing: '4' };
    expect(withHeat(h, { system: 'mesh-nuheat' })).toEqual({ on: true, system: 'mesh-nuheat', volts: 120 });
    expect(withHeat(h, { system: 'cable-schluter' })).toEqual({ on: true, system: 'cable-schluter', volts: 240 });
    expect(withHeat({ ...h, one: true, keepOuts: [vanity] }, { one: false, keepOuts: [], on: false })).toEqual({ ...h, on: false });
  });
  it('a floor with heating is no longer the one the app opened with', () => {
    expect(floorUntouched(s())).toBe(true);
    s().setHeat({});
    expect(floorUntouched(s())).toBe(false);
  });
});

describe('kept through', () => {
  const zoneOf = () => heatPlan(s().room)!.zone.areaMm2;
  it('making the single room a floor plan', () => {
    store.setState({ room: L_ROOM });
    s().setHeat({ system: 'cable-warmup', keepOuts: [vanity] });
    const before = zoneOf();
    s().convertToPlan();
    near(s().room.heat, { on: true, system: 'cable-warmup', volts: 120, keepOuts: [vanity] });
    expect(zoneOf()).toBeCloseTo(before, 0);
    undo();
    expect(s().plan).toBeNull();
    expect(s().room.heat!.keepOuts).toEqual([vanity]);
  });
  it('a corner dragged out past the left: the keep-out stays where it is on the floor', () => {
    store.setState({ room: L_ROOM });
    s().setHeat({ keepOuts: [vanity] });
    s().moveShapeVertex(0, 0, { x: -FT, y: -2 * FT });
    expect(s().room.heat!.keepOuts![0]).toMatchObject({ x: 5 * FT, y: 2 * FT });
    s().resetToRect();
    expect(s().room.heat!.keepOuts).toHaveLength(1);
  });
  it('a wall of the plan moved', () => {
    twoRooms();
    s().setHeat({ keepOuts: [vanity] });
    const p = s().plan!;
    const at = s().room.heat!.keepOuts![0].x + s().roomOrigins[p.rooms[0].id].x;
    const x = (id: string) => p.nodes.find((n) => n.id === id)!.position.x;
    const left = p.walls.find((w) => x(w.a) < 2001 && x(w.b) < 2001)!;
    s().setPlanWallLengthMM(p.walls.find((w) => w.a === left.a || w.b === left.a)!.id, 9 * FT, 'face' as never);
    expect(s().room.heat!.keepOuts![0].x + s().roomOrigins[p.rooms[0].id].x).toBeCloseTo(at, 3);
  });
  it('a shower put in and taken out', () => {
    s().setHeat({ keepOuts: [vanity] });
    s().makeShowerFloor();
    expect(s().room.heat).toBeDefined();
    s().setShower(null);
    expect(s().room.heat!.keepOuts).toEqual([vanity]);
  });
});

describe('saved', () => {
  const full: HeatSpec = { on: true, system: 'cable-warmup', volts: 240, spacing: '3-4', clearance: 100, keepOuts: [vanity, { ...vanity, kind: 'other', x: -5 }], shower: true, one: true, spare: true, sizes: [{ areaMm2: 1e6, watts: 150 }] };
  const there = async () => {
    const payload = projectPayload();
    const r = await parseFile(toFile(payload));
    expect(r.ok ? '' : r.message).toBe('');
    expect(r.ok && r.payload).toEqual(JSON.parse(JSON.stringify(payload)));
    return { id: 'p', ...(r.ok ? r.payload : payload) } as never;
  };
  it('in one room and in a plan, by file and back in the store', async () => {
    for (const inPlan of [false, true]) {
      reset();
      if (inPlan) twoRooms();
      s().setHeat(full);
      const was = s().room.heat!;
      const dto = await there();
      reset();
      expect(applyProject(dto)).toMatchObject({ ok: true });
      near(s().room.heat, was);
    }
  });
  it('off is kept, with its keep-outs; never used is not there at all', async () => {
    expect(projectPayload().mix).toBeNull();
    s().setHeat({ on: false, keepOuts: [vanity] });
    applyProject(await there());
    expect(s().room.heat).toMatchObject({ on: false, keepOuts: [vanity] });
  });
  it('is not left on the next project opened', async () => {
    const plain = await there();
    s().setHeat(full);
    applyProject(plain);
    expect(s().room.heat).toBeUndefined();
  });
  it('is checked when it comes in', () => {
    expect(parseHeat(full)).toEqual(full);
    for (const bad of [null, [], {}, { ...full, system: 'water' }, { ...full, volts: 208 }, { ...full, system: 'mesh-nuheat' }, { ...full, on: 'yes' }]) expect(parseHeat(bad)).toBeNull();
    expect(parseHeat({ ...full, keepOuts: [vanity, { ...vanity, width: NaN }, 7], spacing: '9', x: 1 })).toEqual((({ spacing: _s, ...r }) => ({ ...r, keepOuts: [vanity] }))(full));
  });
});
