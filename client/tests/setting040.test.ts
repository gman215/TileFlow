import { afterEach, describe, expect, it } from 'vitest';
import type { JobSetting, SettingKey } from '@tileflow/geometry';
import type { EstimateDTO, EstimateLineDTO } from '../../api/_lib/types';
import { buildBriefRequest, buildEstimateRequest } from '../src/api/ai';
import { estimateJob, jobNow } from '../src/ai/job';
import { appCounts, buildEstimateView } from '../src/ai/estimate';
import { fillOption } from '../src/components/Proposal/fill';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { orderCsv, orderText, supplierOrder } from '../src/components/Proposal/supplier';
import { EMPTY_PRICE_LIST, type ListMaterial, type PriceList } from '../src/components/Proposal/priceList';
import { jobExtras } from '../src/hooks/useMaterials';
import { usePriceListStore } from '../src/store/priceListStore';
import { useJointPrefs } from '../src/store/showerPrefs';
import { useOrderStore } from '../src/store/orderStore';
import { leftOutNote, listItem, materialLines } from '../src/utils/materials';
import { settingChoices, settingPlaces, settingReason, startSetting } from '../src/utils/setting';
import { CASES, layAll, reset, s, setUp, store } from './helpers037';

// 040 — the job's other items, from the store's own layouts.

const KEYS: SettingKey[] = ['board', 'membrane', 'primer', 'spacers', 'clips', 'sealant', 'trim'];
const surfacesNow = () => captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces;
const choicesNow = () => settingChoices(surfacesNow(), s());
const turnOn = (...keys: SettingKey[]) => keys.forEach((k) => useOrderStore.getState().setSetting(k, startSetting(k, choicesNow()) as never));
const everywhere = () => {
  turnOn(...KEYS);
  const places = choicesNow().map((c) => c.id);
  const o = useOrderStore.getState();
  o.setSetting('membrane', { places, kind: 'sheet' });
  o.setSetting('sealant', { places });
};
const setList = (...m: Partial<ListMaterial>[]) =>
  usePriceListStore.setState({ list: { ...structuredClone(EMPTY_PRICE_LIST), unit: 'ft2', materials: m.map((x, i) => ({ id: `m${i}`, name: '', kind: 'other', unit: 'box', price: 10, coverage: 50, on: 'all', ...x }) as ListMaterial) } as PriceList });
const items = () => jobNow().materials.filter((m) => m.item).map((m) => m.item);
const line = (item: string) => jobNow().materials.find((m) => m.item === item);

afterEach(() => {
  reset();
  useJointPrefs.setState({ joints: false, exposure: null });
});

describe.each(Object.keys(CASES).flatMap((n) => [[n, 'imperial'], [n, 'metric']] as const))('%s, %s', (name, system) => {
  const start = () => (setUp(name), s().setSystem(system));

  it('with nothing on, the lists and the estimate are 029’s exactly (AC-3.1)', () => {
    start();
    const surfaces = surfacesNow();
    const old = materialLines(surfaces, {}, null, system);
    expect(jobExtras()).toBeNull();
    expect(materialLines(surfaces, {}, null, system, { setting: {}, places: settingPlaces(captureStateNow(), null) })).toEqual(old);
    expect(jobNow().materials).toEqual(old);
    expect(old.some((l) => l.item)).toBe(false);
  });

  it('with everything on, the order, its text and CSV and the estimate have the same lines (AC-4.1), whole and never nought', () => {
    start();
    everywhere();
    const { materials, order } = jobNow();
    expect(items()).toEqual(expect.arrayContaining(['membrane', 'corner-tape', 'primer', 'sealant']));
    for (const m of materials) {
      expect(Number.isInteger(m.qty) && m.qty > 0).toBe(true);
      expect(m.unit.length).toBeLessThanOrEqual(24);
      expect(`${m.name} ${m.unit} ${m.need} ${m.how}`).not.toMatch(/NaN|undefined|null|\b0\.0\b/);
      expect(`${m.unit} ${m.need}`).not.toMatch(system === 'metric' ? /\b(ft|in|gal|lb|oz)\b/ : /\b(mm|kg|m²|mL|L)\b/);
    }
    const want = materials.map((m) => [m.name, m.qty, m.unit]);
    expect(order.materials.map((m) => [m.name, m.qty, m.unit])).toEqual(want);
    for (const m of materials) {
      expect(orderText(order, 'x')).toContain(`- ${m.name}: ${m.qty} ${m.unit}`);
      expect(orderCsv(order)).toContain(m.name);
    }
    const est = estimateJob()!;
    expect(est.lines.filter((l) => l.id.startsWith('material:')).map((l) => [l.item, l.quantity, l.unit])).toEqual(want);
    expect(est.lines.filter((l) => /^(trim|sealant)/.test(l.id))).toEqual([]);
    expect(buildEstimateRequest({ tile: 4, tileUnit: 'tile', adhesive: 0.6, grout: 2, labour: 55 }, '$')).not.toBeNull();
  });
});

describe('nothing twice (R2)', () => {
  it('a shower floor with its walls: no board under the mud, the floor joint once', () => {
    setUp('mosaic on sheets, floor and niche');
    const run = s().wallRuns[0].id;
    turnOn('board', 'membrane', 'sealant', 'spacers', 'clips');
    const o = useOrderStore.getState().setting!;
    expect(o).toMatchObject({ board: { places: [run] }, membrane: { places: ['room', run] }, sealant: { places: ['room', run] } });
    useOrderStore.getState().setSetting('board', { places: ['room', run], sheet: 'small' });
    expect(jobNow().materials.filter((m) => m.item === 'board').map((m) => m.how)).toEqual(['for Shower walls; incl. 10 % for cuts']);
    const places = settingPlaces(captureStateNow(), null);
    const floor = places.find((p) => p.id === 'room')!;
    const wall = places.find((p) => p.id === run)!;
    expect(floor.sloped).toBe(true);
    // The run's bottom edge is on the shower floor's: only what is longer than it is added.
    const mm = floor.edge + floor.field + wall.corners + Math.max(0, wall.edge - floor.edge);
    expect(line('sealant')!.need).toBe(`${(mm / 304.8).toFixed(1)} ft of joint`);
  });

  it('016’s sealant length goes only where the tubes have it', () => {
    setUp('shower floor');
    useJointPrefs.setState({ joints: true });
    const order = () => buildBriefRequest()!.stats.job!.facts.find((f) => f.label === 'Also order for the shower')!.value;
    const est = () => estimateJob()!.lines.filter((l) => l.counts === 'sealant').map((l) => l.item);
    expect(order()).toContain('joint sealant');
    expect(est()).toEqual(['Joint sealant']);
    useOrderStore.getState().setSetting('sealant', { places: [] });
    expect(est()).toEqual(['Joint sealant']);
    useOrderStore.getState().setSetting('sealant', { places: ['room'] });
    expect(order()).not.toContain('sealant');
    expect(est()).toEqual(['Sealant']);
  });

  it('trim is in lengths in place of 027’s, and My prices still prices it by the length', () => {
    setUp('wall run, niche in another tile');
    const before = estimateJob()!.lines.find((l) => l.id === 'trim')!;
    turnOn('trim');
    const ft = Number(line('trim')!.need.split(' ')[0]);
    expect(ft).toBeCloseTo(before.quantity, 1);
    expect(line('trim')).toMatchObject({ qty: Math.ceil((before.quantity * 1.1) / 8), unit: 'lengths (8 ft)' });
    usePriceListStore.setState({ list: { ...structuredClone(EMPTY_PRICE_LIST), unit: 'ft2', labour: { trim: 3 } } });
    const trims = estimateJob()!.lines.filter((l) => l.counts === 'trim');
    expect(trims).toHaveLength(1);
    expect(trims[0].price).toEqual({ by: 'list', rate: 3, qty: before.quantity, unit: 'ft' });
  });

  it('a product in My prices is the one bought, where it is used', () => {
    setUp('single room');
    everywhere();
    expect(items()).toContain('board');
    setList({ name: 'HardieBacker 1/4' }, { name: 'Mesh joint tape' }, { name: 'Backer screws' }, { name: 'Silicone' }, { name: 'RedGard', kind: 'membrane' }, { name: 'Kerdi-Band' }, { name: 'Leveling clips' }, { name: '1/8 spacers' }, { name: 'ECO Prim primer' });
    expect(items()).toEqual([]);
    setList({ name: 'Silicone', on: 'wall' }, { name: 'Grout sealer' });
    expect(items()).toEqual(expect.arrayContaining(['board', 'sealant', 'primer']));
  });

  it('a product in My prices takes its own line only: its screws, tape and mortar are still counted', () => {
    setUp('single room');
    turnOn('board');
    const bags = () => jobNow().materials.filter((m) => m.kind === 'thinset').map((m) => m.need);
    const [screws, tape, mortar] = [line('screws')!.need, line('board-tape')!.need, bags()];
    setList({ name: 'HardieBacker 1/4' });
    expect(items()).toEqual(['screws', 'board-tape']);
    expect([line('screws')!.need, line('board-tape')!.need, bags()]).toEqual([screws, tape, mortar]);
    setUp('wall run, niche in another tile');
    const run = s().wallRuns[0].id;
    useOrderStore.getState().setSetting('membrane', { places: [run], kind: 'sheet' });
    const [corner, bed] = [line('corner-tape')!.need, bags()];
    setList({ name: 'Kerdi', kind: 'membrane' });
    expect(items()).toEqual(['corner-tape']);
    expect([line('corner-tape')!.need, bags()]).toEqual([corner, bed]);
  });

  it('a product used on the floor alone leaves the walls’ sealant and trim, and the other way round', () => {
    setUp('mosaic on sheets, floor and niche');
    const run = s().wallRuns[0].id;
    turnOn('sealant', 'trim');
    const ft = () => Number(line('sealant')?.need.split(' ')[0] ?? 0);
    const [all, trim] = [ft(), line('trim')!.need];
    setList({ name: 'Silicone', on: 'floor' }, { name: 'Bullnose', on: 'floor' });
    const walls = ft();
    expect(line('trim')!.need).toBe(trim);
    setList({ name: 'Silicone', on: 'wall' }, { name: 'Bullnose', on: 'wall' });
    const floor = ft();
    expect(line('trim')).toBeUndefined();
    expect(walls).toBeGreaterThan(0);
    expect(floor).toBeGreaterThan(0);
    // The joint between them is one of the two's, never both's or neither's.
    expect(walls + floor).toBeCloseTo(all, 0);
    expect(run).toBeTruthy();
  });

  it('tells products apart by name', () => {
    const is = (name: string, kind: ListMaterial['kind'] = 'other') => listItem({ name, kind });
    expect(['Schluter Ditra', 'Uncoupling membrane', 'Crack isolation membrane', 'Grout sealer', 'Schluter'].map((n) => is(n))).toEqual([null, null, null, null, null]);
    expect([is('Ditra', 'membrane'), is('', 'membrane'), is('RedGard waterproofing and crack prevention membrane', 'membrane'), is('Kerdi', 'membrane')]).toEqual([null, 'membrane', 'membrane', 'membrane']);
    expect(['Kerdi-Band', 'Kerdi-Board', 'Schluter Jolly', 'Waterproof backer board', 'Hydro Ban'].map((n) => is(n))).toEqual(['corner-tape', 'board', 'trim', 'board', 'membrane']);
    // An uncoupling mat does not waterproof a shower.
    setUp('single room');
    useOrderStore.getState().setSetting('membrane', { places: ['room'], kind: 'liquid' });
    setList({ name: 'Ditra', kind: 'membrane' });
    expect(items()).toEqual(['membrane']);
  });

  it('board and sheet membrane are set in mortar that is rounded with the tile’s', () => {
    setUp('single room');
    const bags = () => jobNow().materials.filter((m) => m.kind === 'thinset').reduce((a, m) => a + m.qty, 0);
    const alone = bags();
    turnOn('board');
    expect(bags()).toBeGreaterThan(alone);
    expect(line('board')!.how).toContain('the mortar under it is in the thinset');
    setList({ kind: 'thinset', unit: 'bag', coverage: 40 });
    expect(line('board')!.how).toContain('your thinset coverage may not include');
  });

  it('a plan wall with cement board toward the room needs none; the other walls do', () => {
    reset();
    s().startEmptyPlan();
    s().addRoomRect({ x: 2000, y: 1000 }, { x: 5000, y: 4000 });
    const roomId = s().plan!.rooms[0].id;
    s().setActiveRoom(roomId);
    const walls = s().plan!.walls.map((w) => w.id);
    expect(s().addRunFromPlan(roomId, walls.slice(0, 2))).toBe(true);
    layAll();
    const run = s().wallRuns[0].id;
    useOrderStore.getState().setSetting('board', { places: [run], sheet: 'small' });
    const sheets = () => Number(line('board')?.need.split(' ')[0] ?? 0);
    const both = sheets();
    s().setWallAssembly(walls[0], 'wet-2x4');
    s().setActiveRoom(roomId);
    layAll();
    const sides = [sheets()];
    store.setState({ plan: { ...s().plan!, walls: s().plan!.walls.map((w) => (w.id === walls[0] ? { ...w, flipped: !w.flipped } : w)) } });
    sides.push(sheets());
    // Cement board is on one side of a wet wall: facing the room it is taken off, turned round it is not.
    expect(Math.min(...sides)).toBeCloseTo(both / 2, 0);
    expect(Math.max(...sides)).toBeCloseTo(both, 0);
    // The walls stand on the ticked room: its edge is their bottom.
    const o = useOrderStore.getState();
    o.setSetting('sealant', { places: [roomId, run] });
    const [floor, wall] = settingPlaces(captureStateNow(), null);
    expect(wall.onRooms.map((r) => r.id)).toEqual([roomId, roomId]);
    expect(line('sealant')!.need).toBe(`${((floor.edge + floor.field + wall.corners) / 304.8).toFixed(1)} ft of joint`);
  });
});

describe('the user decides (R3)', () => {
  it('suggests, and starts from, the shower and its walls; a dry room is not wet', () => {
    setUp('shower floor');
    expect(settingReason('membrane', choicesNow(), surfacesNow())).toBe('Floor looks like a wet area');
    expect(jobNow().materials.some((m) => m.item)).toBe(false);
    setUp('single room');
    expect(settingReason('membrane', choicesNow(), surfacesNow())).toBeNull();
    expect(startSetting('membrane', choicesNow())).toEqual({ places: [], kind: 'liquid' });
    turnOn('membrane');
    expect(items()).toEqual([]);
  });
  it('a border and a niche follow their room and run', () => {
    setUp('border and rug');
    expect(choicesNow().map((c) => c.id)).toEqual(['room']);
    setUp('wall run, niche in another tile');
    expect(choicesNow().map((c) => [c.name, c.wet])).toContainEqual(['Shower walls', true]);
  });
});

describe('a proposal option (AC-4.3)', () => {
  it('has the same lines as the design it was captured from, and says what it leaves out once that has changed', () => {
    setUp('single room');
    everywhere();
    const option = surfacesNow();
    const at = () => materialLines(option, {}, null, 'imperial', jobExtras(option));
    expect(at()).toEqual(jobNow().materials);
    expect(leftOutNote(jobExtras(option))).toBeNull();
    store.setState({ room: { width: 4000, height: 5000 } });
    layAll();
    expect(at().filter((m) => m.item).map((m) => m.item)).toEqual(['primer', 'spacers', 'clips']);
    expect(leftOutNote(jobExtras(option))).toBe('Not counted: backer board, waterproofing, sealant, edge trim. The rooms or walls have changed since this option was captured; capture it again to count them.');
  });
  it('filling prices names what has no price, and adds no $0 line', () => {
    setUp('single room');
    turnOn('board', 'spacers');
    const option = { surfaces: surfacesNow(), prices: { tile: {}, labour: null, items: [] } };
    const list = { ...structuredClone(EMPTY_PRICE_LIST), unit: 'ft2' as const };
    expect(fillOption(option as never, list, 'ft2', undefined, 0, materialLines(option.surfaces, {}, null, 'imperial')).notes.join()).not.toContain('On the order');
    const r = fillOption(option as never, list, 'ft2', undefined, 0, jobNow().materials);
    expect(r.prices.items).toBeUndefined();
    expect(r.notes.find((n) => n.startsWith('On the order'))).toMatch(/Backer board, \d+ sheets \(3 × 5 ft\); .*Tile spacers, \d+ bags? \(100\)/);
  });
});

describe('the model’s lines (AC-4.2)', () => {
  const NAMED: Record<SettingKey, string[]> = {
    board: ['Cement backer board', '1/2 in cement board', 'Backer board screws', 'Alkali-resistant mesh tape', 'Durock'],
    membrane: ['Waterproofing membrane', 'Liquid waterproofing (RedGard)'],
    primer: ['Primer', 'Bonding primer for tile'],
    spacers: ['Tile spacers', 'Spacers 1/8 in'],
    clips: ['Tile leveling clips', 'Levelling system wedges', 'Leveling spacers'],
    sealant: ['Silicone sealant', '100% silicone caulk'],
    trim: ['Edge trim', 'Schluter profile edging'],
  };
  const other = (item: string): EstimateLineDTO => ({ item, category: 'other', quantity: 2, unit: 'each', unitCost: 5, basis: 'rule', source: 'estimated' });
  const dto = (lineItems: EstimateLineDTO[]): EstimateDTO => ({ lineItems, assumptions: [], confidence: 0.5, notes: '' });

  it.each(KEYS)('%s: left out while the app counts it, kept while it does not', (key) => {
    // Clear of 016's and 027's own lines: a plain floor, with a wall for the trim.
    setUp(key === 'trim' ? 'wall run, niche in another tile' : 'single room');
    if (key !== 'trim') for (const item of NAMED[key]) expect([item, appCounts(other(item), estimateJob()!.lines)]).toEqual([item, false]);
    turnOn(key);
    if (key === 'membrane') useOrderStore.getState().setSetting('membrane', { places: ['room'], kind: 'liquid' });
    if (key === 'sealant') useOrderStore.getState().setSetting('sealant', { places: ['room'] });
    expect(items()).toContain(key);
    const { lines } = estimateJob()!;
    for (const item of NAMED[key]) expect([item, appCounts(other(item), lines)]).toEqual([item, true]);
    for (const k of KEYS) if (k !== key && !(key === 'trim' && k === 'trim')) for (const item of NAMED[k]) expect([key, item, appCounts(other(item), lines)]).toEqual([key, item, false]);
    for (const item of ['Grout sealer', 'Grout float and sponge', 'Uncoupling membrane', 'Tile saw rental', 'Disposal']) expect([item, appCounts(other(item), lines)]).toEqual([item, false]);
  });

  it('with nothing on, a mat in My prices does not leave out the model’s trim or waterproofing', () => {
    setUp('single room');
    setList({ name: 'Schluter Ditra' });
    const { lines } = estimateJob()!;
    for (const item of ['Edge trim', 'Waterproofing membrane', 'Silicone caulk']) expect([item, appCounts(other(item), lines)]).toEqual([item, false]);
  });

  it('an item is asked a price for, and the estimate has it once', () => {
    setUp('single room');
    turnOn('spacers');
    const est = estimateJob()!;
    const l = est.lines.find((x) => x.counts === 'spacers')!;
    expect(est.job.lines!.find((x) => x.id === l.id)!.needsPrice).toBe(true);
    const view = buildEstimateView({ ...dto([other('Tile spacers'), other('Knee pads')]), rates: [{ id: l.id, unitCost: 6 }] }, { tile: 4, tileUnit: 'tile', adhesive: 0.6, grout: 2, labour: 55 }, est)!;
    expect(view.lines.filter((x) => /spacers/i.test(x.item)).map((x) => [x.quantity, x.subtotal])).toEqual([[l.quantity, 6 * l.quantity]]);
    expect(view.lines.map((x) => x.item)).toContain('Knee pads');
  });
});

it('a job with everything on stays inside what the estimate may send', () => {
  setUp('mosaic on sheets, floor and niche');
  everywhere();
  expect(estimateJob()!.lines.length).toBeLessThan(60);
  const setting: JobSetting = useOrderStore.getState().setting!;
  expect(Object.keys(setting)).toHaveLength(7);
  expect(supplierOrder(surfacesNow(), { list: null, attic: {}, boxSizes: {}, unit: 'ft2', sizeName: () => 'x', materials: jobNow().materials }).materials.length).toBeGreaterThan(8);
});
