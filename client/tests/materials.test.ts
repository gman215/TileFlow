import { describe, expect, it } from 'vitest';
import { materialLines, materialNeed } from '../src/utils/materials';
import { orderCsv, orderText, supplierOrder } from '../src/components/Proposal/supplier';
import { orderSettingsOf, parseOrderSettings, useOrderStore } from '../src/store/orderStore';
import type { ListMaterial, PriceList } from '../src/components/Proposal/priceList';
import type { OptionSurface } from '../src/components/Proposal/types';

// 029 — one list of materials for the panel, the supplier order and the sheet.

const FT2 = 92_903.04;
const floor: OptionSurface = {
  id: 'room', kind: 'floor', name: 'Floor', areaMm2: 100 * FT2,
  tile: { width: 304.8, height: 609.6, grout: 3.175, pattern: 'grid' }, product: '304.8x609.6',
  look: { color: '#ffffff', grout: '#888888' }, placed: 50, orders: [55], perBox: 8, boxes: 7, wastePct: 5,
};
const wall: OptionSurface = { ...floor, id: 'w', kind: 'wall', name: 'Shower', areaMm2: 60 * FT2, tile: { width: 76.2, height: 152.4, grout: 3.175, pattern: 'offset-1/2' }, product: '76.2x152.4' };
const list = (...materials: Partial<ListMaterial>[]): PriceList => ({
  v: 1, unit: 'ft2', products: [], labour: {}, supplier: { name: '', email: '' },
  materials: materials.map((m, i) => ({ id: `m${i}`, name: '', kind: 'thinset', unit: 'bag', price: 0, coverage: 50, on: 'all', ...m })),
});
const brief = (l: ReturnType<typeof materialLines>) => l.map((x) => [x.name, x.qty, x.unit]);

describe('materialLines', () => {
  it('works out thinset and grout with no price list', () => {
    // 100 ÷ 38 = 2.63 → 3; 60 ÷ 75 = 0.8 → 1.
    // Grout, by hand: 9.29 m² × 1.54 % × 10 mm × 1.76 = 2.5 kg; 5.57 m² × 5.96 % × 8 mm × 1.76 = 4.7 kg; 7.2 kg = 15.9 lb.
    const l = materialLines([floor, wall], {}, null, 'imperial');
    expect(brief(l)).toEqual([
      ['Thinset', 1, 'bag (50 lb)'],
      ['Thinset — large and heavy tile mortar', 3, 'bags (50 lb)'],
      ['Grout', 1, 'bag (25 lb)'],
    ]);
    expect([l[1].need, l[1].how]).toEqual(['2.6 bags of 50 lb', '1/2 × 1/2 in square notch']);
    expect(l[2].need).toMatch(/^1[56]\.\d lb$/);
  });
  it('two grout colours are two products, named by where they go', () => {
    const l = materialLines([floor, { ...wall, look: { ...wall.look, grout: '#ffffff' } }], {}, null, 'metric');
    expect(l.filter((x) => x.short === 'Grout bags').map((x) => x.name)).toEqual(['Grout — Floor', 'Grout — Shower']);
  });
  it('My prices wins only where it is used: a floor thinset leaves the wall’s', () => {
    expect(brief(materialLines([floor, wall], {}, list({ on: 'floor' }), 'imperial'))).toEqual([
      ['Tile adhesive (thinset)', 2, 'bags'],
      ['Thinset', 1, 'bag (50 lb)'],
      ['Grout', 1, 'bag (25 lb)'],
    ]);
  });
  it('never counts one kind twice, and keeps other materials', () => {
    const l = materialLines([floor, wall], {}, list({}, { kind: 'grout', coverage: 80 }, { kind: 'membrane', unit: 'roll', on: 'wall' }), 'imperial');
    expect(l.map((x) => x.source)).toEqual(['list', 'list', 'list']);
    expect(l.map((x) => x.short)).toEqual(['Thinset', 'Grout bags', 'Membrane']);
  });
});

it('a page of several says its need, never whole bags that add up to more than the job buys', () => {
  const half = { ...floor, areaMm2: 47.5 * FT2 }; // 1.25 bags
  const page = materialLines([half], {}, null, 'imperial')[0];
  const job = materialLines([half, { ...half, id: 'r2', name: 'Hall' }], {}, null, 'imperial')[0];
  expect([page.qty * 2, job.qty]).toEqual([4, 3]);
  expect(materialNeed(page, true)).toBe('1.3 bags of 50 lb, 1/2 × 1/2 in square notch');
  expect(materialNeed(page, false)).toMatch(/^2 bags \(50 lb\) · /);
  // The installer's own coverage too: 47.5 ÷ 50.
  expect(materialNeed(materialLines([half], {}, list({}), 'imperial')[0], true)).toMatch(/^0\.9 bag, |^1\.0 bag, /);
});

it('the supplier order’s text and CSV carry them', () => {
  const o = supplierOrder([floor], { list: null, attic: {}, boxSizes: {}, unit: 'ft2', sizeName: () => '12 × 24 in', materials: materialLines([floor], {}, null, 'imperial') });
  expect(orderText(o, 'x')).toContain('- Thinset — large and heavy tile mortar: 3 bags (50 lb)');
  expect(orderCsv(o)).toContain('Grout,,,,,,,1,bag (10 lb)');
});

describe('settings', () => {
  it('survive save and load; a bad value is dropped; an old project has none', () => {
    const st = useOrderStore.getState();
    st.load(parseOrderSettings(null));
    expect(orderSettingsOf(useOrderStore.getState())).not.toHaveProperty('materials');
    st.setMaterial('304.8x609.6', { thickness: 12 });
    st.setMaterial('304.8x609.6', { notch: 'sq1-2x3-4' });
    const saved = JSON.parse(JSON.stringify(orderSettingsOf(useOrderStore.getState())));
    expect(saved.materials).toEqual({ '304.8x609.6': { thickness: 12, notch: 'sq1-2x3-4' } });
    expect(parseOrderSettings(saved).materials).toEqual(saved.materials);
    expect(parseOrderSettings({ materials: { '304.8x609.6': { thickness: 900, notch: 'rake' }, junk: { thickness: 8 } } })).not.toHaveProperty('materials');
    // Loading another project replaces them; clearing both goes back to the default.
    st.load(parseOrderSettings(saved));
    st.setMaterial('304.8x609.6', { thickness: undefined });
    st.setMaterial('304.8x609.6', { notch: undefined });
    expect(useOrderStore.getState().materials).toEqual({});
  });
});

it('040: a stored item that is not well formed is not on, and the rest stay', () => {
  expect(parseOrderSettings({ setting: { board: 'yes', membrane: { places: ['w', 7, 'w', ''], kind: 'paint' }, clips: { pack: -3 }, glitter: {} } }).setting).toEqual({ membrane: { places: ['w'], kind: 'liquid' }, clips: {} });
  expect(parseOrderSettings({ rooms: {} })).not.toHaveProperty('setting');
});
