import { beforeEach, describe, expect, it } from 'vitest';
import { floorLeftOut } from '../src/store/floorCount';
import { orderSettingsOf, parseOrderSettings, useOrderStore } from '../src/store/orderStore';
import { useTileFlowStore } from '../src/store/tileFlowStore';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { EMPTY_DRAFT } from '../src/components/Proposal/types';
import { captureStateNow } from '../src/components/Proposal/useCapture';

// 029 R4 — a walls-only job does not buy the floor the app opened with.

const store = useTileFlowStore;
const initial = store.getState();
const out = () => floorLeftOut(store.getState(), useOrderStore.getState().floor);

beforeEach(() => {
  store.setState(initial, true);
  useOrderStore.getState().newProject();
});

describe('floorLeftOut', () => {
  it('a floor on its own always counts', () => expect(out()).toBe(false));
  it('leaves out the untouched floor of a new walls job, and a backsplash example', () => {
    store.getState().addRun('tub');
    expect(out()).toBe(true);
    store.getState().loadTemplate('backsplash');
    expect(out()).toBe(true);
  });
  it('counts a floor that was sized or tiled, a shower’s, and a plan’s rooms', () => {
    store.getState().addRun('tub');
    store.getState().setRoomWidthMM(3000);
    expect(out()).toBe(false);
    store.getState().loadTemplate('shower');
    expect(out()).toBe(false);
    store.getState().loadTemplate('two-rooms');
    expect(out()).toBe(false);
  });
  it('the choice wins either way, is saved, and does not follow into a new project', () => {
    store.getState().loadTemplate('shower');
    useOrderStore.getState().setFloor(false);
    expect(out()).toBe(true);
    expect(parseOrderSettings(JSON.parse(JSON.stringify(orderSettingsOf(useOrderStore.getState())))).floor).toBe(false);
    store.getState().loadTemplate('backsplash');
    expect(orderSettingsOf(useOrderStore.getState())).not.toHaveProperty('floor');
    useOrderStore.getState().setFloor(true);
    expect(out()).toBe(false);
  });
});

it('a capture has no floor, and does not call it skipped', () => {
  store.getState().loadTemplate('backsplash');
  const runId = store.getState().wallRuns[0].id;
  const total = { tiles: [], fullTileCount: 40, cutTileCount: 9, totalTileArea: 0, roomArea: 1e6, wastePercentage: 5, smallestCutPiece: 1, optimizationScore: 0, offsetX: 0, offsetY: 0 };
  store.setState({ layout: total, runLayouts: { [runId]: { runId, total } as never } });
  const cap = () => captureSurfaces(captureStateNow(), useOrderStore.getState());
  expect([cap().surfaces.map((s) => s.kind), cap().skipped]).toEqual([['wall'], 0]);
  useOrderStore.getState().setFloor(true);
  expect(cap().surfaces.map((s) => s.kind)).toEqual(['floor', 'wall']);
});

it('an older project keeps the floor its proposal was made with', () => {
  store.getState().loadTemplate('backsplash');
  const saved = JSON.parse(JSON.stringify(projectPayload()));
  const load = (proposal: unknown) => {
    expect(applyProject({ ...saved, id: 'p', proposal })).toEqual({ ok: true });
    return out();
  };
  expect(load(null)).toBe(true);
  const surface = (kind: string) => ({ id: 'room', kind, name: 'Floor', areaMm2: 1e6, tile: { width: 304.8, height: 304.8, grout: 3.175, pattern: 'grid' }, product: '304.8x304.8', look: { color: '#ffffff', grout: '#888888' }, placed: 10, orders: [11], bufferPct: 10, perBox: null, boxes: null, wastePct: 5 });
  const option = (kind: string) => ({ ...EMPTY_DRAFT, options: [{ id: 'o1234abcd', name: 'A', note: '', capturedAt: '2026-12-01T00:00:00.000Z', geometrySig: 'x', surfaces: [surface(kind)], pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] });
  expect(load(option('floor'))).toBe(false);
  expect(load(option('wall'))).toBe(true);
});
