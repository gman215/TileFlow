import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { projectPayload } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, EMPTY_ORDER } from '../src/store/orderStore';
import { TEMPLATES } from '../src/store/templates';
import { RUN_PRESETS } from '../src/store/wallRuns';
import { memoryKV, payloadKey, setStorage } from '../src/offline/localProject';
import { forgetPage, keep, startNew, startProjects, useProjects } from '../src/offline/projects';
import { importFile, MAX_FILE_BYTES, parseFile, toFile } from '../src/offline/projectFile';

const initialState = store.getState();
const s = () => store.getState();
const file = (text: string) => ({ size: text.length, text: async () => text }) as File;

beforeEach(async () => {
  vi.stubGlobal('navigator', { onLine: true });
  store.setState(initialState, true);
  useOrderStore.getState().load(EMPTY_ORDER);
  forgetPage();
  setStorage(memoryKV());
  await startProjects();
});
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(initialState, true);
});

for (const system of ['imperial', 'metric'] as const) {
  it(`brings every example and wall preset back exactly (${system})`, async () => {
    s().setSystem(system);
    for (const t of TEMPLATES) {
      s().loadTemplate(t.id);
      for (const r of RUN_PRESETS) s().addRun(r.id);
      s().setView('floor');
      if (!s().plan) {
        s().setMix({ border: { width: 76.2, height: 152.4, rows: 1, corners: 'butt', inset: 0 } });
        s().makeShowerFloor();
      }
      useOrderStore.getState().setRoomBuffer('room', 12);
      const payload = projectPayload();
      const r = await parseFile(toFile(payload));
      expect(r.ok ? '' : r.message, t.id).toBe('');
      // Nothing dropped, added or changed by the check (key order aside).
      expect(r.ok && r.payload, t.id).toEqual(JSON.parse(JSON.stringify(payload)));
    }
  });
}

it('imports as a new project beside the open one', async () => {
  await startNew('Kitchen', () => s().loadTemplate('l-kitchen'));
  const text = toFile(projectPayload());
  s().setTileSizeMM(150, 150);
  await keep();
  expect(await importFile(file(text))).toBe(true);
  expect(s().projectName).toBe('Kitchen 2');
  expect(s().tileConfig.width).not.toBe(150);
  expect(useProjects.getState().devices.map((d) => d.name).sort()).toEqual(['Kitchen', 'Kitchen 2']);
});

it('refuses a bad file in plain words, changing nothing', async () => {
  s().loadTemplate('two-rooms');
  await keep();
  const good = JSON.parse(toFile(projectPayload()));
  const edit = (f: (p: any) => void) => {
    const x = structuredClone(good);
    f(x);
    return JSON.stringify(x);
  };
  const single = (f: (p: any) => void) => edit((x) => ((x.project.plan = null), f(x.project)));
  const before = payloadKey(projectPayload());
  const count = useProjects.getState().devices.length;
  const bad: [string, RegExp][] = [
    ['', /damaged or is not/],
    [JSON.stringify(good).slice(0, 500), /damaged or is not/],
    ['null', /not a TileFlow/],
    ['[]', /not a TileFlow/],
    ['{"app":"other"}', /not a TileFlow/],
    [edit((x) => (x.format = 2)), /newer version/],
    [edit((x) => (x.project.plan.version = 3)), /newer version/],
    [edit((x) => delete x.project), /damaged/],
    [edit((x) => (x.project.room.width = 'wide')), /damaged.*room\.width/],
    [edit((x) => (x.project.plan.walls[0].a = 'nowhere')), /missing node/],
    [edit((x) => x.project.plan.walls.push(x.project.plan.walls[0])), /share an id/],
    [single((p) => (p.tileConfig.width = p.tileConfig.height = 0.5)), /too many tiles/],
    [single((p) => (p.room.shape = { boundary: { vertices: [{ x: 0, y: 0 }, { x: 900, y: 0 }, { x: 0, y: 900 }] }, holes: [], referenceWall: 7 })), /wall it does not have/],
    [single((p) => (p.finishes = { tiles: {}, textures: { '0123abcd': 'javascript:alert(1)' } })), /damaged/],
  ];
  for (const [text, why] of bad) {
    expect(await importFile(file(text)), String(why)).toBe(false);
    expect(useProjects.getState().message).toMatchObject({ kind: 'error' });
    expect(useProjects.getState().message!.text).toMatch(why);
    expect(useProjects.getState().message!.text).toMatch(/Nothing was changed/);
    expect(payloadKey(projectPayload())).toBe(before);
  }
  const read = vi.fn();
  expect(await importFile({ size: MAX_FILE_BYTES + 1, text: read } as unknown as File)).toBe(false);
  expect(read).not.toHaveBeenCalled();
  expect(useProjects.getState().devices).toHaveLength(count);
});
