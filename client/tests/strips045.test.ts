import type { DoorStrip } from '@tileflow/geometry';
import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { BriefIn, EstimateIn } from '../../api/_lib/schemas';
import { appCounts } from '../src/ai/estimate';
import { buildBriefRequest, buildEstimateRequest } from '../src/api/ai';
import { estimateJob, jobNow } from '../src/ai/job';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { EMPTY_PRICE_LIST, type ListMaterial, type PriceList } from '../src/components/Proposal/priceList';
import { orderCsv, orderText } from '../src/components/Proposal/supplier';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { sheetRooms } from '../src/components/Print/SetOutSheet';
import { jobExtras } from '../src/hooks/useMaterials';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { memoryKV, setStorage } from '../src/offline/localProject';
import { parseFile, toFile } from '../src/offline/projectFile';
import { forgetPage, startProjects } from '../src/offline/projects';
import { MAX_STRIPS, parseStrips } from '../src/store/strips';
import { useOrderStore } from '../src/store/orderStore';
import { usePriceListStore } from '../src/store/priceListStore';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { doorName, isStrip } from '../src/utils/strips';
import { leftOutNote } from '../src/utils/materials';
import { FT, IN, layAll, reset, s, twoRooms } from './helpers041';

const door = () => s().plan!.openings[0];
const plain = () => store.setState({ room: { width: 8 * FT, height: 10 * FT }, alignment: 'center-tile', tileConfig: { width: 12 * IN, height: 12 * IN, grout: IN / 8, pattern: 'grid' } });
const lines = () => jobNow().materials.filter((m) => m.item === 'strip');
const short = () => lines().map((m) => [m.name, m.qty, m.unit, m.need]);
const setList = (...m: Partial<ListMaterial>[]) =>
  usePriceListStore.setState({ list: { ...structuredClone(EMPTY_PRICE_LIST), unit: 'ft2', materials: m.map((x, i) => ({ id: `m${i}`, name: '', kind: 'other', unit: 'box', price: 10, coverage: 50, on: 'all', ...x }) as ListMaterial) } as PriceList });

beforeEach(async () => {
  vi.stubGlobal('navigator', { onLine: true });
  reset();
  forgetPage();
  setStorage(memoryKV());
  await startProjects();
});
afterEach(() => vi.unstubAllGlobals());

describe('what is bought', () => {
  it('a room with three doorways: one length, and a threshold by the piece', () => {
    plain();
    for (const w of [32, 30, 28, 32]) s().addStrip({ length: w * IN });
    s().setStrip(s().strips[3].id, { kind: 'stone' });
    layAll();
    // 32 + 30 + 28 = 90 of 98 1/2 in.
    expect(short()).toEqual([
      ['Flat edge strip', 1, 'length (8 ft 2 1/2 in)', '32 in + 30 in + 28 in'],
      ['Stone threshold', 1, 'piece (32 in)', 'one doorway'],
    ]);
  });
  it('is in the order, its text and CSV and the estimate, in feet and metres, and within the AI’s limits', () => {
    for (const system of ['imperial', 'metric'] as const) {
      reset();
      plain();
      s().setSystem(system);
      for (const [kind, mm] of [['flat', 812.8], ['reducer', 3000], ['t-bar', 900], ['stone', 9999]] as const) {
        s().addStrip({ length: mm });
        s().setStrip(s().strips.at(-1)!.id, { kind });
      }
      layAll();
      const { order } = jobNow();
      expect(lines()).toHaveLength(4);
      for (const m of lines()) {
        expect(m.unit.length).toBeLessThanOrEqual(24);
        expect(`${m.name} ${m.unit} ${m.need} ${m.how}`).not.toMatch(/NaN|undefined|null/);
        if (system === 'metric') expect(`${m.unit} ${m.need}`).not.toMatch(/ in\b|ft/);
        expect(orderText(order, 'x')).toContain(`- ${m.name}: ${m.qty} ${m.unit}`);
        expect(orderCsv(order, 'x')).toContain(m.name);
        expect(estimateJob()!.lines.find((l) => l.item === m.name)).toMatchObject({ quantity: m.qty, unit: m.unit, counts: 'strip' });
      }
      expect(lines().find((m) => m.name === 'Reducer strip')!.how).toContain('joint');
    }
  });
  it('changes nothing else: tile, thinset, the option’s fingerprint', () => {
    plain();
    layAll();
    const surfaces = () => JSON.stringify(captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces);
    const was = [surfaces(), jobNow().materials];
    s().addStrip({ length: 800 });
    expect(surfaces()).toBe(was[0]);
    expect(jobNow().materials.filter((m) => m.item !== 'strip')).toEqual(was[1]);
  });
  it('My prices: one by the floor’s area is not bought as well, nor an AI line for the same', () => {
    plain();
    s().addStrip({ length: 800 });
    setList({ name: 'Transition strip' }, { name: 'Edge trim' });
    layAll();
    const names = jobNow().materials.map((m) => m.name);
    expect(names).toContain('Flat edge strip');
    expect(names).not.toContain('Transition strip');
    expect(names).toContain('Edge trim');
    const option = { surfaces: captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces, prices: { tile: {}, labour: null } };
    const filled = fillOption(option, usePriceListStore.getState().list, 'ft2', () => 'x', 0, jobNow().materials);
    expect(filled.prices.items!.some((i) => /Transition/.test(i.label))).toBe(false);
    expect(filled.notes.join(' ')).toContain('Flat edge strip, 1 length');
    const app = estimateJob()!.lines;
    expect(appCounts({ item: 'T-molding transition', category: 'other' }, app)).toBe(true);
    expect(appCounts({ item: 'Knee pads', category: 'other' }, app)).toBe(false);
    s().deleteStrip(s().strips[0].id);
    expect(jobNow().materials.map((m) => m.name)).toContain('Transition strip');
    expect(appCounts({ item: 'T-molding transition', category: 'other' }, estimateJob()!.lines)).toBe(false);
  });
  it('an option whose rooms have changed says that they are not counted', () => {
    plain();
    s().addStrip({ length: 800 });
    layAll();
    const { surfaces } = captureSurfaces(captureStateNow(), useOrderStore.getState());
    expect(leftOutNote(jobExtras(surfaces))).toBeNull();
    plain();
    store.setState({ room: { width: 9 * FT, height: 10 * FT } });
    layAll();
    expect(leftOutNote(jobExtras(surfaces))).toContain('doorway strips');
  });
  it.each([['Marble saddle', true], ['T-molding', true], ['Carpet strip', true], ['Schluter RENO-T transition', true], ['Edge trim', false], ['Backer board', false], ['Tack strips', false], ['T-square', false]])('%s: %s', (n, want) => expect(isStrip(n)).toBe(want));
});

describe('a floor that is not counted', () => {
  it('a strip on the floor the app opened with makes it one to count, beside walls or stairs', () => {
    for (const add of [() => s().addRun('shower'), () => s().addStair()]) {
      reset();
      s().addStrip({ length: 800 });
      add();
      layAll();
      expect(captureStateNow().floorOff).toBe(false);
      expect(lines()).toHaveLength(1);
    }
  });
  it('left out by hand: its strips are not bought, nor in the estimate', () => {
    plain();
    s().addStrip({ length: 800 });
    s().addRun('shower');
    layAll();
    expect(lines()).toHaveLength(1);
    useOrderStore.getState().setFloor(false);
    expect(lines()).toEqual([]);
    expect(JSON.stringify(estimateJob())).not.toMatch(/strip/i);
    useOrderStore.getState().setFloor(true);
    expect(lines()).toHaveLength(1);
  });
});

it('thirty doorways: every length is on the list, and the AI’s requests fit, with no length cut short', () => {
  plain();
  for (let i = 0; i < MAX_STRIPS; i++) s().addStrip({ length: (90 + i / 16) * IN });
  layAll();
  expect(lines()[0].need.split(' + ')).toHaveLength(MAX_STRIPS);
  const { job } = estimateJob()!;
  const sent = (x: unknown) => JSON.parse(JSON.stringify(x));
  expect(EstimateIn.safeParse(sent(buildEstimateRequest({ tile: 4, tileUnit: 'tile', adhesive: 0.6, grout: 2, labour: 55 }, '$'))).error?.issues ?? []).toEqual([]);
  expect(BriefIn.safeParse(sent(buildBriefRequest())).error?.issues ?? []).toEqual([]);
  const said = job.facts.find((f) => f.label === 'Doorway strips')!.value;
  expect(said.match(/ in\b/g)).toHaveLength(MAX_STRIPS);
  expect(said).toMatch(/ in$/);
});
it('doorways of one width are said once', () => {
  plain();
  for (const w of [32, 32, 32, 30]) s().addStrip({ length: w * IN });
  layAll();
  expect(short()[0][3]).toBe('3 × 32 in + 30 in');
});

describe('at a plan’s door', () => {
  it('follows the door’s width, and goes with the door; undo brings both back', () => {
    twoRooms();
    expect(s().addStrip({ openingId: 'nope', kind: 'flat' })).toBe(false);
    expect(s().addStrip({ openingId: door().id, kind: 't-bar' })).toBe(true);
    expect(s().addStrip({ openingId: door().id, kind: 'flat' })).toBe(false);
    s().updateOpening(door().id, { roughWidth: 36 * IN });
    layAll();
    expect(short()).toEqual([['T-bar strip', 1, 'length (8 ft 2 1/2 in)', '36 in']]);
    s().setStrip(s().strips[0].id, { length: 34 * IN });
    expect(short()[0][3]).toBe('34 in');
    s().setStrip(s().strips[0].id, { length: undefined });
    expect(short()[0][3]).toBe('36 in');
    s().deleteOpening(door().id);
    expect(lines()).toEqual([]);
    expect(projectPayload().mix).toBeNull();
    s().undoShape();
    layAll();
    expect(short()[0][3]).toBe('36 in');
  });
  it('is named for its rooms, on both of their sheets, once in the job', () => {
    twoRooms();
    const [a, b] = s().plan!.rooms;
    expect(doorName(s(), door())).toBe(`${a.name} – ${b.name}`);
    s().addStrip({ openingId: door().id, kind: 'reducer' });
    layAll();
    const { rooms } = sheetRooms(s(), false, null);
    expect(rooms.map((r) => /^Reducer strip [\d /]+ in$/.test(r.strips ?? ''))).toEqual([true, true]);
    expect(lines()[0].qty).toBe(1);
    expect(JSON.stringify(estimateJob()!.job.facts)).toContain('Reducer strip');
  });
});

describe('kept', () => {
  const trip = async () => {
    const payload = projectPayload();
    const r = await parseFile(toFile(payload));
    expect(r.ok ? '' : r.message).toBe('');
    expect(r.ok && r.payload).toEqual(JSON.parse(JSON.stringify(payload)));
    return { id: 'p', ...(r.ok ? r.payload : payload) } as never;
  };
  it('each edit is a step to undo and redo, and the tiles stay laid', () => {
    plain();
    layAll();
    s().addStrip({ length: 800 });
    s().setStrip(s().strips[0].id, { kind: 'stone' });
    s().deleteStrip(s().strips[0].id);
    s().undoShape();
    expect(s().strips[0].kind).toBe('stone');
    s().undoShape();
    expect(s().strips[0].kind).toBe('flat');
    s().undoShape();
    expect(s().strips).toEqual([]);
    expect(s().layout).not.toBeNull();
    s().redoShape();
    expect(s().strips).toHaveLength(1);
  });
  it('in a file and back, one room and a plan, and not on the next project', async () => {
    const next = projectPayload();
    for (const inPlan of [false, true]) {
      reset();
      if (inPlan) {
        twoRooms();
        s().addStrip({ openingId: door().id, kind: 'stone' });
      }
      s().addStrip({ length: 810.5 });
      s().addStair();
      const was = s().strips;
      const dto = await trip();
      reset();
      expect(applyProject(dto)).toMatchObject({ ok: true });
      expect(s().strips).toEqual(was);
      expect(s().stairs).toHaveLength(1);
      expect(applyProject({ id: 'n', ...next } as never)).toMatchObject({ ok: true });
      expect(s().strips).toEqual([]);
    }
  });
  it('through a room made a plan, and not into an empty plan', () => {
    plain();
    s().addStrip({ length: 800 });
    s().convertToPlan();
    expect(s().strips).toHaveLength(1);
    s().startEmptyPlan();
    expect(s().strips).toEqual([]);
  });
  it('malformed ones are left out, the rest opened; no more than the limit', () => {
    const ok: DoorStrip = { id: 'a', kind: 'flat', length: 800 };
    expect(parseStrips([ok, { ...ok }, { id: 'b', kind: 'gold', length: 800 }, { id: 'c', kind: 'flat' }, { id: 'd', kind: 'flat', length: 5 }, null, { id: 'e', kind: 'stone', openingId: 'o' }, { id: 'f', kind: 'flat', openingId: 'o' }])).toEqual([ok, { id: 'e', kind: 'stone', openingId: 'o' }]);
    expect(parseStrips('x')).toEqual([]);
    for (let i = 0; i < MAX_STRIPS + 2; i++) s().addStrip({ length: 800 });
    expect(s().strips).toHaveLength(MAX_STRIPS);
    s().setStrip(s().strips[0].id, { length: 5 });
    expect(s().strips[0].length).toBe(100);
  });
});
