import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { projectPayload } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, EMPTY_ORDER } from '../src/store/orderStore';
import { TEMPLATES } from '../src/store/templates';
import { RUN_PRESETS } from '../src/store/wallRuns';
import { useProposalStore } from '../src/store/proposalStore';
import { EMPTY_FINISHES, setFinishIn } from '../src/utils/finish';
import { defaultPlanShower } from '../src/store/planFeatures';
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

it('brings a proposal and a tile photo back exactly', async () => {
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  s().loadTemplate('bathroom');
  store.setState({ finishes: setFinishIn(EMPTY_FINISHES, '300x600', { color: '#2E3C5A', grout: '#ECEAE5', texture: photo }), boxSizes: { '300x600': 8 } });
  const p = useProposalStore.getState();
  p.patch({ client: { ...p.client, name: 'A. Client' }, taxPct: 8.25, notes: 'Notes', included: ['Tile'], depositPct: 30 });
  p.addOption({
    id: 'o1', name: 'Oak', note: '', capturedAt: '2026-12-12T10:00:00.000Z', geometrySig: 'f:room:6000000',
    surfaces: [{ id: 'room', kind: 'floor', name: 'Floor', areaMm2: 6_000_000, tile: { width: 300, height: 600, grout: 3, pattern: 'grid' }, product: '300x600', look: { color: '#F2EFE9', grout: '#8E8C88' }, placed: 42, orders: [47], bufferPct: 10, perBox: null, boxes: null, wastePct: 7 }],
    pictures: { plan: photo, walls: [] }, prices: { tile: { '300x600': { amount: 4, per: 'tile' } }, labour: 35 },
  });
  p.addExtra({ id: 'e1', name: 'Heated floor', qtyMode: 'fixed', qty: 1, unit: 'job', unitPrice: 400, kind: 'optional-on' });
  const payload = JSON.parse(JSON.stringify(projectPayload()));
  p.reset();
  const r = await parseFile(toFile(payload));
  expect(r.ok ? '' : r.message).toBe('');
  expect(r.ok && r.payload).toEqual(payload);
  expect(payload.proposal.options).toHaveLength(1);
});

/** Wave 6: a plan room with a border and rug (031), another a shower, and a niche in its own tile with a shelf (032). */
function waveSix() {
  s().loadTemplate('two-rooms');
  s().leavePatternGroup(s().plan!.rooms[1].id);
  s().setActiveRoom(s().plan!.rooms[0].id);
  s().setMix({ border: { width: 152.4, height: 76.2, rows: 1, corners: 'mitre', inset: 0 }, inlay: { x: 500, y: 700, width: 900, height: 1200, tile: { width: 100, height: 100, pattern: 'checkerboard' }, alignment: 'center-grout' } } as never);
  const room = s().plan!.rooms[1];
  s().setActiveRoom(room.id);
  s().setShower(defaultPlanShower(s().plan!, s().derived!.rooms.get(room.id)!, s().room, s().roomOrigins[room.id], 'imperial'));
  s().addRun('shower');
  const run = s().wallRuns[0];
  const niche = s().addFeature(run.id, run.panels[1].id, 'niche')!;
  s().updateFeature(run.id, niche, { interior: { tiled: true, depth: 90, shelves: [250], tile: { width: 50, height: 50, grout: 2, pattern: 'grid' } } });
  return JSON.parse(JSON.stringify(projectPayload()));
}

it('brings plan-room borders and showers, and a tiled niche, back exactly', async () => {
  const payload = waveSix();
  expect(payload.plan.rooms[0].mix.inlay).toBeTruthy();
  expect(payload.plan.rooms[1].shower).toBeTruthy();
  expect(JSON.stringify(payload.walls)).toContain('"shelves":[250]');
  expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
  expect(await importFile(file(toFile(payload)))).toBe(true);
  const back = JSON.parse(JSON.stringify(projectPayload()));
  expect(back.plan).toEqual(payload.plan);
  expect(back.walls).toEqual(payload.walls);
});

it('brings an accent band back exactly, on or off, and counts its tiles (038)', async () => {
  waveSix();
  const id = s().wallRuns[0].id;
  s().setBand(id, { on: true });
  s().setBand(id, { rows: 2, bottom: 1111.25, tile: { ...s().wallRuns[0].band!.tile, pattern: 'checkerboard' } });
  for (const on of [true, false]) {
    s().setBand(id, { on });
    const payload = JSON.parse(JSON.stringify(projectPayload()));
    expect(payload.walls[0].band).toMatchObject({ on, rows: 2, bottom: 1111.25 });
    expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
    expect(await importFile(file(toFile(payload)))).toBe(true);
    expect(JSON.parse(JSON.stringify(projectPayload())).walls).toEqual(payload.walls);
    Object.assign(payload.walls[0].band.tile, { width: 0.01 });
    // Off, it lays nothing.
    expect((await parseFile(toFile(payload))).ok).toBe(!on);
  }
});

it('brings a tile baseboard back exactly, in a single room and a plan room, on or off, and counts its tiles (041)', async () => {
  const own = { height: 101.6, source: 'own' as const, tile: { width: 304.8, height: 76.2 }, corner: 'butt' as const, cutEdges: true, islands: true };
  s().loadTemplate('l-kitchen');
  for (const on of [true, false]) {
    s().setBaseboard({ ...own, on, skip: [1], openings: [{ wall: 0, width: 900 }, { wall: 2, width: 600, at: 100 }] });
    const payload = JSON.parse(JSON.stringify(projectPayload()));
    expect(payload.mix.baseboard).toMatchObject({ on, skip: [1] });
    expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
    expect(await importFile(file(toFile(payload)))).toBe(true);
    expect(JSON.parse(JSON.stringify(projectPayload())).mix).toEqual(payload.mix);
    const bad = (f: (b: any) => void) => {
      const p = structuredClone(payload);
      f(p.mix.baseboard);
      return parseFile(toFile(p));
    };
    expect((await bad((b) => (b.skip = [99]))).ok).toBe(false);
    expect((await bad((b) => delete b.tile)).ok).toBe(false);
    expect((await bad((b) => (b.tile.width = 1))).ok).toBe(false);
  }
  waveSix();
  s().setActiveRoom(s().plan!.rooms[0].id);
  const edge = () => s().derived!.rooms.get(s().plan!.rooms[0].id)!.base!.rings[0].edges[0].ref!;
  s().setBaseboard({ ...own, on: true });
  s().setBaseboard({ ...own, on: true, skip: [edge()], openings: [{ wall: edge(), width: 500 }] });
  const payload = JSON.parse(JSON.stringify(projectPayload()));
  expect(payload.mix).toBeNull();
  expect(payload.plan.rooms[0].baseboard.skip).toHaveLength(1);
  expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
  expect(await importFile(file(toFile(payload)))).toBe(true);
  expect(JSON.parse(JSON.stringify(projectPayload())).plan).toEqual(payload.plan);
  // The smallest pieces, on a floor just under the limit without them.
  const at = async (size: number, base: boolean) => {
    const many = structuredClone(payload);
    Object.assign(many.plan.rooms[0].mix.inlay.tile, { width: size, height: size });
    if (base) many.plan.rooms[0].baseboard.tile.width = 20;
    else delete many.plan.rooms[0].baseboard;
    return (await parseFile(toFile(many))).ok;
  };
  let size = 4;
  while (await at(size - 0.004, false)) size -= 0.004;
  expect([await at(size, false), await at(size, true)]).toEqual([true, false]);
});

it('brings a bench back exactly, on or off, and counts its tiles (039)', async () => {
  waveSix();
  const { id, panels } = s().wallRuns[0];
  s().setBench(id, panels[1].id, { on: true });
  s().setBench(id, panels[1].id, { side: 'right', offset: 12.5, width: 700, slab: 20, against: { right: true }, tile: { width: 50, height: 50, grout: 2, pattern: 'hexagon' } });
  for (const on of [true, false]) {
    s().setBench(id, panels[1].id, { on });
    const payload = JSON.parse(JSON.stringify(projectPayload()));
    expect(payload.walls[0].panels[1].bench).toMatchObject({ on, side: 'right', offset: 12.5, width: 700, slab: 20, against: { right: true } });
    expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
    expect(await importFile(file(toFile(payload)))).toBe(true);
    expect(JSON.parse(JSON.stringify(projectPayload())).walls).toEqual(payload.walls);
    Object.assign(payload.walls[0].panels[1].bench.tile, { width: 0.01 });
    // Off, it lays nothing.
    expect((await parseFile(toFile(payload))).ok).toBe(!on);
  }
});

it('brings a tiled curb back exactly, in a room and in a plan, on or off, and counts its tiles (039)', async () => {
  const tile = { width: 50, height: 50, grout: 2, pattern: 'hexagon' as const };
  for (const plan of [true, false]) {
    if (plan) {
      waveSix();
      s().setActiveRoom(s().plan!.rooms[1].id);
    } else {
      s().loadTemplate('shower');
      s().makeShowerFloor();
    }
    s().setCurbTile({ on: true });
    s().setCurbTile({ width: 140, length: 700, tile });
    for (const on of [true, false]) {
      s().setCurbTile({ on });
      const payload = JSON.parse(JSON.stringify(projectPayload()));
      const saved = (p: any) => (plan ? p.plan.rooms[1] : p.room).curbTile;
      expect(saved(payload)).toEqual({ on, width: 140, length: 700, tile });
      expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
      expect(await importFile(file(toFile(payload)))).toBe(true);
      const back = JSON.parse(JSON.stringify(projectPayload()));
      expect(back.plan).toEqual(payload.plan);
      if (!plan) expect(back.room).toEqual(payload.room);
      if (plan) s().setActiveRoom(s().plan!.rooms[1].id);
      Object.assign(saved(payload).tile, { width: 0.01, height: 0.5 });
      // Off, it lays nothing.
      expect((await parseFile(toFile(payload))).ok).toBe(!on);
    }
  }
});

it('brings a mosaic on sheets, and an option counted in them, back exactly (035)', async () => {
  waveSix();
  const sheets = { '50x50': { pieces: 36, width: 300, height: 300, perBox: 11 }, '100x100': { pieces: 9 } };
  for (const [k, v] of Object.entries(sheets)) useOrderStore.getState().setSheet(k, v);
  useProposalStore.getState().addOption({
    id: 'o1', name: 'Mosaic', note: '', capturedAt: '2026-12-22T10:00:00.000Z', geometrySig: 'f:room:1000000',
    surfaces: [{ id: 'room', kind: 'floor', name: 'Floor', areaMm2: 1_000_000, tile: { width: 50, height: 50, grout: 2, pattern: 'grid' }, product: '50x50', look: { color: '#F2EFE9', grout: '#8E8C88' }, placed: 380, orders: [418], bufferPct: 10, perBox: 396, boxes: 2, wastePct: 3, sheets: { pieces: 36, areaMm2: 90_000, perBox: 11, needs: [12.2222], counts: [13] } }],
    pictures: { plan: null, walls: [] }, prices: { tile: { '50x50': { amount: 9, per: 'sheet' } }, labour: null },
  });
  const payload = JSON.parse(JSON.stringify(projectPayload()));
  useProposalStore.getState().reset();
  useOrderStore.getState().load(EMPTY_ORDER);
  expect(payload.ordering.sheets).toEqual(sheets);
  expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
  expect(await importFile(file(toFile(payload)))).toBe(true);
  expect(useOrderStore.getState().sheets).toEqual(sheets);
  expect(JSON.parse(JSON.stringify(projectPayload())).proposal.options).toEqual(payload.proposal.options);
  // One side only, or no pieces: refused, not guessed.
  for (const bad of [{ pieces: 36, width: 300 }, { width: 300, height: 300 }]) {
    expect((await parseFile(toFile({ ...payload, ordering: { ...payload.ordering, sheets: { '50x50': bad } } }))).ok).toBe(false);
  }
});

it('brings what else the job buys back exactly, without places that are gone (040)', async () => {
  waveSix();
  const [room, run] = [s().plan!.rooms[0].id, s().wallRuns[0].id];
  const o = useOrderStore.getState();
  expect(projectPayload().ordering).not.toHaveProperty('setting');
  o.setSetting('board', { places: [run, 'gone'], sheet: 'large', pack: 185 });
  o.setSetting('membrane', { places: [room, run], kind: 'sheet' });
  o.setSetting('primer', { places: [] });
  o.setSetting('spacers', {});
  o.setSetting('clips', { pack: 96 });
  o.setSetting('sealant', { places: [run] });
  o.setSetting('trim', { stock: 'long' });
  const payload = JSON.parse(JSON.stringify(projectPayload()));
  expect(payload.ordering.setting).toEqual({ board: { places: [run], sheet: 'large', pack: 185 }, membrane: { places: [room, run], kind: 'sheet' }, primer: { places: [] }, spacers: {}, clips: { pack: 96 }, sealant: { places: [run] }, trim: { stock: 'long' } });
  o.load(EMPTY_ORDER);
  expect(useOrderStore.getState().setting).toEqual({});
  expect(await parseFile(toFile(payload))).toEqual({ ok: true, payload });
  expect(await importFile(file(toFile(payload)))).toBe(true);
  expect(JSON.parse(JSON.stringify(projectPayload())).ordering).toEqual(payload.ordering);
  // Refused, not guessed.
  for (const bad of [{ membrane: { places: [run], kind: 'paint' } }, { clips: { pack: 0 } }, { glitter: {} }]) {
    expect((await parseFile(toFile({ ...payload, ordering: { ...payload.ordering, setting: bad } }))).ok).toBe(false);
  }
  // It is this job's: the next one starts without, and all off is as if never on.
  useOrderStore.getState().newProject();
  expect(projectPayload().ordering).not.toHaveProperty('setting');
  o.setSetting('spacers', {});
  o.setSetting('spacers', null);
  expect(projectPayload().ordering).not.toHaveProperty('setting');
});

it('counts the tiles of plan-room rugs, borders and niches towards the limit', async () => {
  const good = waveSix();
  const tiny = (f: (p: any) => void) => {
    const p = structuredClone(good);
    f(p);
    return parseFile(toFile(p));
  };
  const why = { ok: false, message: expect.stringMatching(/too many tiles/) };
  expect(await tiny((p) => Object.assign(p.plan.rooms[0].mix.inlay.tile, { width: 2, height: 2 }))).toEqual(why);
  // A rug that is allowed on its own, then the border that takes the file over.
  const rug = (p: any) => Object.assign(p.plan.rooms[0].mix.inlay.tile, { width: 4, height: 4 });
  expect((await tiny(rug)).ok).toBe(true);
  expect(await tiny((p) => (rug(p), Object.assign(p.plan.rooms[0].mix.border, { width: 1, height: 5, rows: 4 })))).toEqual(why);
  expect(await tiny((p) => Object.assign(p.walls[0].panels[1].features.find((f: any) => f.interior).interior.tile, { width: 1, height: 1 }))).toEqual(why);
});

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
