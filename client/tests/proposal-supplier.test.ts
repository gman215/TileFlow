import { describe, expect, it } from 'vitest';
import { boxesFor } from '../src/utils/boxes';
import { csvField, mailtoHref, MAILTO_BODY_MAX, orderCsv, orderText, supplierOrder } from '../src/components/Proposal/supplier';
import type { PriceList } from '../src/components/Proposal/priceList';
import type { OptionSurface } from '../src/components/Proposal/types';

// 027 R3 — the supplier order.

const FT2 = 92_903.04;
const base: OptionSurface = {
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
const hall: OptionSurface = { ...base, id: 'r2', name: 'Hall', areaMm2: Math.round(20 * FT2), orders: [10], boxes: 2 };
const shower: OptionSurface = { ...base, id: 'w1', kind: 'wall', name: 'Shower', areaMm2: Math.round(80 * FT2), tile: { width: 76.2, height: 304.8, grout: 2, pattern: 'checkerboard' }, product: '76.2x304.8', orders: [30, 31], perBox: null, boxes: null };
const list: PriceList = {
  v: 1,
  unit: 'ft2',
  products: [{ id: 'p1', name: 'Porcelain "Stone", 12x24', width: 304.8, height: 609.6, hex: false, price: 52, per: 'box', perBox: 8, coverage: null }],
  labour: {},
  materials: [{ id: 'm1', name: '', kind: 'thinset', unit: 'bag', price: 32.99, coverage: 45, on: 'all' }],
  supplier: { name: 'Depot', email: 'orders@example.com' },
};
const sizeName = (s: { product: string }) => (s.product === '304.8x609.6' ? '12 × 24 in' : '3 × 12 in');

describe('supplierOrder', () => {
  const o = supplierOrder([base, hall, shower], { list, attic: { '304.8x609.6': { count: 1, unit: 'boxes' } }, boxSizes: { '304.8x609.6': 8 }, unit: 'ft2', sizeName });
  it('one line per product and kind, boxed on the combined order; a checkerboard per colour', () => {
    expect(o.tiles.map((l) => [l.name, l.colour, l.pieces, l.boxes, l.area])).toEqual([
      // 25 + 10 = 35 pieces → ⌈35 ÷ 8⌉ = 5 boxes; 35 × 2 ft² = 70 ft²
      ['Porcelain "Stone", 12x24', '', 35, boxesFor(35, 8)!.boxes, 70],
      // 30 × 0.25 ft² = 7.5 ft², no box size
      ['3 × 12 in tile (walls)', 'Light', 30, null, 7.5],
      ['3 × 12 in tile (walls)', 'Dark', 31, null, 7.75],
    ]);
    expect(o.notes.join(' ')).toMatch(/3 × 12 in: no box size/);
  });
  it('attic stock on its own line (015), and materials from the list', () => {
    expect(o.attic).toEqual([{ name: 'Spare for repairs — Porcelain "Stone", 12x24', product: '304.8x609.6', tiles: 8, boxes: 1 }]);
    // 150 ft² at 45 a bag → 4 bags
    expect(o.materials).toEqual([{ name: 'Tile adhesive (thinset)', qty: 4, unit: 'bags' }]);
  });
  it('text and CSV carry the same figures; CSV fields quoted when needed', () => {
    const t = orderText(o, 'Tile order — Bathroom');
    expect(t).toContain('Porcelain "Stone", 12x24 · 35 pcs · 5 boxes of 8 · 70 ft²');
    expect(t).toContain('Tile adhesive (thinset): 4 bags');
    const csv = orderCsv(o);
    const rows = csv.trim().split('\r\n');
    expect(rows[0]).toBe('Item,Size,Colour,Pieces,Boxes,Per box,Area (ft²),Quantity,Unit');
    expect(rows[1]).toBe('"Porcelain ""Stone"", 12x24",12 × 24 in,,35,5,8,70,35,pcs');
    expect(rows).toHaveLength(1 + 3 + 1 + 1);
    expect(csvField('a\nb')).toBe('"a\nb"');
    expect(csvField(null)).toBe('');
  });
  it('without a list: sizes as names, no materials', () => {
    const p = supplierOrder([base], { list: null, attic: {}, boxSizes: {}, unit: 'm2', sizeName });
    expect(p.tiles[0]).toMatchObject({ name: '12 × 24 in tile', pieces: 25, boxes: 4, area: 4.65 });
    expect(p.materials).toEqual([]);
  });
});

describe('mailto', () => {
  it('encodes the subject and body; refuses a bad address', () => {
    const h = mailtoHref(' orders@example.com ', 'Order & delivery', 'Line 1\nLine 2 — 5 boxes');
    expect(h).toBe('mailto:orders@example.com?subject=Order%20%26%20delivery&body=Line%201%0ALine%202%20%E2%80%94%205%20boxes');
    expect(decodeURIComponent(h!.split('body=')[1])).toBe('Line 1\nLine 2 — 5 boxes');
    expect(mailtoHref('not an email', 's', 'b')).toBeNull();
    expect(mailtoHref('a@b.c?cc=x@y.z', 's', 'b')).toBeNull();
  });
  it('a long body is cut at a line with a note to attach the CSV', () => {
    const body = Array.from({ length: 200 }, (_, i) => `- line ${i} with some words`).join('\n');
    const h = mailtoHref('a@b.co', 's', body)!;
    const got = decodeURIComponent(h.split('body=')[1]);
    expect(got.length).toBeLessThan(MAILTO_BODY_MAX + 60);
    expect(got).toMatch(/attached CSV\.\)$/);
    expect(got.split('\n').slice(0, -3).every((l) => /^- line \d+ with some words$/.test(l))).toBe(true);
  });
});
