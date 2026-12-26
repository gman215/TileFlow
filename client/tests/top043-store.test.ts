import { beforeEach, describe, expect, it } from 'vitest';
import { layoutRun, runSurfaces, DEFAULT_OPTIMIZATION_CONFIG as C } from '@tileflow/geometry';
import { UpdateProjectSchema } from '../../server/src/validation';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { withEnd, withFlat, withTopKind } from '../src/store/wallTop';
import { newBench } from '../src/store/wallRuns';
import { checkProject } from '../src/offline/checkProject';
import { parseFile, toFile } from '../src/offline/projectFile';
import { projectPayload } from '../src/hooks/useProjectActions';
import { reset } from './helpers037';

// 043 — a wall's top in the store: edits, undo, saving.
const FT = 304.8;
const run = () => store.getState().wallRuns[0];
const p = (i = 0) => run().panels[i];
const set = (patch: Parameters<ReturnType<typeof store.getState>['updatePanel']>[2], i = 0) => store.getState().updatePanel(run().id, p(i).id, patch);

beforeEach(() => {
  reset();
  store.getState().addRun('single');
  set({ width: 10 * FT, height: 8 * FT });
});

describe('the top of a wall in the store', () => {
  it('the higher end is the height, whichever it is', () => {
    set(withTopKind(p(), 'slope', 'imperial'));
    expect(p().top).toEqual({ kind: 'slope', low: 'right', to: 48 * 25.4 });
    set(withEnd(p(), 'right', 9 * FT));
    expect([p().height / FT, p().top]).toEqual([9, { kind: 'slope', low: 'left', to: 8 * FT }]);
    set(withEnd(p(), 'left', 0));
    expect([p().height / FT, p().top]).toEqual([9, { kind: 'slope', low: 'left', to: 0 }]);
    set(withFlat(p().top as never, 3 * FT));
    expect(p().top).toEqual({ kind: 'slope', low: 'left', to: 0, flat: 3 * FT });
    set(withFlat(p().top as never, 0));
    expect(p().top).toEqual({ kind: 'slope', low: 'left', to: 0 });
  });

  it('level again leaves nothing behind', () => {
    const was = p();
    set(withTopKind(p(), 'peak', 'imperial'));
    expect(p().top).toEqual({ kind: 'peak', left: 48 * 25.4, right: 48 * 25.4 });
    set(withTopKind(p(), 'level', 'imperial'));
    expect(p()).toEqual(was);
    expect('top' in p()).toBe(false);
  });

  it('an impossible size is not taken, and is no undo step', () => {
    set({ top: { kind: 'peak', left: 4 * FT, right: 4 * FT, at: 6 * FT } });
    const was = run();
    const steps = store.getState().shapePast.length;
    set({ height: 3 * FT });
    set({ width: 5 * FT });
    set({ top: { kind: 'peak', left: 9 * FT, right: 0 } });
    expect(run()).toBe(was);
    expect(store.getState().shapePast.length).toBe(steps);
  });

  it('each edit undoes and redoes', () => {
    const level = run();
    set(withTopKind(p(), 'slope', 'imperial'));
    const sloped = run();
    store.getState().undoShape();
    expect(run()).toEqual(level);
    store.getState().redoShape();
    expect(run()).toEqual(sloped);
  });

  it('a new wall is as high as the end it joins; a moved one keeps its top', () => {
    set(withTopKind(p(), 'slope', 'imperial'));
    store.getState().addPanel(run().id);
    expect(p(1).height / FT).toBeCloseTo(4, 9);
    expect(p(1).top).toBeUndefined();
    const { top } = p();
    store.getState().movePanel(run().id, p().id, 1);
    expect(p(1).top).toEqual(top);
  });

  it('a new window, niche or bench starts under the slope', () => {
    set({ height: 7 * FT, top: { kind: 'slope', low: 'right', to: FT } });
    for (const k of ['window', 'niche', 'valve'] as const) store.getState().addFeature(run().id, p().id, k);
    const b = newBench(run(), p(), 'imperial');
    for (const f of p().features) expect(runSurfaces({ ...run(), panels: [{ ...p(), features: [f] }] }).issues).toEqual([]);
    expect(layoutRun({ ...run(), panels: [{ ...p(), features: [], bench: b }] }, C).issues).toEqual([]);
    expect(b.width! / FT).toBeGreaterThan(5);
  });

  it('is saved, exported and read back whole', async () => {
    set({ top: { kind: 'slope', low: 'left', to: 0, flat: 700.5 } });
    const sent = projectPayload();
    const server = UpdateProjectSchema.safeParse(JSON.parse(JSON.stringify({ walls: sent.walls })));
    expect(server.success && server.data.walls).toEqual(sent.walls);
    const device = checkProject(JSON.parse(JSON.stringify(sent)));
    expect(device.ok).toBe(true);
    const file = await parseFile(toFile(sent));
    expect(file.ok && file.payload.walls).toEqual(sent.walls);
  });
});
