import { SETTING_KEYS } from '@tileflow/geometry';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { captureSurfaces, geometrySig } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { EMPTY_PRICE_LIST } from '../src/components/Proposal/priceList';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { jobExtras } from '../src/hooks/useMaterials';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { bufferOf, useOrderStore } from '../src/store/orderStore';
import { stairTotals } from '../src/store/planHelpers';
import { rowOrders } from '../src/utils/order';
import { materialLines } from '../src/utils/materials';
import { settingChoices, startSetting } from '../src/utils/setting';
import { optionFigures } from '../src/components/Proposal/math';
import { stairLayout } from '../src/store/stairs';
import { stairWaste } from '../src/utils/stairText';
import { appFigures } from './helpers037';
import { IN, layAll, reset, s, twoRooms } from './helpers041';

// 042 — the flight of the spec's hand check: 13 risers, 12 treads, 36 in wide, 12 × 24 laid flat, 10 mm thick.

beforeEach(reset);
afterAll(reset);
const mosaic = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' as const };
const make = (patch = {}) => {
  s().addStair();
  s().setStair(s().stairs[0].id, { thickness: 10, ...patch });
  return s().stairs[0];
};
const surfaces = () => captureSurfaces(captureStateNow(), useOrderStore.getState());

describe('stairs alone', () => {
  it('are the job: no floor, nothing skipped', () => {
    const f = make();
    const { surfaces: x, skipped } = surfaces();
    expect(skipped).toBe(0);
    // 24 + 26 = 50 tiles, + 10 % = 55: the treads' 26.4 → 27, and the risers add 28.
    expect(x.map((q) => [q.id, q.kind, q.name, q.placed, q.orders])).toEqual([
      [`${f.id}:tread`, 'floor', 'Stairs — treads', 24, [27]],
      [`${f.id}:riser`, 'wall', 'Stairs — risers', 26, [28]],
    ]);
    expect(x[0].areaMm2 / (144 * IN * IN)).toBeCloseTo(33, 3);
    expect(x[1].areaMm2 / (144 * IN * IN)).toBeCloseTo((13 * 36 * (180.5 / IN)) / 144, 3);
    expect(x.map((q) => [q.trimMm, q.niches])).toEqual([[undefined, undefined], [Math.round(39 * 12 * IN), 0]]);
    // The card's figure and the proposal's are one.
    expect(optionFigures(x).wastePct).toBeCloseTo(stairWaste(f, stairLayout(f)), 1);
    // Same colour on both, though a wall's own look is kept apart.
    expect(x[1].look).toEqual(x[0].look);
  });
  it('one line to order, boxed once', () => {
    make();
    s().setBoxSize('304.8x609.6', 8);
    const { order, surfaces: x } = appFigures();
    expect(order.tiles.map((t) => [t.pieces, t.boxes, t.name.includes('walls')])).toEqual([[55, 7, false]]);
    expect(x.map((q) => q.boxes)).toEqual([4, 3]);
  });
  it('a mosaic on the risers is its own product, by the sheet', () => {
    make({ riserTile: mosaic });
    useOrderStore.getState().setSheet('50.8x50.8', { pieces: 36, width: 12 * IN, height: 12 * IN });
    const { order, surfaces: x } = appFigures();
    expect(x.map((q) => [q.placed, q.orders])).toEqual([[24, [27]], [884, [973]]]);
    // 973 of 36 is 27.03; by area 23.09 ft² + 10 % is 25.4: the larger, whole.
    expect(order.tiles.map((t) => [t.pieces, t.sheets])).toEqual([[27, null], [973, 28]]);
  });
  it('treads alone carry the trim, and it is priced', () => {
    make({ faces: false });
    const { surfaces: x } = surfaces();
    expect([x.length, x[0].trimMm]).toEqual([1, Math.round(39 * 12 * IN)]);
    const r = fillOption({ surfaces: x, prices: { tile: {}, labour: null } }, { ...structuredClone(EMPTY_PRICE_LIST), labour: { trim: 10 } }, 'ft2');
    expect(r.prices.items!.map((i) => [i.ref, i.qty, i.unitPrice])).toEqual([['trim', 39, 10]]);
    make({});
  });
  it('trim is priced once with both tiled', () => {
    make();
    const r = fillOption({ surfaces: surfaces().surfaces, prices: { tile: {}, labour: null } }, { ...structuredClone(EMPTY_PRICE_LIST), labour: { trim: 10, wall: 20, floor: 15 } }, 'ft2');
    expect(r.prices.items!.map((i) => [i.ref, i.qty])).toEqual([['trim', 39]]);
    expect([r.prices.labour, r.prices.labourWall]).toEqual([15, 20]);
    expect(r.notes.filter((n) => /recapture/.test(n))).toEqual([]);
  });
  it('boxes from My prices are shared too', () => {
    make();
    const list = { ...structuredClone(EMPTY_PRICE_LIST), products: [{ id: 'p', name: 'Porcelain', width: 24 * IN, height: 12 * IN, hex: false, price: 5, per: 'box' as const, perBox: 8, coverage: null }] };
    const r = fillOption({ surfaces: surfaces().surfaces, prices: { tile: {}, labour: null } }, list as never, 'ft2');
    expect(r.surfaces.map((x) => x.boxes)).toEqual([4, 3]);
  });
  it('opened again, an offer with treads in it does not bring the floor in', () => {
    make();
    const p = JSON.parse(JSON.stringify(projectPayload()));
    p.proposal = null;
    reset();
    applyProject({ ...p, id: null });
    layAll();
    expect(surfaces().surfaces.map((x) => x.id.split(':')[1])).toEqual(['tread', 'riser']);
  });
});

describe('with a plan or walls', () => {
  it('are added to them, and theirs do not change', () => {
    twoRooms();
    s().addRun('shower');
    layAll();
    const was = surfaces().surfaces;
    make();
    expect(surfaces().surfaces.slice(0, was.length)).toEqual(was);
    expect(surfaces().surfaces).toHaveLength(was.length + 2);
  });
  it('are rows of the takeoff: one tile one row, the risers’ own beside the walls', () => {
    make();
    const rows = () => stairTotals(s().stairs, bufferOf.bind(null, useOrderStore.getState())).map((r) => [r.region, r.tiles, rowOrders(r), Boolean(r.walls), r.rooms]);
    expect(rows()).toEqual([['Treads and risers', 50, [55], false, ['Stairs']]]);
    s().setStair(s().stairs[0].id, { riserTile: mosaic });
    expect(rows()).toEqual([['Treads', 24, [27], false, ['Stairs']], ['Risers', 884, [973], true, ['Stairs']]]);
  });
});

it('another tile is another option, not another job; another width is', () => {
  const f = make();
  const sig = () => geometrySig(surfaces().surfaces);
  const was = sig();
  s().setTileSizeMM(4 * IN, 4 * IN);
  s().setStair(f.id, { riserTile: mosaic });
  expect(sig()).toBe(was);
  s().setStair(f.id, { width: 1000 });
  expect(sig()).not.toBe(was);
});

describe('setting materials for the job', () => {
  it('start on for the flight, by its name; wet is not guessed', () => {
    make();
    const x = surfaces().surfaces;
    const choices = settingChoices(x, s());
    expect(choices).toEqual([{ id: s().stairs[0].id, name: 'Stairs', kind: 'floor', wet: false, sloped: false, stairs: true }]);
    for (const k of SETTING_KEYS) useOrderStore.getState().setSetting(k, startSetting(k, choices));
    const lines = materialLines(x, {}, null, 'imperial', jobExtras());
    const of = (name: string) => lines.filter((l) => l.name.startsWith(name));
    // By hand: 33 ft² × 1.1 ÷ 15 = 2.4 sheets; 23.10 × 1.1 ÷ 15 = 1.7.
    expect(of('Backer board —').map((l) => l.qty)).toEqual([3, 2]);
    // 39 ft of riser feet; two walls of 12 × 11 in and 13 × 180.5 mm: 39 + 22 + 15.4 = 76.4 ft, + 10 % ÷ 24 = 3.5.
    expect(of('Sealant')[0]).toMatchObject({ qty: 4, need: '76.4 ft of joint' });
    expect(of('Edge trim')[0]).toMatchObject({ qty: 7, need: '39.0 ft' });
    expect(of('Edge trim')[0].how).toMatch(/one piece/);
    expect(of('Waterproofing')).toEqual([]);
    // One thinset line for the tile and the board under the treads.
    expect(of('Thinset')).toHaveLength(1);
    // 50 pieces and 10 %: 55, which 040 words as 56 (50 × 1.1 is a hair over 55 in floating point).
    expect(of('Tile spacers')[0].need).toMatch(/^5[56] spacers$/);
  });
});
