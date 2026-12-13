import { describe, expect, it } from 'vitest';
import { costOption, formatMoney, lenQty } from '../src/components/Proposal/math';
import { EMPTY_PRICE_LIST, isEmptyList, listsEqual, parsePriceList } from '../src/components/Proposal/priceList';
import { DraftSchema, SnapshotSchema, type ExtraItem, type OptionPrices, type OptionSurface } from '../src/components/Proposal/types';

// 027 — the price list, and 022's arithmetic extended with wall labour and items.

const FT2 = 92_903.04;

const floor: OptionSurface = {
  id: 'r1',
  kind: 'floor',
  name: 'Bathroom',
  areaMm2: Math.round(50 * FT2),
  tile: { width: 304.8, height: 609.6, grout: 3, pattern: 'grid' },
  product: '304.8x609.6',
  look: { color: '#F2EFE9', grout: '#8E8C88' },
  placed: 22,
  orders: [25],
  perBox: 8,
  boxes: 4,
  wastePct: 5,
};
const wall: OptionSurface = {
  ...floor,
  id: 'w1',
  kind: 'wall',
  name: 'Shower',
  areaMm2: Math.round(80 * FT2),
  tile: { width: 76.2, height: 304.8, grout: 2, pattern: 'offset-1/2' },
  product: '76.2x304.8',
  placed: 52,
  orders: [60],
  perBox: null,
  boxes: null,
  trimMm: 18.5 * 304.8,
  niches: 1,
};

describe('price list parsing', () => {
  it('keeps well-formed rows and drops bad ones one by one', () => {
    const l = parsePriceList({
      unit: 'm2',
      products: [
        { id: 'p1', name: 'Porcelain 12x24', width: 304.8, height: 609.6, hex: false, price: 52, per: 'box', perBox: 8, coverage: 15.5 },
        { id: 'p2', name: 'bad', width: -1, height: 1, hex: false, price: 1, per: 'box', perBox: null, coverage: null },
      ],
      labour: { floor: 6.5, wall: 'nine', niche: 175 },
      materials: [{ id: 'm1', name: 'Thinset', kind: 'thinset', unit: 'bag', price: 32.99, coverage: 45, on: 'all' }, { id: 'm2' }],
      supplier: { name: 'Tile Depot', email: 'orders@example.com', extra: 1 },
    });
    expect(l.unit).toBe('m2');
    expect(l.products.map((p) => p.id)).toEqual(['p1']);
    expect(l.labour).toEqual({ floor: 6.5, niche: 175 });
    expect(l.materials.map((m) => m.id)).toEqual(['m1']);
    expect(l.supplier).toEqual({ name: 'Tile Depot', email: 'orders@example.com' });
  });
  it('garbage is an empty list; equality ignores key order', () => {
    expect(parsePriceList('x')).toEqual(EMPTY_PRICE_LIST);
    expect(parsePriceList(null)).toEqual(EMPTY_PRICE_LIST);
    expect(isEmptyList(EMPTY_PRICE_LIST)).toBe(true);
    expect(isEmptyList({ ...EMPTY_PRICE_LIST, labour: { floor: 1 } })).toBe(false);
    expect(listsEqual({ ...EMPTY_PRICE_LIST, labour: { floor: 1, wall: 2 } }, { ...EMPTY_PRICE_LIST, labour: { wall: 2, floor: 1 } })).toBe(true);
    expect(listsEqual(EMPTY_PRICE_LIST, { ...EMPTY_PRICE_LIST, unit: 'm2' })).toBe(false);
  });
  it('caps the list', () => {
    const p = { id: 'p1', name: 'x', width: 300, height: 300, hex: false, price: 1, per: 'tile', perBox: null, coverage: null };
    const l = parsePriceList({ products: Array.from({ length: 70 }, (_, i) => ({ ...p, id: `p${i}` })) });
    expect(l.products).toHaveLength(60);
  });
});

describe('022 compatibility', () => {
  // 022's fixture option (server/test/fixtures/proposal.ts): no 027 field anywhere.
  const surface = { ...floor, id: 'room', areaMm2: 6_000_000, tile: { width: 300, height: 600, grout: 3, pattern: 'grid' }, product: '300x600', placed: 42, orders: [47], perBox: 8, boxes: 6, wastePct: 7.3 };
  const prices = { tile: { '300x600': { amount: 4.5, per: 'tile' as const } }, labour: 40 };
  const extras: ExtraItem[] = [{ id: 'e1', name: 'Underfloor heating', qtyMode: 'fixed', qty: 1, unit: 'job', unitPrice: 600, kind: 'optional-off' }];
  it('costs to the same cent as 022 did', () => {
    // 47 × 4.50 = 211.50; 6 m² × 40 = 240.00; 451.50; tax 8.25 % = 37.25; 488.75; deposit 30 % = 146.63
    const c = costOption({ surfaces: [surface], prices }, extras, { areaUnit: 'm2', taxPct: 8.25, depositPct: 30 });
    expect(c.subtotal).toBe(45150);
    expect(c.tax).toBe(3725);
    expect(c.total).toBe(48875);
    expect(c.deposit).toBe(14663);
    expect(c.job).toEqual([]);
  });
  it('a 022 wall uses the single labour rate', () => {
    const c = costOption({ surfaces: [wall], prices: { tile: {}, labour: 10 } }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    expect(c.groups[0].lines[1]).toMatchObject({ qty: 80, unitPrice: 10, amount: 80000 });
  });
});

describe('wall labour and items', () => {
  it('a wall rate prices walls; null means no wall labour line', () => {
    const c = costOption({ surfaces: [floor, wall], prices: { tile: {}, labour: 6.5, labourWall: 9 } }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    expect(c.groups[0].lines[1]).toMatchObject({ qty: 50, unitPrice: 6.5, amount: 32500 });
    expect(c.groups[1].lines[1]).toMatchObject({ qty: 80, unitPrice: 9, amount: 72000 });
    const none = costOption({ surfaces: [wall], prices: { tile: {}, labour: 6.5, labourWall: null } }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    expect(none.groups[0].lines.map((l) => l.label)).toEqual(['Tiles']);
  });
  it('items sit under their run; others, or a run that is gone, under the job', () => {
    const prices: OptionPrices = {
      tile: {},
      labour: null,
      items: [
        { id: 'i1', surfaceId: 'w1', label: 'Edge trim', qty: 18.5, unit: 'ft', unitPrice: 4.25, source: 'list', ref: 'trim' },
        { id: 'i2', surfaceId: null, label: 'Thinset', qty: 3, unit: 'bags', unitPrice: 32.99, source: 'list', ref: 'material:m1' },
        { id: 'i3', surfaceId: 'gone', label: 'Drain', qty: 1, unit: 'each', unitPrice: 85, source: 'manual' },
      ],
    };
    const c = costOption({ surfaces: [wall], prices }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    expect(c.groups[0].lines.map((l) => [l.label, l.amount])).toEqual([['Tiles', null], ['Edge trim', 7863]]);
    expect(c.job.map((l) => [l.label, l.amount])).toEqual([['Thinset', 9897], ['Drain', 8500]]);
    expect(c.subtotal).toBe(7863 + 9897 + 8500);
  });
  it('lengths in m or ft to 2 dp', () => {
    expect(lenQty(18.5 * 304.8, 'ft2')).toBe(18.5);
    expect(lenQty(2345, 'm2')).toBe(2.35);
  });
});

describe('a worked total, by hand', () => {
  it('floor, shower walls, trim, niche, materials, an optional item, tax and deposit', () => {
    const prices: OptionPrices = {
      tile: { '304.8x609.6': { amount: 52, per: 'box' }, '76.2x304.8': { amount: 1.1, per: 'tile' } },
      labour: 6.5,
      labourWall: 9,
      items: [
        { id: 'i1', surfaceId: 'w1', label: 'Edge trim (finished edges)', qty: 18.5, unit: 'ft', unitPrice: 4.25, source: 'list', ref: 'trim' },
        { id: 'i2', surfaceId: 'w1', label: 'Shower niche', qty: 1, unit: 'each', unitPrice: 175, source: 'list', ref: 'niche' },
        { id: 'i3', surfaceId: null, label: 'Tile adhesive (thinset)', qty: 3, unit: 'bags', unitPrice: 32.99, source: 'list', ref: 'material:m1' },
        { id: 'i4', surfaceId: null, label: 'Grout', qty: 2, unit: 'bags', unitPrice: 24.5, source: 'list', ref: 'material:m2' },
      ],
    };
    const extras: ExtraItem[] = [
      { id: 'e1', name: 'Heated floor', qtyMode: 'fixed', qty: 1, unit: 'job', unitPrice: 600, kind: 'optional-on' },
      { id: 'e2', name: 'Sealer', qtyMode: 'fixed', qty: 1, unit: 'job', unitPrice: 45, kind: 'optional-off' },
    ];
    const c = costOption({ surfaces: [floor, wall], prices }, extras, { areaUnit: 'ft2', taxPct: 7.25, depositPct: 25 });
    // Floor:  4 boxes × 52.00 = 208.00;  50 ft² × 6.50 = 325.00
    // Shower: 60 tiles × 1.10 = 66.00;   80 ft² × 9.00 = 720.00
    //         18.5 ft × 4.25 = 78.625 → 78.63;  1 × 175.00 = 175.00
    // Job:    3 × 32.99 = 98.97;  2 × 24.50 = 49.00
    // Heated floor (ticked) 600.00; sealer not ticked
    // Subtotal 2,320.60; tax 7.25 % = 168.2435 → 168.24; total 2,488.84; deposit 25 % = 622.21
    const amounts = [...c.groups.flatMap((g) => g.lines), ...c.job].map((l) => l.amount);
    expect(amounts).toEqual([20800, 32500, 6600, 72000, 7863, 17500, 9897, 4900]);
    expect(c.subtotal).toBe(232060);
    expect(c.tax).toBe(16824);
    expect(c.total).toBe(248884);
    expect(c.deposit).toBe(62221);
    expect(formatMoney(c.total, '$')).toBe('$2,488.84');
    // Ticking the sealer moves the subtotal by exactly its amount.
    const t = costOption({ surfaces: [floor, wall], prices }, extras, { areaUnit: 'ft2', taxPct: 7.25, depositPct: 25 }, new Set(['e1', 'e2']));
    expect(t.subtotal - c.subtotal).toBe(4500);
  });
});

describe('client schemas accept 027 fields', () => {
  it('a draft with a price list, items, wall rate, trim, niches and a before photo', () => {
    const d = {
      v: 1,
      currency: '$',
      areaUnit: 'ft2',
      client: { name: '', address: '' },
      options: [
        {
          id: 'oa1b2c3d4',
          name: 'A',
          note: '',
          capturedAt: '2026-12-13T10:00:00.000Z',
          geometrySig: 'x',
          surfaces: [floor, wall],
          pictures: { plan: null, walls: [] },
          prices: { tile: {}, labour: 6.5, labourWall: 9, items: [{ id: 'i1', surfaceId: 'w1', label: 'Edge trim', qty: 18.5, unit: 'ft', unitPrice: 4.25, source: 'list', ref: 'trim', edited: true }] },
        },
      ],
      recommended: null,
      extras: [],
      taxPct: 0,
      depositPct: 0,
      included: [],
      excluded: [],
      allowances: [],
      timeline: [],
      validUntil: null,
      notes: '',
      priceList: { ...EMPTY_PRICE_LIST, labour: { floor: 6.5 } },
      before: { photo: 'data:image/jpeg;base64,/9j/AAAA', after: '3d' },
    };
    expect(DraftSchema.safeParse(d).success).toBe(true);
    expect(DraftSchema.safeParse({ ...d, before: { photo: 'data:image/svg+xml;base64,AAAA', after: 'plan' } }).success).toBe(false);
    expect(DraftSchema.safeParse({ ...d, priceList: { ...EMPTY_PRICE_LIST, secret: 1 } }).success).toBe(false);
  });
  it('a snapshot never carries a price list', () => {
    const shape = SnapshotSchema.shape as Record<string, unknown>;
    expect('priceList' in shape).toBe(false);
    expect('before' in shape).toBe(true);
  });
});

describe('the "after" picture', () => {
  it('3D takes the first 3D picture (a run with its floor); plan otherwise or as the fallback', async () => {
    const { afterPicture } = await import('../src/components/Proposal/BeforeAfterBlock');
    const walls = [{ name: 'Shower', url: 'data:w' }, { name: 'Bathroom floor', url: 'data:f' }];
    expect(afterPicture({ plan: 'data:p', walls }, '3d')).toEqual({ url: 'data:w', name: 'Shower' });
    expect(afterPicture({ plan: 'data:p', walls: [walls[1]] }, '3d')).toEqual({ url: 'data:f', name: 'Bathroom floor' });
    expect(afterPicture({ plan: 'data:p', walls: walls.slice(0, 1) }, '3d')).toEqual({ url: 'data:w', name: 'Shower' });
    expect(afterPicture({ plan: 'data:p', walls }, 'plan')).toEqual({ url: 'data:p', name: null });
    expect(afterPicture({ plan: 'data:p', walls: [] }, '3d')).toEqual({ url: 'data:p', name: null });
    expect(afterPicture({ plan: null, walls: walls.slice(0, 1) }, 'plan')).toEqual({ url: 'data:w', name: 'Shower' });
    expect(afterPicture({ plan: null, walls: [] }, '3d')).toBeNull();
  });
});
