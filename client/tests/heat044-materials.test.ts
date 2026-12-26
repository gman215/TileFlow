import type { HeatSpec } from '@tileflow/geometry';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appCounts } from '../src/ai/estimate';
import { estimateJob, jobNow } from '../src/ai/job';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { EMPTY_PRICE_LIST, type ListMaterial, type PriceList } from '../src/components/Proposal/priceList';
import { orderCsv, orderText } from '../src/components/Proposal/supplier';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { jobExtras } from '../src/hooks/useMaterials';
import { useOrderStore } from '../src/store/orderStore';
import { usePriceListStore } from '../src/store/priceListStore';
import { useJointPrefs } from '../src/store/showerPrefs';
import { heatedRooms, isHeater, isHeatMembrane } from '../src/utils/heat';
import { leftOutNote, materialLines } from '../src/utils/materials';
import { settingPlaces } from '../src/utils/setting';
import { FT, IN, layAll, reset, s, setUp, store } from './helpers037';
import { twoRooms } from './helpers041';

// 044 — what heating buys, and what it does to each of 040's items: a test a row of design.md's table.

const box = (kind: 'tub' | 'vanity', x: number, y: number, width: number, height: number) => ({ kind, x: x * IN, y: y * IN, width: width * IN, height: height * IN });
const FIXTURES = [box('tub', 0, 0, 60, 30), box('vanity', 48, 99, 48, 21)];
const bath = (heat?: Partial<HeatSpec>) => {
  reset();
  store.setState({ room: { width: 8 * FT, height: 10 * FT }, alignment: 'center-tile', tileConfig: { width: 12 * IN, height: 12 * IN, grout: IN / 8, pattern: 'grid' } });
  if (heat) s().setHeat({ system: 'cable-warmup', keepOuts: FIXTURES, ...heat });
  layAll();
};
const mats = () => jobNow().materials;
const heating = () => mats().filter((m) => m.item === 'heating').map((m) => [m.name, m.qty, m.unit]);
const item = (i: string) => mats().filter((m) => m.item === i);
const set = useOrderStore.getState().setSetting;
const setList = (...m: Partial<ListMaterial>[]) =>
  usePriceListStore.setState({ list: { ...structuredClone(EMPTY_PRICE_LIST), unit: 'ft2', materials: m.map((x, i) => ({ id: `m${i}`, name: '', kind: 'other', unit: 'box', price: 10, coverage: 50, on: 'all', ...x }) as ListMaterial) } as PriceList });

beforeEach(reset);
afterEach(() => {
  reset();
  useJointPrefs.setState({ joints: false, exposure: null });
});

describe('the list', () => {
  it('an 8 × 10 ft bathroom', () => {
    bath({});
    // 54.6 ft² can be heated: the 50 ft² cable. 80 ft² of membrane, 88 with cuts: two boxes of 71.8 are all but a 150 ft² roll, so the roll.
    expect(heating()).toEqual([
      ['Heating cable — Warmup DCM-PRO NADCM-C-120-655', 1, 'cable (655 W, 120 V)'],
      ['Floor heating thermostat', 1, 'thermostat (120 V)'],
      ['Uncoupling membrane — DCM-PRO, rolls', 1, 'roll'],
    ]);
    bath({ system: 'cable-schluter' });
    expect(heating()).toEqual([
      ['Heating cable — Schluter DITRA-HEAT DHE HK 120 38', 1, 'cable (475 W, 120 V)'],
      ['Heating cable — Schluter DITRA-HEAT DHE HK 120 16', 1, 'cable (203 W, 120 V)'],
      ['Floor heating thermostat', 1, 'thermostat (120 V)'],
      ['Uncoupling membrane — DITRA-HEAT, sheets', 11, 'sheets'], // 88 / 8.4
    ]);
  });
  it('is the same in the order, its text and CSV and the estimate, in feet and metres', () => {
    for (const system of ['imperial', 'metric'] as const) for (const heat of [{ spare: true }, { system: 'mesh-nuheat' as const }, { system: 'own-cable' as const, sizes: [{ areaMm2: 4e6, watts: 600 }] }]) {
      bath(heat);
      s().setSystem(system);
      const { materials, order } = jobNow();
      const lines = materials.filter((m) => m.item === 'heating');
      expect(lines.length).toBeGreaterThan(1);
      for (const m of lines) {
        expect(Number.isInteger(m.qty) && m.qty > 0).toBe(true);
        expect(m.unit.length).toBeLessThanOrEqual(24);
        expect(`${m.name} ${m.unit} ${m.need} ${m.how}`).not.toMatch(/NaN|undefined|null/);
        expect(`${m.unit} ${m.need} ${m.how}`).not.toMatch(system === 'metric' ? /\bft/ : /m²/);
        expect(orderText(order, 'x')).toContain(`- ${m.name}: ${m.qty} ${m.unit}`);
        expect(orderCsv(order, 'x')).toContain(m.name);
        expect(estimateJob()!.lines.find((l) => l.item === m.name)).toMatchObject({ quantity: m.qty, unit: m.unit, counts: 'heating' });
      }
    }
  });
  it('two rooms on one membrane, a room alone without the job’s lines, a linked room too', () => {
    for (const linked of [false, true]) {
      reset();
      twoRooms(linked);
      for (const r of s().plan!.rooms) {
        s().setActiveRoom(r.id);
        s().setHeat({ system: 'cable-schluter' });
      }
      layAll();
      const rooms = heatedRooms(captureStateNow());
      expect(rooms).toHaveLength(2);
      const cables = rooms.reduce((a, r) => a + r.plan.picks.reduce((b, p) => b + p.count, 0), 0);
      const lines = heating();
      expect(lines.filter(([n]) => /cable —/.test(String(n))).reduce((a, [, q]) => a + Number(q), 0)).toBe(cables);
      expect(lines.find(([n]) => /thermostat/.test(String(n)))![1]).toBe(rooms.reduce((a, r) => a + r.plan.thermostats, 0));
      // One room's surfaces: the mortar of its own heating only.
      const { surfaces } = captureSurfaces(captureStateNow(), useOrderStore.getState());
      const only = surfaces.filter((x) => x.id === rooms[0].id);
      expect(only.length).toBeGreaterThan(0);
      const need = (l: typeof only) => Number(materialLines(l, {}, null, 'imperial', jobExtras()).find((m) => m.kind === 'thinset')!.need.split(' ')[0]);
      expect(need(only)).toBeLessThan(need(surfaces) * 0.6);
    }
  });
  it('off, too small, or not counted: nothing, and every figure as without', () => {
    bath();
    const plain = mats();
    bath({ on: false });
    expect(mats()).toEqual(plain);
    bath({ system: 'own-mat' }); // no size typed yet
    expect(mats()).toEqual(plain);
    bath({});
    store.setState({ layout: null });
    expect(heatedRooms(captureStateNow())).toEqual([]);
  });
  it('is not a tiled surface, nor in an option’s fingerprint', () => {
    bath();
    const surfaces = () => JSON.stringify(captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces);
    const was = surfaces();
    s().setHeat({ keepOuts: FIXTURES });
    expect(surfaces()).toBe(was);
  });
});

it('one cable too big for a thermostat: the line does not say that it is under 15 A', () => {
  bath({ system: 'own-cable', sizes: [{ areaMm2: 50 * FT * FT, watts: 2000 }] }); // 16.7 A
  const t = () => mats().find((m) => m.name === 'Floor heating thermostat')!.how;
  expect(t()).toContain('ask the electrician');
  expect(t()).not.toContain('under 15 A');
  bath({});
  expect(t()).toContain('under 15 A on each');
});

describe('what it does to the other items', () => {
  const both = (key: string, value: object, heat: Partial<HeatSpec> = {}) => {
    const at = (h?: Partial<HeatSpec>) => {
      bath(h);
      set(key as never, value as never);
      return item(key);
    };
    return [at(), at(heat)];
  };
  const places = ['room'];
  const roomId = () => heatedRooms(captureStateNow())[0].id;
  it('backer board: as ticked, and says so with a cable’s membrane only', () => {
    bath({});
    places[0] = roomId();
    const [was, now] = both('board', { places, sheet: 'small' });
    expect(now[0].qty).toBe(was[0].qty);
    expect(now[0].how).toContain('can go straight on the subfloor');
    expect(both('board', { places, sheet: 'small' }, { system: 'mesh-nuheat' })[1]).toEqual(was);
  });
  it('uncoupling membrane: with a cable, not with a mat', () => {
    bath({});
    expect(heating().some(([n]) => /Uncoupling/.test(String(n)))).toBe(true);
    bath({ system: 'mesh-nuheat' });
    expect(heating().some(([n]) => /Uncoupling/.test(String(n)))).toBe(false);
  });
  it('waterproofing: as ticked, over the heating', () => {
    const [was, now] = both('membrane', { places, kind: 'liquid' });
    expect(was).toHaveLength(1);
    expect([now[0].qty, now[0].need]).toEqual([was[0].qty, was[0].need]);
    expect(now[0].how).toContain('goes over the floor heating');
  });
  it('primer, spacers, clips: the same', () => {
    for (const [k, v] of [['primer', { places }], ['spacers', {}], ['clips', {}]] as const) {
      const [was, now] = both(k, v);
      expect(now).toEqual(was);
      if (k === 'primer' || k === 'spacers') expect(was.length).toBeGreaterThan(0);
    }
  });
  it('trim: the same where there is some', () => {
    setUp('wall run with a niche and an accent band');
    set('trim', { stock: 'short' });
    const was = item('trim');
    expect(was.length).toBeGreaterThan(0);
    useOrderStore.getState().setFloor(true);
    layAll();
    s().setHeat({ system: 'cable-warmup' });
    expect(item('heating').length).toBeGreaterThan(0);
    expect(item('trim')).toEqual(was);
  });
  it('sealant: closer field joints on a big floor, unless the user has said', () => {
    const big = (heat: boolean) => {
      reset();
      store.setState({ room: { width: 24 * FT, height: 20 * FT }, alignment: 'center-tile', tileConfig: { width: 12 * IN, height: 12 * IN, grout: IN / 8, pattern: 'grid' } });
      if (heat) s().setHeat({});
      layAll();
      set('sealant', { places });
      return Number(item('sealant')[0].need.split(' ')[0]);
    };
    // 24 × 20 is under 25 ft: only the 88 ft round it. Heated, at 12 ft: one across each way at least, 44 more.
    expect(big(false)).toBeCloseTo(88, 0);
    expect(big(true)).toBeGreaterThan(88 + 43);
    useJointPrefs.setState({ exposure: 'interior' });
    expect(big(true)).toBeCloseTo(88, 0);
    expect(settingPlaces(captureStateNow(), 'interior')).toHaveLength(1);
  });
  it('thinset: more, in the tile’s one line; grout the same', () => {
    const get = (h?: Partial<HeatSpec>) => {
      bath(h);
      const m = mats();
      return { thin: m.filter((x) => x.kind === 'thinset'), grout: m.filter((x) => x.kind === 'grout') };
    };
    const [was, cable, mat] = [get(), get({}), get({ system: 'mesh-nuheat' })];
    const need = (g: typeof was) => Number(g.thin[0].need.split(' ')[0]);
    expect([was, cable, mat].map((g) => g.thin.length)).toEqual([1, 1, 1]);
    expect(need(cable) - need(was)).toBeCloseTo(1.36, 0.9); // 80 × (1/100 + 1/30 − 1/38)
    expect(need(mat) - need(was)).toBeCloseTo(3.2, 0.9); // 80 / 25
    expect(cable.thin[0].how).toContain('floor heating');
    expect(cable.grout).toEqual(was.grout);
  });
});

describe('My prices', () => {
  const surfaces = () => captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces;
  const fill = () => fillOption({ surfaces: surfaces(), prices: { tile: {}, labour: null } }, usePriceListStore.getState().list, 'ft2', undefined, 0, materialLines(surfaces(), {}, usePriceListStore.getState().list, 'imperial', jobExtras()));
  it('a cable or thermostat there is not bought by coverage beside the one that fits', () => {
    bath({});
    setList({ name: 'Heating cable' }, { name: 'Thermostat', coverage: 100 }, { name: 'Sealer' });
    expect(mats().filter((m) => m.source === 'list').map((m) => m.name)).toEqual([expect.stringContaining('Sealer')]);
    expect(heating()).toHaveLength(3);
    const f = fill();
    expect(f.prices.items!.map((i) => i.label).join()).not.toMatch(/Heating|Thermostat/);
    expect(f.notes.join()).toContain('Heating cable — Warmup');
    // With no heating on they are the installer's own business, as before.
    bath();
    setList({ name: 'Heating cable' });
    expect(mats().some((m) => m.source === 'list')).toBe(true);
  });
  it('their membrane for the cable is instead of ours', () => {
    bath({});
    setList({ name: 'Ditra-Heat membrane', kind: 'membrane' });
    expect(heating().map(([n]) => n)).not.toContainEqual(expect.stringMatching(/Uncoupling/));
    setList({ name: 'Ditra on walls', on: 'wall' });
    expect(heating()).toHaveLength(3);
  });
  it('their thinset has it, and the line says it may not', () => {
    bath({});
    setList({ name: 'Mortar', kind: 'thinset', coverage: 40 });
    expect(mats().filter((m) => m.kind === 'thinset')).toHaveLength(1);
    expect(item('heating').at(-1)!.how).toContain('may not include the mortar');
  });
});

it('a captured option whose rooms have changed says that the heating is not counted', () => {
  bath({});
  const { surfaces } = captureSurfaces(captureStateNow(), useOrderStore.getState());
  expect(leftOutNote(jobExtras(surfaces))).toBeNull();
  store.setState({ room: { ...s().room, width: 9 * FT } });
  layAll();
  expect(leftOutNote(jobExtras(surfaces))).toContain('floor heating');
  expect(materialLines(surfaces, {}, null, 'imperial', jobExtras(surfaces)).some((m) => m.item === 'heating')).toBe(false);
});

it('knows heating by its names, and leaves the electrician’s work alone', () => {
  for (const n of ['Heating cable', 'Floor heating mat', 'Heated floor system', 'DITRA-HEAT cable', 'Programmable thermostat', 'Radiant floor kit', 'Floor sensor']) expect(isHeater(n), n).toBe(true);
  for (const n of ['Electrician to connect the heated floor', 'Circuit for floor heating', 'Heat gun', 'DITRA-HEAT membrane', 'Uncoupling mat', 'Rubber mat', 'Thinset']) expect(isHeater(n), n).toBe(false);
  expect(isHeatMembrane('DITRA-HEAT membrane')).toBe(true);
  bath({});
  const app = estimateJob()!.lines;
  const line = (i: string) => ({ item: i, category: 'other' }) as never;
  expect(appCounts(line('Electric floor heating mat'), app)).toBe(true);
  expect(appCounts(line('Uncoupling membrane'), app)).toBe(true);
  expect(appCounts(line('Dedicated circuit for floor heating'), app)).toBe(false);
  bath({ system: 'mesh-nuheat' });
  expect(appCounts(line('Uncoupling membrane'), estimateJob()!.lines)).toBe(false);
});
