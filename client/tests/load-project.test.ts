import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/api/client';
import { useProjectActions } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { EMPTY_FINISHES, setFinishIn } from '../src/utils/finish';

const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const looks = setFinishIn(EMPTY_FINISHES, '300x300', { color: '#2E3C5A', grout: '#ECEAE5', texture: photo });

const initialState = store.getState();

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
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  store.setState(initialState, true);
});

it('keeps the open project and its save target when a saved plan is rejected', async () => {
  const before = store.getState();
  const plan = before.plan!;
  vi.spyOn(api, 'listProjects').mockResolvedValue([{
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
});

it('opens a legacy metric plan with its saved units and quantities', async () => {
  const plan = store.getState().plan!;
  const wallRuns = store.getState().wallRuns;
  vi.spyOn(api, 'listProjects').mockResolvedValue([{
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
  vi.spyOn(api, 'listProjects').mockResolvedValue([{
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
  vi.spyOn(api, 'listProjects').mockResolvedValue([{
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
