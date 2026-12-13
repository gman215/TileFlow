import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api, type ProjectDTO } from '../src/api/client';
import { useProjectActions } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, bufferOf, EMPTY_ORDER, SINGLE_ROOM } from '../src/store/orderStore';
import { EMPTY_FINISHES, setFinishIn } from '../src/utils/finish';

const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const looks = setFinishIn(EMPTY_FINISHES, '300x300', { color: '#2E3C5A', grout: '#ECEAE5', texture: photo });

const initialState = store.getState();

/** 028 R4 — Load lists the light summaries, then fetches the newest by id. */
function serve(projects: ProjectDTO[]) {
  const list = vi.spyOn(api, 'listProjectSummaries').mockResolvedValue(
    projects.map(({ id, name, createdAt, updatedAt, room, tileConfig }) => ({ id, name, createdAt, updatedAt, room, tileConfig }))
  );
  const get = vi.spyOn(api, 'getProject').mockImplementation(async (id) => projects.find((p) => p.id === id)!);
  return { list, get };
}

async function clickLoad() {
  let actions!: ReturnType<typeof useProjectActions>;
  function Controls() {
    actions = useProjectActions();
    return null;
  }
  renderToString(createElement(Controls));
  await actions.handleLoad();
}

beforeEach(() => {
  vi.useFakeTimers();
  store.setState(initialState, true);
  store.getState().convertToPlan();
  store.getState().addRun('shower');
  store.setState({ projectId: 'current', projectName: 'Kitchen', boxSizes: { '100x100': 4 }, finishes: setFinishIn(EMPTY_FINISHES, 'w:100x100', { color: '#B5603E' }) });
  useOrderStore.getState().load({ ...EMPTY_ORDER, rooms: { kept: 12 } });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  store.setState(initialState, true);
  useOrderStore.getState().load(EMPTY_ORDER);
});

it('keeps the open project and its save target when a saved plan is rejected', async () => {
  const before = store.getState();
  const plan = before.plan!;
  serve([{
    id: 'rejected', name: 'Other room', createdAt: '', updatedAt: '', room: null, tileConfig: null,
    plan: { ...plan, walls: plan.walls.map((wall) => ({ ...wall, a: 'missing-node' })) },
  }]);
  await clickLoad();

  const after = store.getState();
  expect(after.projectId).toBe(before.projectId);
  expect(after.projectName).toBe(before.projectName);
  expect(after.plan).toBe(before.plan);
  expect(after.wallRuns).toBe(before.wallRuns);
  expect(after.boxSizes).toBe(before.boxSizes);
  expect(after.finishes).toBe(before.finishes);
  expect(after.roomLayouts).toBe(before.roomLayouts);
  expect(after.viewEpoch).toBe(before.viewEpoch);
  // 015 AC-5.4 — nor its order settings.
  expect(useOrderStore.getState().rooms).toEqual({ kept: 12 });
  expect(useOrderStore.getState().fallback).toBeUndefined();
});

it('opens a legacy metric plan with its saved units and quantities', async () => {
  const plan = store.getState().plan!;
  const wallRuns = store.getState().wallRuns;
  serve([{
    id: 'loaded', name: 'Metric bathroom', createdAt: '', updatedAt: '',
    room: { width: 3000, height: 2000, unit: 'm' }, tileConfig: null,
    plan: { ...plan, version: 1 } as unknown as typeof plan,
    boxes: { '300x300': 8 }, walls: wallRuns,
  }]);
  await clickLoad();

  const after = store.getState();
  expect(after.projectId).toBe('loaded');
  expect(after.projectName).toBe('Metric bathroom');
  expect(after.system).toBe('metric');
  expect(after.plan?.version).toBe(2);
  expect(after.plan?.framingDefaults.spacing).toBe(400);
  expect(after.boxSizes).toEqual({ '300x300': 8 });
  expect(after.wallRuns).toEqual(wallRuns);
  // Saved before 019: no looks, so the defaults (AC-5.2).
  expect(after.finishes).toEqual(EMPTY_FINISHES);
});

it.each(['room', 'plan'])('restores the looks saved with a %s project (019 AC-5.1)', async (kind) => {
  serve([{
    id: 'looks', name: 'Bathroom', createdAt: '', updatedAt: '',
    room: { width: 3000, height: 2000, unit: 'm' }, tileConfig: null,
    plan: kind === 'plan' ? store.getState().plan! : null,
    // A stored value is outside input: the malformed entry is dropped.
    finishes: JSON.parse(JSON.stringify({ ...looks, tiles: { ...looks.tiles, 'bad key': { color: '#000000' } } })),
  }]);
  await clickLoad();
  expect(store.getState().projectId).toBe('looks');
  expect(store.getState().finishes).toEqual(looks);
});

it.each(['room', 'plan'])('starts fresh undo history after loading a %s project', async (kind) => {
  store.getState().captureAiSnapshot();
  store.getState().undoShape();
  expect(store.getState().shapeFuture.length).toBeGreaterThan(0);
  serve([{
    id: 'new-project', name: 'Other room', createdAt: '', updatedAt: '',
    room: { width: 3130, height: 2150, unit: 'm' }, tileConfig: null,
    plan: kind === 'plan' ? store.getState().plan! : null,
  }]);
  await clickLoad();

  const loaded = store.getState();
  expect(loaded.shapePast).toEqual([]);
  expect(loaded.shapeFuture).toEqual([]);
  expect(loaded.aiSnapshot).toBeNull();
  loaded.undoShape();
  loaded.redoShape();
  loaded.undoAiChange();
  expect(store.getState().room).toBe(loaded.room);
  expect(store.getState().plan).toBe(loaded.plan);
});

// 015 AC-5.2 — a project saved before 015 keeps its 10 %; one saved since follows the defaults.
const herringbone = { width: 300, height: 600, grout: 3, pattern: 'herringbone', alpha: 0.7, beta: 0.3 };
it('loads a pre-015 herringbone room at 10 %', async () => {
  serve([{
    id: 'old', name: 'Old hall', createdAt: '', updatedAt: '',
    room: { width: 3000, height: 2000, unit: 'm' }, tileConfig: herringbone, plan: null,
  }]);
  await clickLoad();
  expect(bufferOf(useOrderStore.getState(), 'room', SINGLE_ROOM, 'herringbone')).toBe(10);
});

it('loads a 015 herringbone room at its 15 % default, and its overrides and attic stock', async () => {
  serve([{
    id: 'new', name: 'New hall', createdAt: '', updatedAt: '',
    room: { width: 3000, height: 2000, unit: 'm' }, tileConfig: herringbone, plan: null,
    ordering: { rooms: {}, runs: { r1: 20 }, attic: { '300x600': { count: 1, unit: 'boxes' } } },
  }]);
  await clickLoad();
  const o = useOrderStore.getState();
  expect(bufferOf(o, 'room', SINGLE_ROOM, 'herringbone')).toBe(15);
  expect(bufferOf(o, 'run', 'r1', 'grid')).toBe(20);
  expect(o.attic).toEqual({ '300x600': { count: 1, unit: 'boxes' } });
});

it('saves the order settings, pruned to rooms and runs that exist', async () => {
  store.setState(initialState, true);
  useOrderStore.getState().load({ rooms: { [SINGLE_ROOM]: 12, gone: 30 }, runs: { gone: 5 }, attic: { '300x600': { count: 2, unit: 'tiles' } } });
  const create = vi.spyOn(api, 'createProject').mockResolvedValue({ id: 'saved' } as never);
  let actions!: ReturnType<typeof useProjectActions>;
  function Controls() {
    actions = useProjectActions();
    return null;
  }
  renderToString(createElement(Controls));
  await actions.handleSave();
  expect(create.mock.calls[0][0].ordering).toEqual({ rooms: { [SINGLE_ROOM]: 12 }, runs: {}, attic: { '300x600': { count: 2, unit: 'tiles' } } });
});

// 015 AC-5.2 — an old project's 10 % pin and its overrides do not follow the user into a new one.
it('drops a legacy pin and overrides on a new example, keeps attic stock, and saves no pin', async () => {
  serve([{
    id: 'old', name: 'Old hall', createdAt: '', updatedAt: '',
    room: { width: 3000, height: 2000, unit: 'm' }, tileConfig: herringbone, plan: null,
  }]);
  await clickLoad();
  useOrderStore.getState().setRoomBuffer(SINGLE_ROOM, 25);
  useOrderStore.getState().setAttic('300x600', { count: 1, unit: 'boxes' });
  store.getState().loadTemplate('bathroom');
  store.getState().setPattern('herringbone');
  const o = useOrderStore.getState();
  expect(o.fallback).toBeUndefined();
  expect(bufferOf(o, 'room', SINGLE_ROOM, 'herringbone')).toBe(15);
  expect(o.attic).toEqual({ '300x600': { count: 1, unit: 'boxes' } });
  const create = vi.spyOn(api, 'createProject').mockResolvedValue({ id: 'saved' } as never);
  store.setState({ projectId: null });
  let actions!: ReturnType<typeof useProjectActions>;
  function Controls() {
    actions = useProjectActions();
    return null;
  }
  renderToString(createElement(Controls));
  await actions.handleSave();
  expect(create.mock.calls[0][0].ordering).not.toHaveProperty('fallback');
  // An empty plan is a new project too.
  useOrderStore.getState().load({ rooms: { x: 5 }, runs: {}, attic: {}, fallback: 10 });
  store.getState().startEmptyPlan();
  expect(useOrderStore.getState()).toMatchObject({ rooms: {}, fallback: undefined });
});

it('lists the light summaries and opens the newest by id, never the full list (028 AC-4.3)', async () => {
  const full = vi.spyOn(api, 'listProjects');
  const { list, get } = serve([
    { id: 'newest', name: 'Newest', createdAt: '', updatedAt: '', room: { width: 3000, height: 2000, unit: 'm' }, tileConfig: null },
    { id: 'older', name: 'Older', createdAt: '', updatedAt: '', room: { width: 1000, height: 1000, unit: 'm' }, tileConfig: null },
  ]);
  await clickLoad();
  expect(list).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith('newest');
  expect(full).not.toHaveBeenCalled();
  expect(store.getState().projectId).toBe('newest');
});
