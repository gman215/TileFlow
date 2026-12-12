import { createElement, type EffectCallback } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { WorkerRequest, WorkerResponse } from '@tileflow/geometry';
import { useLayoutWorker } from '../src/hooks/useLayoutWorker';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';

const effects = vi.hoisted(() => [] as EffectCallback[]);
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (effect: EffectCallback) => effects.push(effect),
}));

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  store.setState(store.getInitialState(), true);
});

it('recomputes the floor and wall run when the same saved plan is reopened', () => {
  vi.useFakeTimers();
  const requests: WorkerRequest[] = [];
  const worker = new EventTarget();
  vi.stubGlobal('Worker', class {
    addEventListener = worker.addEventListener.bind(worker);
    postMessage(request: WorkerRequest) { requests.push(request); }
    terminate() {}
  });
  function App() {
    useLayoutWorker();
    return null;
  }
  renderToString(createElement(App));
  for (const effect of effects.splice(0)) {
    const cleanup = effect();
    if (typeof cleanup === 'function') cleanups.push(cleanup);
  }
  store.getState().convertToPlan();
  store.getState().addRun('shower');
  vi.advanceTimersByTime(200);
  const state = store.getState();
  const plan = state.plan!;
  const project = {
    projectId: 'loaded', projectName: 'Kitchen', boxSizes: {}, wallRuns: state.wallRuns, system: state.system,
  };
  const first = requests.filter((r) => r.type === 'layout-run' || r.requestId.startsWith(plan.rooms[0].id + '::'));
  expect(first).toHaveLength(2);
  const respond = (request: WorkerRequest) => {
    const response = request.type === 'layout-run'
      ? { type: 'run-result', layout: { runId: request.run.id } }
      : { type: 'optimize-result', result: { offsetX: 0, offsetY: 0 } };
    worker.dispatchEvent(new MessageEvent('message', { data: {
      ...response, requestId: request.requestId, computeTimeMs: 1,
    } as WorkerResponse }));
  };
  first.forEach(respond);
  expect(store.getState().roomLayouts[plan.rooms[0].id]).toBeDefined();
  expect(store.getState().runLayouts[state.wallRuns[0].id]).toBeDefined();

  requests.length = 0;
  expect(store.getState().loadPlan(plan, project)).toBe(true);
  vi.advanceTimersByTime(200);
  expect(requests.map((r) => r.type).sort()).toEqual(['layout-run', 'optimize']);
  requests.forEach(respond);
  expect(store.getState().roomLayouts[plan.rooms[0].id]).toBeDefined();
  expect(store.getState().runLayouts[state.wallRuns[0].id]).toBeDefined();
});
