import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectPayload } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, EMPTY_ORDER } from '../src/store/orderStore';
import { useProposalStore } from '../src/store/proposalStore';
import { memoryKV, metaKey, setStorage, useLocalStore, type KV } from '../src/offline/localProject';
import { deleteProject, forgetPage, keep, newProject, openImported, openProject, saveCopy, saveProject, startNew, startProjects, useProjects } from '../src/offline/projects';

const initial = store.getState();
const s = () => store.getState();
const byName = (n: string) => useProjects.getState().devices.find((d) => d.name === n)!;
const open = (n: string) => openProject({ localId: byName(n).id });
const nothingToUndo = () => {
  expect(s()).toMatchObject({ shapePast: [], shapeFuture: [], aiSnapshot: null, shapeProposal: null, interacting: false });
  const now = projectPayload();
  s().undoShape();
  s().redoShape();
  s().undoAiChange();
  expect(projectPayload()).toEqual(now);
};
let kv: KV;

async function reload() {
  store.setState(initial, true);
  useOrderStore.getState().load(EMPTY_ORDER);
  useProposalStore.getState().reset();
  forgetPage();
  await startProjects();
}

beforeEach(async () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async () => new Response('none', { status: 404, headers: { 'content-type': 'text/plain' } }));
  kv = memoryKV();
  setStorage(kv);
  await reload();
});
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(initial, true);
  useOrderStore.getState().load(EMPTY_ORDER);
});

/** A walls-only job: the floor as the app opened with it. */
async function walls(name = 'Shower') {
  await newProject();
  s().addRun('backsplash');
  s().addRun('shower');
  s().setProjectName(name);
  await keep(true);
}
async function floor(name = 'Hall') {
  await newProject();
  s().setTileSizeMM(300, 600);
  s().addRun('shower');
  s().setView('floor');
  s().setProjectName(name);
  await keep(true);
}

describe('history stays in its project (AC-1.5)', () => {
  /** Something to undo and to redo, an AI change and an offered outline. */
  const busy = () => {
    s().captureAiSnapshot();
    s().setTileSizeMM(111, 222);
    s().setGroutMM(9);
    s().undoShape();
    s().beginVertexDrag();
    s().setShapeProposal({ shape: { boundary: { vertices: [{ x: 0, y: 0 }, { x: 900, y: 0 }, { x: 0, y: 900 }] }, holes: [] }, confidence: 1, notes: '' });
  };
  it.each<[string, () => Promise<unknown>]>([
    ['another project', () => open('Hall')],
    ['a new project', newProject],
    ['an example of one room', () => startNew('L', () => s().loadTemplate('l-kitchen'))],
    ['an example of a plan', () => startNew('Two', () => s().loadTemplate('two-rooms'))],
    ['an example of walls', () => startNew('B', () => s().loadTemplate('backsplash'))],
    ['an empty floor plan', () => startNew('Plan', () => s().startEmptyPlan())],
    ['an import', () => openImported({ ...projectPayload(), name: 'File' })],
    ['a reload', reload],
    ['a delete', () => deleteProject(byName('Shower'))],
  ])('%s starts with none', async (_n, go) => {
    await floor();
    await walls();
    busy();
    await go();
    // The drag of the old project ends in the new one.
    s().endVertexDrag();
    nothingToUndo();
  });

  it('undo after switching back does not touch the other project', async () => {
    await floor();
    await walls();
    await open('Hall');
    s().setGroutMM(7);
    await open('Shower');
    s().undoShape();
    await open('Hall');
    expect(s().tileConfig.grout).toBe(7);
  });

  it('a copy keeps its history; undo there leaves the original alone', async () => {
    await floor();
    s().setGroutMM(7);
    await saveCopy();
    s().undoShape();
    expect(s().tileConfig.grout).not.toBe(7);
    await keep();
    await open('Hall');
    expect(s().tileConfig.grout).toBe(7);
  });
});

describe('a project opens on its work (R3)', () => {
  const forgetViews = () => localStorage.removeItem('tileflow.lastView');

  it('a walls-only job on its walls, a floor job on the floor', async () => {
    await walls();
    await floor();
    forgetViews();
    await open('Shower');
    expect(s()).toMatchObject({ view: 'walls', activeRunId: s().wallRuns[0].id });
    forgetViews();
    await reload();
    expect(s().view).toBe('walls');
    await open('Hall');
    expect(s().view).toBe('floor');
  });

  it('"Count the floor too" makes it a floor job', async () => {
    await walls();
    useOrderStore.getState().setFloor(true);
    await keep();
    forgetViews();
    await reload();
    expect(s().view).toBe('floor');
  });

  it('where it was left, per project and over a reload', async () => {
    await walls();
    expect(s().activeRunId).toBe(s().wallRuns[1].id);
    await floor();
    s().setView('walls');
    await open('Shower');
    expect(s().activeRunId).toBe(s().wallRuns[1].id);
    s().setView('floor');
    await open('Hall');
    expect(s().view).toBe('walls');
    await reload();
    expect(s().view).toBe('walls');
    await open('Shower');
    expect(s().view).toBe('floor');
  });

  it('an example only looked at, too', async () => {
    await startNew('Backsplash', () => s().loadTemplate('backsplash'));
    s().setView('floor');
    await keep();
    await reload();
    expect(s()).toMatchObject({ view: 'floor', projectName: 'Backsplash' });
  });

  it('a run that is gone, garbage, or no storage: where the work is', async () => {
    await walls();
    const id = byName('Shower').id;
    for (const v of [JSON.stringify([[id, 'gone']]), '{"a":1}', 'nonsense', '[[1,2],null]']) {
      localStorage.setItem('tileflow.lastView', v);
      await reload();
      expect(s().view).toBe('walls');
    }
    vi.stubGlobal('localStorage', undefined);
    await reload();
    expect(s().view).toBe('walls');
    await keep();
  });

  it('an imported walls-only job opens on its walls, its run’s settings as saved', async () => {
    await walls();
    s().setAlpha(0.12);
    s().setAlignment('center-grout');
    const file = structuredClone(projectPayload());
    await openImported({ ...file, name: 'File' });
    expect(s().view).toBe('walls');
    expect(projectPayload()).toEqual({ ...file, name: 'File' });
  });

  it('looking around is no change: nothing is written, a synced project stays synced', async () => {
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit = {}) =>
      new Response(JSON.stringify({ ...JSON.parse(String(init.body ?? '{}')), id: 'srv', updatedAt: '2026-01-01T00:00:00Z' }), { status: 200, headers: { 'content-type': 'application/json' } }));
    await walls();
    await saveProject();
    expect(useLocalStore.getState().status).toBe('synced');
    const meta = await kv.get(metaKey(byName('Shower').id));
    s().setView('floor');
    await keep();
    expect(await kv.get(metaKey(byName('Shower').id))).toEqual(meta);
    await reload();
    expect(s().view).toBe('floor');
    expect(useLocalStore.getState().status).toBe('synced');
  });
});
