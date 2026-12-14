import { describe, expect, it } from 'vitest';
import type { WallPanel } from '@tileflow/geometry';
import { boxesForOrders } from '../src/utils/boxes';
import { boxesByCoverage, convertRate, fillOption, listProductKey, materialQty } from '../src/components/Proposal/fill';
import { runEdges, fingerprint } from '../src/components/Proposal/capture';
import { costOption } from '../src/components/Proposal/math';
import { EMPTY_PRICE_LIST, type PriceList } from '../src/components/Proposal/priceList';
import { EMPTY_DRAFT, type OptionSurface, type ProposalOption } from '../src/components/Proposal/types';

// 027 R2 — filling an option from My prices with the engine's quantities.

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
  perBox: null,
  boxes: null,
  wastePct: 5,
};
const wall: OptionSurface = {
  ...floor,
  id: 'w1',
  kind: 'wall',
  name: 'Shower',
  areaMm2: Math.round(80 * FT2),
  tile: { width: 76.2, height: 304.8, grout: 2, pattern: 'checkerboard' },
  product: '76.2x304.8',
  orders: [30, 30],
  trimMm: 18.5 * 304.8,
  niches: 1,
};

const list: PriceList = {
  v: 1,
  unit: 'ft2',
  products: [
    { id: 'p1', name: 'Porcelain 12x24', width: 609.6, height: 304.8, hex: false, price: 52, per: 'box', perBox: 8, coverage: 15.5 },
    { id: 'p2', name: 'Subway 3x12', width: 76.2, height: 304.8, hex: false, price: 1.1, per: 'tile', perBox: null, coverage: 5.5 },
  ],
  labour: { floor: 6.5, wall: 9, trim: 4.25, niche: 175, drain: 85 },
  materials: [
    { id: 'm1', name: '', kind: 'thinset', unit: 'bag', price: 32.99, coverage: 45, on: 'all' },
    { id: 'm2', name: 'Kerdi', kind: 'membrane', unit: 'roll', price: 120, coverage: 100, on: 'wall' },
  ],
  supplier: { name: '', email: '' },
};

const option = (surfaces: OptionSurface[], prices: ProposalOption['prices'] = { tile: {}, labour: null }) => ({ surfaces, prices });

describe('helpers', () => {
  it('a list product matches by 015 product key, either way round', () => {
    expect(listProductKey(list.products[0])).toBe('304.8x609.6');
    expect(listProductKey({ width: 200, height: 200, hex: true })).toBe('hex200');
  });
  it('rates convert once, to the cent', () => {
    expect(convertRate(6.5, 'ft2', 'ft2', 'area')).toBe(6.5);
    expect(convertRate(6.5, 'ft2', 'm2', 'area')).toBe(69.97); // 6.5 × 10.7639 = 69.965… → 69.97
    expect(convertRate(4.25, 'ft2', 'm2', 'length')).toBe(13.94); // 4.25 × 3.28084 = 13.943…
    expect(convertRate(70, 'm2', 'ft2', 'area')).toBe(6.5); // 70 × 0.092903 = 6.503…
  });
  it('materials and boxes by coverage are whole units', () => {
    expect(materialQty(Math.round(90 * FT2), { coverage: 45 }, 'ft2')).toBe(2);
    expect(materialQty(Math.round(90.1 * FT2), { coverage: 45 }, 'ft2')).toBe(3);
    expect(materialQty(0, { coverage: 45 }, 'ft2')).toBe(0);
    // 30 subway tiles × 0.25 ft² = 7.5 ft² per colour at 5.5 ft² a box → 2 boxes each
    expect(boxesByCoverage(wall, 5.5, 'ft2')).toBe(4);
  });
});

describe('runEdges', () => {
  const panel = (width: number, height: number, extra: Partial<WallPanel> = {}): WallPanel => ({ id: `p${width}`, width, height, features: [], ...extra });
  it('top edges, a step between heights, and an outside corner', () => {
    const e = runEdges({
      panels: [
        panel(1500, 2400, { corner: 'inside', features: [{ id: 'n', kind: 'niche', x: 300, y: 1200, width: 300, height: 600 }] }),
        panel(900, 2100, { corner: 'outside' }),
        panel(600, 2100, { features: [{ id: 'v', kind: 'valve', x: 100, y: 900, width: 150, height: 150 }] }),
      ],
    });
    // 1500 + 900 + 600 top; |2400 − 2100| = 300 step; outside corner 2100
    expect(e).toEqual({ trimMm: 1500 + 900 + 600 + 300 + 2100, niches: 1 });
  });
});

describe('fillOption', () => {
  it('prices tiles, boxes, labour, trim, niche and materials from the list', () => {
    const r = fillOption(option([floor, wall]), list, 'ft2');
    expect(r.prices.tile).toEqual({ '304.8x609.6': { amount: 52, per: 'box' }, '76.2x304.8': { amount: 1.1, per: 'tile' } });
    // Floor: no project box size → the list's 8 per box through 015's resolver
    expect(r.surfaces[0]).toMatchObject({ perBox: 8, boxes: boxesForOrders([25], 8)!.boxes });
    // Wall: coverage only → per colour ⌈7.5 ÷ 5.5⌉ = 2, twice
    expect(r.surfaces[1]).toMatchObject({ perBox: null, boxes: 4 });
    expect(r.prices.labour).toBe(6.5);
    expect(r.prices.labourWall).toBe(9);
    const items = r.prices.items!.map((i) => [i.label, i.surfaceId, i.qty, i.unit, i.unitPrice, i.ref]);
    expect(items).toEqual([
      ['Edge trim (finished edges)', 'w1', 18.5, 'ft', 4.25, 'trim'],
      ['Shower niche', 'w1', 1, 'each', 175, 'niche'],
      // 130 ft² at 45 a bag → 3 bags; membrane on walls only: 80 ft² at 100 a roll → 1 roll
      ['Tile adhesive (thinset)', null, 3, 'bags', 32.99, 'material:m1'],
      ['Waterproofing membrane — Kerdi', null, 1, 'roll', 120, 'material:m2'],
    ]);
    expect(r.notes).toEqual([]);
    // And the whole thing costs by hand:
    // 4 boxes × 52 = 208; 50 × 6.50 = 325; 60 × 1.10 = 66; 80 × 9 = 720; 18.5 × 4.25 = 78.63; 175; 3 × 32.99 = 98.97; 120
    const c = costOption({ surfaces: r.surfaces, prices: r.prices }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    expect(c.subtotal).toBe(20800 + 32500 + 6600 + 72000 + 7863 + 17500 + 9897 + 12000);
  });
  it('the project box size wins, with a note', () => {
    const r = fillOption(option([{ ...floor, perBox: 6, boxes: 5 }]), list, 'ft2');
    expect(r.surfaces[0]).toMatchObject({ perBox: 6, boxes: 5 });
    expect(r.notes.join(' ')).toMatch(/project's box size \(6\) is used, not your list's \(8\)/);
  });
  it('in m², area and length rates are converted and quantities are in m² and m', () => {
    const r = fillOption(option([wall]), list, 'm2');
    expect(r.prices.labourWall).toBe(96.88); // 9 × 10.7639 = 96.875… → 96.88
    const trim = r.prices.items!.find((i) => i.ref === 'trim')!;
    expect(trim).toMatchObject({ qty: 5.64, unit: 'm', unitPrice: 13.94 }); // 18.5 ft = 5.6388 m
    // Per-each and per-unit prices do not convert.
    expect(r.prices.items!.find((i) => i.ref === 'niche')!.unitPrice).toBe(175);
  });
  it('edited and typed lines survive a refill; other list lines are worked out again', () => {
    const first = fillOption(option([floor, wall]), list, 'ft2');
    const items = first.prices.items!.map((i) => (i.ref === 'trim' ? { ...i, qty: 20, edited: true } : i));
    items.push({ id: 'ix', surfaceId: null, label: 'Haul away', qty: 1, unit: 'job', unitPrice: 50, source: 'manual' });
    items.push({ id: 'iy', surfaceId: null, label: 'Drain', qty: 2, unit: 'each', unitPrice: 80, source: 'list', ref: 'drain' });
    const again = fillOption({ surfaces: first.surfaces, prices: { ...first.prices, items } }, list, 'ft2');
    const got = again.prices.items!;
    expect(got.filter((i) => i.ref === 'trim')).toHaveLength(1);
    expect(got.find((i) => i.ref === 'trim')!.qty).toBe(20);
    expect(got.find((i) => i.label === 'Haul away')).toBeTruthy();
    // A drain keeps its count, takes the list's price
    expect(got.find((i) => i.ref === 'drain')).toMatchObject({ qty: 2, unitPrice: 85 });
    expect(got.filter((i) => i.ref === 'material:m1')).toHaveLength(1);
  });
  it('an option from before 027 skips trim and niches and says so; a size not in the list is named', () => {
    const { trimMm: _t, niches: _n, ...old } = wall;
    const r = fillOption(option([old, { ...floor, product: '300x300', tile: { ...floor.tile, width: 300, height: 300 } }]), list, 'ft2', (s) => (s.product === '300x300' ? '12 × 12 in' : s.product));
    expect(r.prices.items!.some((i) => i.ref === 'trim' || i.ref === 'niche')).toBe(false);
    expect(r.notes.join(' ')).toMatch(/recapture it to price them/);
    expect(r.notes.join(' ')).toMatch(/Not in your prices: 12 × 12 in/);
  });
  it('no wall rate: walls take the floor rate (as 022), and the fill says so', () => {
    const r = fillOption(option([floor, wall]), { ...list, labour: { floor: 6.5 } }, 'ft2');
    expect(r.prices.labourWall).toBeUndefined();
    expect(r.notes.join(' ')).toMatch(/walls are priced at the floor rate/);
    const c = costOption({ surfaces: r.surfaces, prices: r.prices }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    expect(c.groups[1].lines.find((l) => l.label === 'Installation labour')).toMatchObject({ qty: 80, unitPrice: 6.5, amount: 52000 });
  });
  it('an empty list changes nothing that was priced', () => {
    const prices = { tile: { '304.8x609.6': { amount: 50, per: 'box' as const } }, labour: 7 };
    const r = fillOption(option([floor], prices), EMPTY_PRICE_LIST, 'ft2');
    expect(r.prices).toEqual(prices);
  });
});

describe('fingerprint ignores 027 installer-only fields', () => {
  it('the price list and the before photo do not change it', () => {
    const d = { ...EMPTY_DRAFT, taxPct: 5 };
    const f = fingerprint(d, 'g');
    expect(fingerprint({ ...d, priceList: list }, 'g')).toBe(f);
    expect(fingerprint({ ...d, before: { photo: 'data:image/jpeg;base64,AAAA', after: 'plan' } }, 'g')).toBe(f);
    expect(fingerprint({ ...d, taxPct: 6 }, 'g')).not.toBe(f);
  });
});

// 016 AC-5.5 — a shower floor brings its drain line.
describe('fillOption — a shower floor', () => {
  it('adds one drain line when the floor has a drain, and not twice', () => {
    const r = fillOption(option([floor]), list, 'ft2', undefined, 1);
    const drains = (r.prices.items ?? []).filter((i) => i.ref === 'drain');
    expect(drains).toHaveLength(1);
    expect(drains[0]).toMatchObject({ qty: 1, unitPrice: 85, unit: 'each' });
    const again = fillOption(option([floor], r.prices), list, 'ft2', undefined, 1);
    expect((again.prices.items ?? []).filter((i) => i.ref === 'drain')).toHaveLength(1);
    expect((fillOption(option([floor]), list, 'ft2').prices.items ?? []).some((i) => i.ref === 'drain')).toBe(false);
  });
});
