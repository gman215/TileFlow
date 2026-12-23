import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LayoutResult, SheetSetting } from '@tileflow/geometry';
import { ProposalDraftSchema, ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import before from './fixtures/before035.json';
import { IN, MOSAIC, mosaic, report, reportOf, showerJob } from './helpers035';
import { buildSnapshot, captureSurfaces, fingerprint, isStale, type CaptureState } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { costOption, optionFigures, orderWords } from '../src/components/Proposal/math';
import type { ListProduct, PriceList } from '../src/components/Proposal/priceList';
import { supplierOrder } from '../src/components/Proposal/supplier';
import { DraftSchema, EMPTY_BUSINESS, EMPTY_DRAFT, SnapshotSchema, type OptionSurface, type TilePriceUnit } from '../src/components/Proposal/types';
import { materialLines } from '../src/utils/materials';
import { atticInput, parseAttic } from '../src/utils/order';
import { sheetLines, sheetRows, withSheets } from '../src/utils/sheets';
import { EMPTY_ORDER, parseOrderSettings, useOrderStore, type OrderSettings } from '../src/store/orderStore';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';

// 035 — one count of sheets for the job, on every surface.

const FT2 = 92_903.04;
const SHEET: SheetSetting = { pieces: 36, width: 12 * IN, height: 12 * IN };
const attic = { [MOSAIC]: { count: 40, unit: 'tiles' as const } };
const off: OrderSettings = { ...EMPTY_ORDER, attic };
const on = (s: SheetSetting = SHEET): OrderSettings => ({ ...off, sheets: { [MOSAIC]: s } });
const boxSizes = { [MOSAIC]: 100 };
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);

const initial = store.getState();
beforeEach(() => store.setState(initial, true));
afterEach(() => store.setState(initial, true));

describe('off', () => {
  it('the shower example orders exactly as before 035, with and without a niche in its mosaic', () => {
    for (const [name, niche] of [['shower', false], ['niche', true]] as const) {
      expect(JSON.parse(JSON.stringify(report(showerJob(niche), off))), name).toEqual(before[name]);
      // A setting for another size changes nothing either.
      expect(JSON.parse(JSON.stringify(report(showerJob(niche), { ...off, sheets: { '25x25': SHEET } }))), name).toEqual(before[name]);
    }
  });
  it('an option captured before keeps its order, price and fingerprint with sheets now on', () => {
    const old = before.niche.surfaces as OptionSurface[];
    expect(JSON.parse(JSON.stringify(reportOf(old, on(), boxSizes)))).toEqual(before.niche);
    // …and is not out of date against the same design counted in sheets.
    expect(isStale({ geometrySig: before.niche.sig }, report(showerJob(true), on()).sig)).toBe(false);
  });
});

describe('on', () => {
  it('the shower floor: by the area, not only the pieces', () => {
    const { surfaces, text, csv } = report(showerJob(), on());
    // 15 ft² + 10 % is 16.5 sheets of 1 ft²; 594 ÷ 36 is 16.5 too.
    expect(surfaces[0].sheets).toMatchObject({ pieces: 36, counts: [17], perBox: null });
    expect(surfaces[0]).toMatchObject({ orders: [594], perBox: null, boxes: null });
    expect(surfaces[1]).not.toHaveProperty('sheets');
    expect(text).toContain('17 sheets of 36 · 594 pcs · 17 ft²');
    expect(text).toContain('Spare for repairs — 50.8x50.8: 2 sheets · 40 pcs');
    expect(csv.split('\r\n')[1]).toBe('50.8x50.8 tile,50.8x50.8,,594,,,17,17,sheets,17,36');
    expect(csv.split('\r\n')[2]).toBe('304.8x609.6 tile (walls),304.8x609.6,,92,,,184,92,pcs,,');
  });

  it('the floor and a niche: one order, rounded once', () => {
    const { surfaces, text } = report(showerJob(true), on());
    const m = surfaces.filter((s) => s.sheets);
    expect(m.map((s) => s.id)).toEqual(['room', 'run1:niche']);
    const total = sum(m.flatMap((s) => s.sheets!.counts));
    const needs = m.map((s) => s.sheets!.needs[0]);
    expect(total).toBe(Math.ceil(sum(needs) - 1e-4));
    expect(total).toBeLessThan(sum(needs.map(Math.ceil))); // rounded apart it would be one more
    expect(total * 36).toBeGreaterThanOrEqual(sum(m.flatMap((s) => s.orders)));
    expect(total * SHEET.width! * SHEET.height!).toBeGreaterThanOrEqual(sum(m.map((s) => s.areaMm2 * (1 + s.bufferPct! / 100))) - 1);
    const [l, ...rest] = sheetLines(surfaces);
    expect(rest).toEqual([]);
    expect(l).toMatchObject({ sheets: total, order: 753, on: 'both' });
    expect(sheetLines(surfaces, (id) => id === 'run1:niche')[0]).toMatchObject({ sheets: total, ownOrder: 159, ownNeed: needs[1], others: ['Floor'] });
    expect(text).toContain(`50.8x50.8 tile (floor and walls) · ${total} sheets of 36 · 753 pcs`);
  });

  it('another colour is another product', () => {
    const job = showerJob(true);
    job.finishes = { tiles: { [`w:${MOSAIC}`]: { color: '#2E3C5A' } }, textures: {} };
    const lines = sheetLines(captureSurfaces(job, on()).surfaces);
    expect(lines.map((l) => [l.on, l.sheets])).toEqual([['floor', 17], ['wall', 5]]);
  });

  it('boxes are counted on the job’s sheets', () => {
    const { surfaces } = report(showerJob(true), on({ ...SHEET, perBox: 11 }));
    const m = surfaces.filter((s) => s.sheets);
    expect(m.map((s) => s.boxes)).toEqual([2, 0]);
    expect(m[0].perBox).toBe(396);
    expect(sheetLines(surfaces)[0].boxes).toBe(2);
  });

  it('thinset and grout do not change', () => {
    const lines = (o: OrderSettings) => materialLines(captureSurfaces(showerJob(true), o).surfaces, {}, null, 'imperial');
    expect(lines(on())).toEqual(lines(off));
  });

  it('a checkerboard is two colours on their own sheets; a windmill stays in pieces', () => {
    const lay = (over: Partial<LayoutResult>) => ({ fullTileCount: 73, cutTileCount: 0, roomArea: 2 * FT2, wastePercentage: 1, tiles: [], ...over }) as unknown as LayoutResult;
    const base: CaptureState = { ...showerJob(), wallRuns: [], runLayouts: {} };
    const check = captureSurfaces({ ...base, tileConfig: { ...mosaic, pattern: 'checkerboard' }, layout: lay({ variantCounts: [{ full: 37, cut: 0 }, { full: 36, cut: 0 }] }) }, on()).surfaces;
    expect(sheetLines(check).map((l) => [l.colour, l.sheets])).toEqual([['Light', 2], ['Dark', 2]]);
    const mill = captureSurfaces({ ...base, tileConfig: { ...mosaic, height: 25 * 1, pattern: 'windmill' }, layout: lay({}) }, { ...off, sheets: { '25x50.8': SHEET } }).surfaces;
    expect(mill[0]).not.toHaveProperty('sheets');
  });
});

describe('a plan: two rooms and a niche in one mosaic', () => {
  it('is one total on every surface, where rounding each apart would buy more', () => {
    const job = showerJob(true);
    const room = (id: string, name: string) => ({ id, name, seed: { x: 0, y: 0 }, holes: [], expansionGap: 0, tileConfig: mosaic, alignment: 'optimize', weights: { alpha: 0.7, beta: 0.3 } });
    const lay = (tiles: number, ft2: number) => ({ fullTileCount: tiles, cutTileCount: 0, roomArea: ft2 * FT2, wastePercentage: 1, tiles: [] }) as unknown as LayoutResult;
    const plan = { version: 2, nodes: [], walls: [], assemblies: [], rooms: [room('a', 'Kitchen'), room('b', 'Hall')], groups: [], openings: [], junctions: [] } as unknown as CaptureState['plan'];
    const derived = { rooms: new Map([['a', { status: 'ok' }], ['b', { status: 'ok' }]]) } as unknown as CaptureState['derived'];
    const state: CaptureState = { ...job, plan, derived, layout: null, roomLayouts: { a: lay(337, 10.1), b: lay(171, 5.1) } };
    const order = on({ ...SHEET, perBox: 11 });
    const { surfaces } = captureSurfaces(state, order);
    const [all, ...rest] = sheetLines(surfaces);
    expect(rest).toEqual([]);
    const needs = surfaces.flatMap((s) => s.sheets?.needs ?? []);
    expect(needs).toHaveLength(3);
    expect(all.sheets).toBeLessThan(sum(needs.map(Math.ceil)));
    // Option lines
    expect(sum(surfaces.flatMap((s) => s.sheets?.counts ?? []))).toBe(all.sheets);
    const cost = costOption({ surfaces, prices: { tile: { [MOSAIC]: { amount: 1, per: 'sheet' } }, labour: null } }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    expect(cost.subtotal).toBe(all.sheets * 100);
    // A room's or run's card and page, and the phone
    for (const id of ['a', 'b', 'run1']) {
      const [own] = sheetLines(surfaces, (x) => x === id || x.startsWith(`${id}:`));
      expect([own.sheets, own.boxes], id).toEqual([all.sheets, all.boxes]);
      const [row] = sheetRows([own]);
      expect(row.buy).toMatch(new RegExp(`^\\d+\\.\\d of the job’s ${all.sheets} sheets of 36`));
    }
    // Supplier
    const [line] = supplierOrder(surfaces, { list: null, attic: {}, boxSizes, unit: 'ft2', sizeName: () => 'x' }).tiles;
    expect([line.sheets, line.boxes, line.pieces]).toEqual([all.sheets, all.boxes, all.order]);
    expect(all.sheets * 36).toBeGreaterThanOrEqual(all.order);
  });
});

describe('prices', () => {
  const job = () => captureSurfaces(showerJob(true), on({ ...SHEET, perBox: 11 })).surfaces;
  const cost = (surfaces: OptionSurface[], per: TilePriceUnit, amount: number) =>
    costOption({ surfaces, prices: { tile: { [MOSAIC]: { amount, per } }, labour: null } }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });

  it('charge the whole sheets bought, however they are priced', () => {
    const s = job();
    const n = sheetLines(s)[0].sheets;
    expect(cost(s, 'sheet', 9).subtotal).toBe(n * 900);
    expect(cost(s, 'area', 9).subtotal).toBe(n * 900); // a 12 × 12 in sheet is 1 ft²
    expect(cost(s, 'tile', 0.25).subtotal).toBe(n * 36 * 25);
    expect(cost(s, 'box', 99).subtotal).toBe(2 * 9900);
    expect(cost(s, 'box', 99).groups[2].lines[0]).toMatchObject({ qty: 0, amount: 0, label: 'Tiles (from sheets already counted)' });
    expect(orderWords(optionFigures(s))).toBe(`85 tiles + ${n} sheets (753 tiles)`);
  });
  it('gaps are said, not guessed', () => {
    const noBox = captureSurfaces(showerJob(), on()).surfaces;
    expect(cost(noBox, 'box', 99).groups[0].lines[0].gap).toMatch(/sheets per box/);
    expect(cost(before.shower.surfaces as OptionSurface[], 'sheet', 9).groups[0].lines[0]).toMatchObject({ amount: null, gap: expect.stringMatching(/not on sheets/) });
  });
  it('My prices: per sheet, and boxes from its pieces or area per box', () => {
    const list = (p: Partial<ListProduct>): PriceList => ({
      v: 1, unit: 'ft2', labour: {}, materials: [], supplier: { name: '', email: '' },
      products: [{ id: 'p1', name: 'Hex', width: 2 * IN, height: 2 * IN, hex: false, price: 90, per: 'box', perBox: null, coverage: null, ...p }],
    });
    const surfaces = captureSurfaces(showerJob(true), on()).surfaces;
    const fill = (p: Partial<ListProduct>) => fillOption({ surfaces, prices: { tile: {}, labour: null } }, list(p), 'ft2');
    for (const p of [{ perBox: 396 }, { perBox: 400 }, { coverage: 11 }, { coverage: 10.95 }]) {
      expect(fill(p).surfaces.filter((s) => s.sheets).map((s) => [s.perBox, s.boxes]), JSON.stringify(p)).toEqual([[396, 2], [396, 0]]);
    }
    expect(fill({ perBox: 20 }).surfaces[0].boxes).toBe(null); // less than one sheet: not a box of these
    const each = fill({ per: 'sheet', price: 8 });
    expect(each.prices.tile[MOSAIC]).toEqual({ amount: 8, per: 'sheet' });
    expect(each.surfaces.map((s) => s.sheets?.counts)).toEqual(surfaces.map((s) => s.sheets?.counts));
  });
  it('go through both ends’ schemas, and to the client', () => {
    const surfaces = job();
    const draft = { ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: 'x', surfaces, pictures: { plan: null, walls: [] }, prices: { tile: { [MOSAIC]: { amount: 9, per: 'sheet' as const } }, labour: null } }] };
    expect(DraftSchema.parse(draft)).toEqual(draft);
    expect(ProposalDraftSchema.parse(draft)).toEqual(draft);
    const snap = buildSnapshot(draft, EMPTY_BUSINESS, { projectName: 'P', system: 'imperial', geometry: 'x' });
    expect(SnapshotSchema.parse(snap)).toEqual(snap);
    expect(ProposalSnapshotSchema.parse(snap)).toEqual(snap);
    expect(snap.fingerprint).toBe(fingerprint(draft, 'x'));
  });
});

describe('the setting', () => {
  it('is kept when well formed, and cleared by null or by another project', () => {
    const o = useOrderStore.getState();
    o.load(EMPTY_ORDER);
    o.setSheet(MOSAIC, { ...SHEET, perBox: 10 });
    expect(useOrderStore.getState().sheets).toEqual({ [MOSAIC]: { ...SHEET, perBox: 10 } });
    o.newProject();
    expect(useOrderStore.getState().sheets).toEqual({ [MOSAIC]: { ...SHEET, perBox: 10 } });
    o.setSheet(MOSAIC, null);
    expect(useOrderStore.getState().sheets).toEqual({});
    o.setSheet(MOSAIC, SHEET);
    o.load(parseOrderSettings(null));
    expect(useOrderStore.getState().sheets).toEqual({});
  });
  it('drops what is not', () => {
    const p = (sheets: unknown) => parseOrderSettings({ sheets }).sheets;
    expect(p({ [MOSAIC]: { pieces: 36, width: 300 } })).toEqual({ [MOSAIC]: { pieces: 36 } });
    expect(p({ [MOSAIC]: { pieces: 0 }, bad: SHEET, '1x1': { pieces: 2.5 } })).toBeUndefined();
  });
  it('attic stock can be typed in sheets, kept as tiles', () => {
    expect(parseAttic('2 sheets', 36)).toEqual({ count: 72, unit: 'tiles' });
    expect(parseAttic('2 sheets')).toBe('invalid');
    expect(atticInput({ count: 72, unit: 'tiles' }, 36)).toBe('2 sheets');
    expect(atticInput({ count: 40, unit: 'tiles' }, 36)).toBe('40');
  });
});

it('withSheets returns what it was given when nothing is on sheets', () => {
  const s = before.shower.surfaces as OptionSurface[];
  expect(withSheets(s, {})).toBe(s);
  expect(supplierOrder(s, { list: null, attic: {}, boxSizes: {}, unit: 'ft2', sizeName: () => 'x' }).tiles[0].sheets).toBeNull();
});
