import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG as C, foldRun, layoutRun, runMeshData, runSurfaces, type WallCap, type WallRun } from '@tileflow/geometry';
import { ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import { UpdateProjectSchema } from '../../server/src/validation';
import { buildRunCutList, capTexts, trimText } from '../src/components/Controls/RunStatsPanel';
import { runJob } from '../src/components/Job/useJobData';
import { jobSections } from '../src/components/Job/useJobData';
import { buildSnapshot, geometrySig, REGION_SUFFIX } from '../src/components/Proposal/capture';
import { EMPTY_BUSINESS, EMPTY_DRAFT } from '../src/components/Proposal/types';
import { runLines } from '../src/utils/runOrder';
import { labelIndex } from '../src/three/interact';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { withCap } from '../src/store/wallTop';
import { checkProject } from '../src/offline/checkProject';
import { parseFile, toFile } from '../src/offline/projectFile';
import { projectPayload } from '../src/hooks/useProjectActions';
import { captureOf, IN, mosaicOf } from './helpers038';
import { reset } from './helpers037';

// 043 — a half wall's cap in every list, saved and undone.
const cap: WallCap = { on: true, depth: 5 * IN };
const half = (c?: WallCap): WallRun => ({ id: 'r', name: 'Half wall', panels: [{ id: 'a', width: 60 * IN, height: 42 * IN, features: [], ...(c ? { cap: c } : {}) }], tileConfig: { width: 12 * IN, height: 12 * IN, grout: 0, pattern: 'grid' }, alignment: 'center-tile', weights: { alpha: 0.7, beta: 0.3 } });
const plain = half();
const same = half(cap);
const own = half({ ...cap, tile: mosaicOf('imperial') });

describe('a cap in every list', () => {
  it('card, option and Job mode count it once', () => {
    for (const r of [same, own]) {
      const l = layoutRun(r, C);
      const lines = runLines(r, l, 10);
      const surfaces = captureOf(r, l);
      expect(surfaces.map((s) => [s.id, s.kind, s.placed, s.areaMm2])).toEqual(lines.map((x) => [x.id === 'wall' ? 'r' : `r:${x.id}`, 'wall', x.placed, x.areaMm2]));
      expect(runJob(r, l, 'imperial', {}, 10).order.order).toBe(lines.reduce((a, x) => a + x.order, 0));
      // 42 × 60 and 5 × 60 in.
      expect(surfaces.reduce((a, s) => a + s.areaMm2, 0) / IN / IN).toBeCloseTo(2520 + 300, 2);
    }
    const lines = (r: WallRun) => runLines(r, layoutRun(r, C), 10);
    expect(lines(same).map((x) => x.name)).toEqual(['Walls and cap']);
    expect(lines(same)[0].placed - lines(plain)[0].placed).toBe(3);
    expect(lines(own).map((x) => x.name)).toEqual(['Walls', 'Cap']);
    expect(lines(own)[0]).toEqual(lines(plain)[0]);
  });

  it('its own tile does not read as a moved wall; a proposal with it is accepted', () => {
    expect('r:cap'.replace(REGION_SUFFIX, '')).toBe('r');
    expect('r:cap2'.replace(REGION_SUFFIX, '')).toBe('r');
    const surfaces = captureOf(own);
    const sig = geometrySig(surfaces);
    expect(sig).toBe(geometrySig(captureOf(same)));
    const draft = { ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] };
    expect(ProposalSnapshotSchema.safeParse(JSON.parse(JSON.stringify(buildSnapshot(draft, EMPTY_BUSINESS, { projectName: 'P', system: 'imperial', geometry: sig })))).success).toBe(true);
  });

  it('its cuts are a part of the job, ticked apart, and named in 3D by the same letters', () => {
    const l = layoutRun(same, C);
    const list = buildRunCutList(l, same, 'imperial');
    expect(list.caps![0].groups.map((g) => [g.label, g.count])).toEqual([['t1', 5]]);
    const job = runJob(same, l, 'imperial', {}, 10);
    const section = jobSections(job).find((s) => s.id === 'cap')!;
    expect(section.rows.map((x) => [x.id, x.count, x.walls])).toEqual([['t1', 5, 'Cap on wall 1']]);
    expect(jobSections(runJob(plain, layoutRun(plain, C), 'imperial', {}, 10)).some((s) => s.id === 'cap')).toBe(false);
    const s = runSurfaces(same);
    const labels = labelIndex(list);
    const mesh = runMeshData(same, l, s, foldRun(same, s));
    const caps = mesh.tiles.filter((t) => t.interior?.featureId === 'cap').map((t) => labels.get(`a:cap:top:${t.tileId}:${t.piece}`));
    expect(caps).toEqual(['t1', 't1', 't1', 't1', 't1']);
  });

  it('says what it is, and its trim beside the walls’', () => {
    const l = layoutRun(same, C);
    expect(capTexts(same, l, 'imperial')).toEqual(['Wall 1: 60 in long, 5 in deep; 3 tiles in 5 pieces, 2.1 ft².']);
    expect(trimText(same, l, 'imperial')).toBe(`${trimText(plain, layoutRun(plain, C), 'imperial')}, cap 5 ft 10 in`);
    expect(capTexts(plain, layoutRun(plain, C), 'imperial')).toEqual([]);
  });
});

describe('a cap in the store', () => {
  const run = () => store.getState().wallRuns[0];
  const set = (patch: Partial<WallCap>) => store.getState().updatePanel(run().id, run().panels[0].id, withCap(run().panels[0], patch, 'imperial'));
  beforeEach(() => {
    reset();
    store.getState().addRun('single');
  });

  it('is made, changed, undone and redone', () => {
    const was = run();
    set({ on: true });
    expect(run().panels[0].cap).toEqual({ on: true, depth: 5 * IN });
    const made = run();
    store.getState().undoShape();
    expect(run()).toEqual(was);
    expect('cap' in run().panels[0]).toBe(false);
    store.getState().redoShape();
    expect(run()).toEqual(made);
    set({ depth: -4 });
    expect(run().panels[0].cap!.depth).toBe(5 * IN);
    set({ tile: mosaicOf('imperial'), plainBack: true });
    set({ tile: undefined, plainBack: false, on: false });
    expect(run().panels[0].cap).toEqual({ on: false, depth: 5 * IN });
  });

  it('comes back from the server, the device and a file', async () => {
    set({ on: true, tile: mosaicOf('imperial'), against: { left: true }, plainBack: true });
    const payload = JSON.parse(JSON.stringify(projectPayload()));
    expect(UpdateProjectSchema.parse(payload).walls![0].panels[0].cap).toEqual(run().panels[0].cap);
    const checked = checkProject(payload);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.payload.walls![0].panels[0].cap).toEqual(run().panels[0].cap);
    const back = await parseFile(toFile(payload));
    expect(JSON.stringify(back)).toContain('"plainBack":true');
  });

  it('counts toward the most tiles a file may have, and nothing else in it is taken', () => {
    set({ on: true });
    const payload = JSON.parse(JSON.stringify(projectPayload()));
    const c = payload.walls[0].panels[0].cap;
    c.tile = { width: 5, height: 5, grout: 0, pattern: 'grid' };
    c.depth = 5000;
    expect(checkProject(payload)).toMatchObject({ ok: false });
    for (const bad of [{ ...c, depth: 0 }, { ...c, price: 1 }, { ...c, on: 'yes' }, { ...c, against: { back: true } }]) {
      payload.walls[0].panels[0].cap = bad;
      expect(UpdateProjectSchema.safeParse(payload).success).toBe(false);
    }
  });
});
