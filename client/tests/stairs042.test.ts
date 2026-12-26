import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { checkProject } from '../src/offline/checkProject';
import { openView } from '../src/offline/lastView';
import { floorLeftOut } from '../src/store/floorCount';
import { designOf, nextGesture } from '../src/store/history';
import { bufferOf, useOrderStore } from '../src/store/orderStore';
import { stairLayout } from '../src/store/stairs';
import { selectAlignment, selectSurface, selectTile } from '../src/store/tileTarget';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { IN, reset, s, twoRooms } from './helpers041';

// 042 — flights of stairs in the store, and kept.

beforeEach(reset);
afterAll(reset);
const flight = () => s().stairs[0];
const step = (f: () => void) => (nextGesture(), f());
const saved = () => JSON.parse(JSON.stringify(projectPayload()));
const open = (p: unknown) => applyProject({ ...(p as object), id: null } as never);

describe('one flight', () => {
  it('starts usable, on screen, with the floor left out', () => {
    s().addStair();
    expect([s().view, s().activeStairId, flight().name, flight().risers]).toEqual(['stairs', flight().id, 'Stairs', 13]);
    expect(floorLeftOut(s(), undefined)).toBe(true);
    expect(stairLayout(flight()).treads).toBe(12);
  });
  it('five at most, each named', () => {
    for (let i = 0; i < 7; i++) s().addStair();
    expect(s().stairs.map((f) => f.name)).toEqual(['Stairs', 'Stairs 2', 'Stairs 3', 'Stairs 4', 'Stairs 5']);
  });
  it('an edit is held to what can be laid', () => {
    s().addStair();
    const id = flight().id;
    s().setStair(id, { risers: 99, width: 1, run: 5000 });
    expect([flight().risers, flight().width, flight().run]).toEqual([30, 300, 1000]);
    s().setStair(id, { treads: false });
    s().setStair(id, { faces: false });
    expect([flight().treads, flight().faces]).toEqual([true, false]);
    s().setStair(id, { risers: 1 });
    expect([flight().risers, flight().faces]).toEqual([1, true]);
  });
  it('a flight with only risers tiled has one tile', () => {
    s().addStair();
    const riserTile = { width: 50, height: 50, grout: 3, pattern: 'grid' as const };
    s().setStair(flight().id, { riserTile });
    s().setStair(flight().id, { treads: false });
    expect([flight().tileConfig, flight().riserTile]).toEqual([riserTile, undefined]);
  });
});

describe('with stairs open, nothing edits the floor behind them', () => {
  it.each(['room', 'plan'])('%s', (kind) => {
    if (kind === 'plan') twoRooms();
    s().addStair();
    const floor = () => JSON.stringify([s().room, s().plan, s().tileConfig, s().alignment, s().optimizationConfig, s().mix, s().baseboard, s().wallRuns]);
    const was = floor();
    s().setTileSizeMM(6 * IN, 6 * IN);
    s().setGroutMM(5);
    s().setPattern('offset-1/2');
    s().setPatternOption({ seed: 4 });
    s().setTileSizeMM(6 * IN, 12 * IN);
    s().setTileOrientation('horizontal');
    s().setAlignment('center-grout');
    s().setAlpha(0.2);
    s().setBeta(0.9);
    expect(floor()).toBe(was);
    expect(flight().tileConfig).toEqual({ width: 12 * IN, height: 6 * IN, grout: 5, pattern: 'offset-1/2', seed: 4 });
    expect([selectTile(s()), selectAlignment(s()), flight().align]).toEqual([flight().tileConfig, 'center-grout', 'joint']);
  });
  it('the Tile panel edits the risers’ own tile when it is picked', () => {
    s().addStair();
    s().setStair(flight().id, { riserTile: { width: 50, height: 50, grout: 3, pattern: 'grid' } });
    expect(selectSurface(s())).toBe('floor');
    s().setStairPart('riser');
    s().setTileSizeMM(25, 25);
    expect([flight().riserTile!.width, flight().tileConfig.width, selectSurface(s())]).toEqual([25, 24 * IN, 'wall']);
  });
});

describe('undo and redo', () => {
  it('each edit is a step, typing in a field one, and the floor is not touched', () => {
    const start = designOf(s());
    step(() => s().addStair());
    step(() => {
      s().setStair(flight().id, { rise: 7 * IN });
      s().setStair(flight().id, { rise: 7.25 * IN });
    });
    expect(s().shapePast).toHaveLength(2);
    step(() => s().setGroutMM(5));
    const end = designOf(s());
    s().undoShape();
    s().undoShape();
    expect(flight().rise).toBeCloseTo(7.5 * IN);
    s().undoShape();
    expect(designOf(s())).toEqual(start);
    expect(s().view).toBe('floor');
    s().redoShape();
    expect(s().view).toBe('stairs');
    s().redoShape();
    s().redoShape();
    expect(designOf(s())).toEqual(end);
  });
  it('goes to the flight that changed; a deleted one comes back with its plan', () => {
    twoRooms();
    step(() => s().addStair());
    step(() => s().deleteStair(flight().id));
    expect([s().view, s().stairs.length]).toEqual(['floor', 0]);
    s().undoShape();
    expect([s().view, s().stairs.length, s().plan!.rooms.length]).toEqual(['stairs', 1, 2]);
    s().setView('floor');
    step(() => s().setStair(flight().id, { width: 1000 }));
    s().undoShape();
    expect(s().view).toBe('stairs');
  });
});

describe('saving', () => {
  const make = () => {
    s().addStair();
    s().setStair(flight().id, { firstRise: 8 * IN, shift: 40, right: 'open', riserTile: { width: 2 * IN, height: 2 * IN, grout: 3, pattern: 'checkerboard' }, name: 'Front stairs' });
    useOrderStore.getState().setRunBuffer(flight().id, 20);
    useOrderStore.getState().setSetting('sealant', { places: [flight().id] });
  };
  it.each(['stairs alone', 'with a plan', 'with walls'])('%s: through a file and back, the same', (kind) => {
    if (kind === 'with a plan') twoRooms();
    if (kind === 'with walls') s().addRun('shower');
    make();
    const was = structuredClone(s().stairs);
    const p = saved();
    const checked = checkProject(p);
    expect(checked).toMatchObject({ ok: true });
    reset();
    expect(open(checked.ok && checked.payload)).toEqual({ ok: true });
    expect(s().stairs).toEqual(was);
    expect(saved()).toEqual(p);
    expect(bufferOf(useOrderStore.getState(), 'run', was[0].id, 'grid')).toBe(20);
    expect(useOrderStore.getState().setting?.sealant?.places).toEqual([was[0].id]);
    openView(null);
    expect(s().view).toBe(kind === 'stairs alone' ? 'stairs' : kind === 'with walls' ? 'walls' : 'floor');
  });
  it('a room turned into a plan keeps them, and so does the plan', () => {
    make();
    const was = structuredClone(s().stairs);
    s().setView('floor');
    s().convertToPlan();
    expect(s().stairs).toEqual(was);
    expect(saved().mix).toEqual({ stairs: was });
    reset();
    expect(s().stairs).toEqual([]);
  });
  it('a project without them opens without the last one’s, and saves none', () => {
    const none = saved();
    expect(none.mix).toBeNull();
    twoRooms();
    const plan = saved();
    expect(plan.mix).toBeNull();
    make();
    open(plan);
    expect([s().stairs, s().activeStairId, s().view]).toEqual([[], null, 'floor']);
    make();
    open(none);
    expect([s().stairs, s().activeStairId, s().view]).toEqual([[], null, 'floor']);
  });
  it('a new project has none', () => {
    make();
    s().startEmptyPlan();
    expect([s().stairs, s().view]).toEqual([[], 'floor']);
  });
  it('a file with bad or too many tiles is refused; a bad flight on the device is left out', () => {
    make();
    const p = saved();
    const bad = structuredClone(p);
    bad.mix.stairs[0].risers = 400;
    expect(checkProject(bad).ok).toBe(false);
    const tiny = structuredClone(p);
    tiny.mix.stairs[0].tileConfig = { width: 5, height: 5, grout: 1, pattern: 'grid' };
    expect(checkProject(tiny)).toEqual({ ok: false, reason: 'it has too many tiles to lay out' });
    const twice = structuredClone(p);
    twice.mix.stairs.push(twice.mix.stairs[0]);
    expect(checkProject(twice)).toEqual({ ok: false, reason: 'two stairs share an id' });
    open(bad);
    expect(s().stairs).toEqual([]);
  });
  void store;
});
