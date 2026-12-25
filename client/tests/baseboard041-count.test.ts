import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Baseboard, SheetSetting } from '@tileflow/geometry';
import { estimateJob } from '../src/ai/job';
import { statsDto } from '../src/api/ai';
import { captureSurfaces, geometrySig } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { optionFigures } from '../src/components/Proposal/math';
import { EMPTY_PRICE_LIST } from '../src/components/Proposal/priceList';
import { SurfaceSchema } from '../src/components/Proposal/types';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { bufferOf, useOrderStore } from '../src/store/orderStore';
import { baseTilesIn, tileTotals } from '../src/store/planHelpers';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { layoutOrder, lineBoxes, productLines, rowOrders } from '../src/utils/order';
import { FLOORS, FT, IN, layAll, reset, s, twoRooms } from './helpers041';
import { appFigures, setUp as setUp037 } from './helpers037';

// 041 R4 — a baseboard is one more product, and every list agrees on it.

const BASE: Baseboard = { on: true, height: 4 * IN, source: 'floor', corner: 'mitre' };
const OWN: Baseboard = { ...BASE, source: 'own', tile: { width: 12 * IN, height: 3 * IN } };
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);
const surfaces = () => captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces;
const order = () => appFigures().order;
const lines = () => productLines(s().layout!, s().tileConfig, 10);
const room = (base: Baseboard | null, w = 10, h = 12) => {
  store.setState({ room: { width: w * FT, height: h * FT }, alignment: 'center-tile', tileConfig: { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' } });
  s().setBaseboard(base);
  layAll();
};

beforeEach(() => reset());
afterAll(reset);

describe('cut from the floor tile', () => {
  it('rounds up once with the floor, whatever the room', () => {
    for (let w = 5; w < 16; w++) {
      reset();
      room(BASE, w, w + 1.5);
      const l = s().layout!;
      const [floor, base] = lines();
      expect(floor.order).toBe(Math.ceil(((l.fullTileCount + l.cutTileCount) * 110) / 100 - 1e-9));
      const all = l.fullTileCount + l.cutTileCount + l.base!.result.fullTileCount + l.base!.result.cutTileCount;
      expect(floor.order + base.order).toBe(Math.ceil((all * 110) / 100 - 1e-9));
      expect(layoutOrder(l, 10)).toBe(floor.order + base.order);
      expect(sum(surfaces().flatMap((x) => x.orders))).toBe(floor.order + base.order);
      expect(statsDto()!.layout.orderQuantity).toBe(floor.order + base.order);
    }
  });

  it('comes from the floor’s boxes: capture, supplier and a price list’s own box size agree', () => {
    let apart = 0;
    for (let perBox = 3; perBox < 14; perBox++) {
      reset();
      room(BASE);
      const loose = surfaces();
      const key = loose[0].product;
      store.setState({ boxSizes: { [key]: perBox } });
      const [f, b] = surfaces();
      const total = sum([...f.orders, ...b.orders]);
      expect(f.boxes! + b.boxes!).toBe(Math.ceil(total / perBox));
      const [lf, lb] = lines();
      expect([lineBoxes(lf, lines(), perBox)!.boxes, lineBoxes(lb, lines(), perBox)!.boxes]).toEqual([f.boxes, b.boxes]);
      if (Math.ceil(sum(b.orders) / perBox) !== b.boxes) apart++;
      const rows = order().tiles;
      expect(rows).toHaveLength(1);
      expect(rows[0].boxes).toBe(f.boxes! + b.boxes!);
      const [w, h] = key.split('x').map(Number);
      const list = { ...EMPTY_PRICE_LIST, products: [{ id: 'p', name: 'Tile', width: w, height: h, hex: false, price: 3, per: 'tile' as const, perBox, coverage: null }] };
      const filled = fillOption({ surfaces: loose, prices: { tile: {}, labour: null } }, list as never, 'ft2').surfaces;
      expect(filled.map((x) => x.boxes)).toEqual([f.boxes, b.boxes]);
    }
    expect(apart).toBeGreaterThan(0);
  });

  it('leaves the floor’s own surface, its area and the proposal’s geometry alone', () => {
    room(null);
    const before = surfaces();
    const area = estimateJob()!.job.facts.find((f) => f.label === 'Floor area');
    s().setBaseboard(BASE);
    layAll();
    const after = surfaces();
    expect(after.map((x) => x.id)).toEqual(['room', 'room:base']);
    expect(after[0]).toEqual(before[0]);
    expect(geometrySig(after)).toBe(geometrySig(before));
    expect(estimateJob()!.job.facts.find((f) => f.label === 'Floor area')).toEqual(area);
    expect(statsDto()!.room.areaMm2).toBe(s().layout!.roomArea);
    for (const x of after) SurfaceSchema.parse(x);
    const products = estimateJob()!.job.products;
    expect(products.map((x) => x.name.split(', ')[1])).toEqual(['floor', 'baseboard']);
    expect(products[0].facts.find((f) => f.label === 'Area')!.value).toBe(area!.value);
    // The card and the extras by the area read the floor alone.
    expect(optionFigures(after).areaMm2).toBe(optionFigures(before).areaMm2);
  });

  it('takes a checkerboard’s strips from the light tile', () => {
    FLOORS.checkerboard();
    s().setBaseboard(BASE);
    layAll();
    const [floor, base] = lines();
    expect(base.orders[0]).toBeGreaterThan(0);
    expect(base.orders[1]).toBe(0);
    expect(base.names).toEqual(floor.names);
    const rows = order().tiles;
    expect(sum(rows.map((r) => r.pieces))).toBe(floor.order + base.order);
    expect(rows).toHaveLength(2);
  });

  it('shares the floor’s sheets', () => {
    store.setState({ room: { width: 6 * FT, height: 7 * FT }, tileConfig: { width: 4 * IN, height: 4 * IN, grout: IN / 8, pattern: 'grid' } });
    s().setBaseboard({ ...BASE, height: 4 * IN });
    layAll();
    const key = surfaces()[0].product;
    useOrderStore.setState({ sheets: { [key]: { pieces: 9 } as SheetSetting } });
    const [f, b] = surfaces();
    const needs = f.sheets!.needs[0] + b.sheets!.needs[0];
    expect(f.sheets!.counts[0] + b.sheets!.counts[0]).toBe(Math.ceil(needs - 1e-4));
  });

  it('is in its rooms’ row of a plan, and the row says how many', () => {
    twoRooms();
    s().setBaseboard(BASE);
    layAll();
    s().setActiveRoom(s().plan!.rooms[1].id);
    s().setBaseboard(BASE);
    layAll();
    const buffer = bufferOf.bind(null, useOrderStore.getState());
    const rows = tileTotals(s().plan!, s().derived, s().roomLayouts, buffer);
    expect(rows).toHaveLength(1);
    expect(rows[0].area).toBeCloseTo(sum(s().plan!.rooms.map((r) => s().roomLayouts[r.id].roomArea)), 3);
    expect(rows[0].rooms).toHaveLength(2);
    const placed = sum(s().plan!.rooms.map((r) => { const l = s().roomLayouts[r.id]; return l.fullTileCount + l.cutTileCount + l.base!.result.fullTileCount + l.base!.result.cutTileCount; }));
    expect(rows[0].tiles).toBe(placed);
    expect(sum(rowOrders(rows[0]))).toBe(Math.ceil((placed * 110) / 100 - 1e-9));
    expect(baseTilesIn(rows[0])).toBeGreaterThan(0);
  });
});

describe('in its own tile', () => {
  it('is a product of its own, at its own overage', () => {
    room(OWN);
    const l = s().layout!;
    const [floor, base] = lines();
    const n = l.base!.result.fullTileCount + l.base!.result.cutTileCount;
    expect(base.order).toBe(Math.ceil((n * 110) / 100 - 1e-9));
    expect(floor.name).toBe('Floor');
    const [f, b] = surfaces();
    expect(b.product).not.toBe(f.product);
    expect(b.areaMm2).toBe(Math.round(l.base!.result.roomArea));
    expect(order().tiles).toHaveLength(2);
    store.setState({ boxSizes: { [b.product]: 11 } });
    expect(surfaces()[1].boxes).toBe(Math.ceil(base.order / 11));
  });

  it('sits beside a border and a rug, their surfaces as they were', () => {
    for (const base of [OWN, BASE]) {
      setUp037('border and rug');
      const before = surfaces();
      expect(before.length).toBe(4);
      s().setBaseboard(base);
      layAll();
      expect(surfaces().slice(0, -1)).toEqual(before);
      expect(surfaces()[4].name).toMatch(/baseboard$/);
      const l = lines();
      expect([l[0].name, l[4].name]).toEqual(['Field', 'Baseboard']);
      expect(layoutOrder(s().layout!, 10)).toBe(sum(l.map((x) => x.order)));
    }
  });
});
