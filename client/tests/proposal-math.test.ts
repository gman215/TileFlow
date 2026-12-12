import { describe, expect, it } from 'vitest';
import { areaQty, costOption, formatMoney, lineCents, optionFigures, pctOf, tileLine, toCents } from '../src/components/Proposal/math';
import type { ExtraItem, OptionPrices, OptionSurface } from '../src/components/Proposal/types';

// 022 R2 — the proposal's arithmetic, in integer cents (Constitution I).

const floor: OptionSurface = {
  id: 'r1',
  kind: 'floor',
  name: 'Bathroom',
  areaMm2: 6_000_000, // 6 m²
  tile: { width: 300, height: 600, grout: 3, pattern: 'grid' },
  product: '300x600',
  look: { color: '#F2EFE9', grout: '#8E8C88' },
  placed: 36,
  orders: [40],
  bufferPct: 10,
  perBox: 8,
  boxes: 5,
  wastePct: 4.2,
};
const wall: OptionSurface = { ...floor, id: 'w1', kind: 'wall', name: 'Shower', areaMm2: 4_000_000, placed: 50, orders: [56], perBox: null, boxes: null, wastePct: 6 };
const terms = { areaUnit: 'm2' as const, taxPct: 0, depositPct: 0 };

describe('rounding', () => {
  it('prices to the cent without float drift', () => {
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(1.005)).toBe(101);
    expect(toCents(19.99)).toBe(1999);
    expect(lineCents(3, 0.1)).toBe(30);
    expect(lineCents(2.5, 3.33)).toBe(833); // 8.325 → 8.33, rounded once
    expect(lineCents(40, 4.35)).toBe(17400);
  });
  it('percentages by integer basis points, halves up', () => {
    expect(pctOf(1000, 8.25)).toBe(83); // 82.5 → 83
    expect(pctOf(1234, 0)).toBe(0);
    expect(pctOf(10_000, 33.33)).toBe(3333);
    expect(pctOf(199, 50)).toBe(100); // 99.5 → 100
  });
  it('areas to 2 dp in m² and ft²', () => {
    expect(areaQty(6_000_000, 'm2')).toBe(6);
    expect(areaQty(1_000_000, 'ft2')).toBe(10.76);
  });
});

describe('tile line', () => {
  it('per tile: the order quantity × price', () => {
    const l = tileLine(floor, { tile: { '300x600': { amount: 4.5, per: 'tile' } }, labour: null }, 'm2');
    expect(l).toMatchObject({ qty: 40, unit: 'tiles', amount: 18000 });
  });
  it('per area: ordered tiles × face area', () => {
    // 40 × 0.18 m² = 7.2 m² × 25.00 = 180.00
    const l = tileLine(floor, { tile: { '300x600': { amount: 25, per: 'area' } }, labour: null }, 'm2');
    expect(l).toMatchObject({ qty: 7.2, unit: 'm²', amount: 18000 });
    // ft²: 7.2 m² = 77.5 ft² (2 dp: 77.5)
    expect(tileLine(floor, { tile: { '300x600': { amount: 2, per: 'area' } }, labour: null }, 'ft2')).toMatchObject({ qty: 77.5, amount: 15500 });
  });
  it('per area on a hexagon uses the hexagon face', () => {
    const hex = { ...floor, tile: { width: 200, height: 200, grout: 3, pattern: 'hexagon' }, product: 'hex200', orders: [100] };
    // (√3/2)·200² = 34 641 mm² × 100 = 3.46 m²
    expect(tileLine(hex, { tile: { hex200: { amount: 10, per: 'area' } }, labour: null }, 'm2')).toMatchObject({ qty: 3.46, amount: 3460 });
  });
  it('per box: boxes × price; without a box size it is a gap', () => {
    expect(tileLine(floor, { tile: { '300x600': { amount: 30, per: 'box' } }, labour: null }, 'm2')).toMatchObject({ qty: 5, unit: 'boxes', amount: 15000 });
    const gap = tileLine(wall, { tile: { '300x600': { amount: 30, per: 'box' } }, labour: null }, 'm2');
    expect(gap.amount).toBeNull();
    expect(gap.gap).toMatch(/box size/);
  });
  it('no price is a gap, not a zero', () => {
    const l = tileLine(floor, { tile: {}, labour: null }, 'm2');
    expect(l.amount).toBeNull();
    expect(l.gap).toMatch(/No tile price/);
  });
  it('a checkerboard orders both colours', () => {
    const chk = { ...floor, orders: [20, 21] };
    expect(tileLine(chk, { tile: { '300x600': { amount: 1, per: 'tile' } }, labour: null }, 'm2')).toMatchObject({ qty: 41, amount: 4100 });
  });
});

describe('costOption', () => {
  const prices: OptionPrices = { tile: { '300x600': { amount: 4.5, per: 'tile' } }, labour: 40 };
  const extras: ExtraItem[] = [
    { id: 'e1', name: 'Remove old floor', qtyMode: 'fixed', qty: 1, unit: 'job', unitPrice: 150, kind: 'included' },
    { id: 'e2', name: 'Adhesive and grout', qtyMode: 'area', qty: 0, unit: '', unitPrice: 6.5, kind: 'included' },
    { id: 'e3', name: 'Underfloor heating', qtyMode: 'fixed', qty: 1, unit: 'job', unitPrice: 600, kind: 'optional-off' },
    { id: 'e4', name: 'Sealer', qtyMode: 'fixed', qty: 2, unit: 'litre', unitPrice: 12.25, kind: 'optional-on' },
  ];

  it('groups lines by surface and sums every costed line', () => {
    const c = costOption({ surfaces: [floor, wall], prices }, extras, { areaUnit: 'm2', taxPct: 8.25, depositPct: 30 });
    expect(c.groups.map((g) => g.name)).toEqual(['Bathroom', 'Shower']);
    // floor: 40 × 4.50 = 180 + 6 m² × 40 = 240; wall: 56 × 4.50 = 252 + 4 m² × 40 = 160
    expect(c.groups[0].lines.map((l) => l.amount)).toEqual([18000, 24000]);
    expect(c.groups[1].lines.map((l) => l.amount)).toEqual([25200, 16000]);
    // extras: 150 + 10 m² × 6.50 = 65 + sealer 24.50 (on by default); heating off
    expect(c.extras.map((e) => [e.amount, e.on])).toEqual([[15000, true], [6500, true], [60000, false], [2450, true]]);
    expect(c.subtotal).toBe(18000 + 24000 + 25200 + 16000 + 15000 + 6500 + 2450);
    expect(c.tax).toBe(Math.floor((c.subtotal * 825 * 2 + 10000) / 20000));
    expect(c.total).toBe(c.subtotal + c.tax);
    expect(c.deposit).toBe(Math.floor((c.total * 3000 * 2 + 10000) / 20000));
    expect(c.gaps).toBe(0);
    expect(c.areaMm2).toBe(10_000_000);
  });

  it('ticking an optional item moves the total by exactly its amount', () => {
    const base = costOption({ surfaces: [floor], prices }, extras, terms);
    const withHeat = costOption({ surfaces: [floor], prices }, extras, terms, new Set(['e3', 'e4']));
    expect(withHeat.total - base.total).toBe(60000);
    const none = costOption({ surfaces: [floor], prices }, extras, terms, new Set());
    expect(base.total - none.total).toBe(2450);
  });

  it('a missing price is a gap, left out of the sum', () => {
    const c = costOption({ surfaces: [floor], prices: { tile: {}, labour: null } }, [], terms);
    expect(c.gaps).toBe(1);
    expect(c.total).toBe(0);
    expect(c.groups[0].lines).toHaveLength(1); // no labour line without a rate
  });

  it('formats money', () => {
    expect(formatMoney(123456, '$')).toBe('$1,234.56');
    expect(formatMoney(5, '€')).toBe('€0.05');
  });
});

describe('optionFigures', () => {
  it('sums tiles, orders and boxes; boxes only when every surface has a box size', () => {
    expect(optionFigures([floor])).toMatchObject({ placed: 36, order: 40, boxes: 5 });
    expect(optionFigures([floor, wall])).toMatchObject({ placed: 86, order: 96, boxes: null, areaMm2: 10_000_000 });
    // area-weighted waste: (4.2·6 + 6·4) / 10 = 4.92 → 4.9
    expect(optionFigures([floor, wall]).wastePct).toBe(4.9);
  });
});
