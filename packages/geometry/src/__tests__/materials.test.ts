import { describe, expect, it } from 'vitest';
import {
  computeLayout,
  defaultNotch,
  defaultThickness,
  groutBags,
  groutKg,
  groutNeeds,
  jointFraction,
  thinsetBags,
  thinsetNeeds,
  wholeBags,
  type MaterialSurface,
  type MaterialTile,
  type PatternType,
  type TileConfig,
} from '../index';

const M2 = 1e6;
const FT2 = 92_903.04;
const tile = (width: number, height: number, grout: number, pattern: PatternType = 'grid'): MaterialTile => ({ width, height, grout, pattern });

describe('jointFraction', () => {
  const cases: [PatternType, number, number, number?][] = [
    ['grid', 300, 300],
    ['offset-1/2', 600, 300],
    ['offset-1/3', 600, 300],
    ['offset-1/4', 600, 300],
    ['diagonal-45', 300, 300],
    ['herringbone', 300, 100],
    ['basketweave', 203, 100],
    ['basketweave', 100, 203],
    ['checkerboard', 300, 300],
    ['hexagon', 200, 200],
    ['chevron', 400, 100, 30],
    ['chevron', 400, 100, 45],
    ['chevron', 100, 400, 60],
    ['windmill', 300, 150],
    ['windmill', 150, 300],
    ['versailles', 200, 200],
    ['random-plank', 900, 150],
  ];
  it.each(cases)('%s %d × %d (%s°) agrees with a laid-out room', (pattern, width, height, angle) => {
    const c: TileConfig = { width, height, grout: 6, pattern, ...(angle ? { angle } : {}) };
    const room = { width: 9000, height: 8000 };
    const l = computeLayout(room, c, 0, 0, { alpha: 1, beta: 1 });
    const laid = 1 - l.tiles.reduce((a, t) => a + t.clippedArea, 0) / (room.width * room.height);
    // Within 4 % of the joint: a room is not a whole number of repeats.
    expect(Math.abs(jointFraction(c) / laid - 1)).toBeLessThan(0.04);
  });
  it('is nothing without a joint', () => expect(jointFraction(tile(300, 300, 0))).toBe(0));
});

describe('groutKg', () => {
  // Mapei Ultracolor Plus, kg/m² (its table, to 0.1; ours adds 10 % waste).
  it.each([
    [75, 150, 6, 2, 0.4],
    [100, 100, 7, 3, 0.7],
    [150, 150, 6, 3, 0.4],
    [200, 200, 9, 5, 0.7],
    [300, 300, 20, 5, 1.1],
    [300, 600, 10, 5, 0.4],
    [600, 600, 10, 3, 0.2],
    [150, 900, 9, 8, 0.9],
  ])('%d × %d × %d mm, %d mm joint is about %d kg/m²', (w, h, t, g, kg) => {
    expect(Math.abs(groutKg(M2, tile(w, h, g), t) / 1.1 - kg)).toBeLessThan(0.08);
  });
});

describe('thinset', () => {
  it('notch by the longest side, as the chart', () => {
    expect([tile(50, 50, 2), tile(100, 100, 2), tile(150, 150, 2), tile(304.8, 304.8, 3), tile(304.8, 609.6, 3), tile(150, 900, 3)].map(defaultNotch)).toEqual(['v3-16', 'v3-16', 'sq1-4', 'sq1-4x3-8', 'sq1-2', 'sq1-2']);
    // A Versailles set is named by its small square; its largest piece is three modules.
    expect(defaultNotch(tile(200, 200, 5, 'versailles'))).toBe('sq1-2');
    expect([tile(50, 50, 2), tile(300, 300, 3), tile(300, 600, 3)].map(defaultThickness)).toEqual([6, 8, 10]);
  });
  it('100 ft² with a 1/2 in notch is 2.63 → 3 bags, as the chart', () => {
    expect(thinsetBags(100 * FT2, 'sq1-2')).toBeCloseTo(100 / 38, 6);
    expect(wholeBags(thinsetBags(100 * FT2, 'sq1-2'))).toBe(3);
    expect(wholeBags(thinsetBags(76 * FT2, 'sq1-2'))).toBe(2);
    expect(wholeBags(0)).toBe(0);
  });
});

describe('needs over a job', () => {
  const s = (name: string, ft2: number, t: MaterialTile, product: string, groutColour = '#888888'): MaterialSurface => ({ name, areaMm2: ft2 * FT2, tile: t, product, groutColour });
  const big = tile(304.8, 609.6, 3);
  const small = tile(76.2, 152.4, 3);
  it('adds rooms up before rounding: 19 + 19 ft² at 38 is one bag, not two', () => {
    const [n] = thinsetNeeds([s('Bath', 19, big, 'a'), s('Hall', 19, big, 'a')], {});
    expect(wholeBags(n.bags)).toBe(1);
    expect(n.surfaces).toEqual(['Bath', 'Hall']);
  });
  it('large tile takes its own mortar; a chosen notch replaces the default', () => {
    const n = thinsetNeeds([s('Floor', 50, big, 'a'), s('Shower', 75, small, 'b')], { a: { notch: 'sq1-2x3-4' } });
    expect(n.map((x) => [x.large, x.bags])).toEqual([
      [false, expect.closeTo(1, 6)],
      [true, expect.closeTo(2, 6)],
    ]);
  });
  it('small tile uses what is left in the large-tile bags, when it fits', () => {
    const at = (ft2: number) => thinsetNeeds([s('Pan', ft2, small, 'b'), s('Walls', 50, big, 'a')], {}).map((x) => [x.large, wholeBags(x.bags)]);
    // 50 ÷ 38 = 1.32 of 2 bags: 0.68 left, 51 ft² at 75.
    expect(at(50)).toEqual([[true, 2]]);
    expect(at(52)).toEqual([[false, 1], [true, 2]]);
  });
  it('grout per colour, thickness per product', () => {
    const at = (settings: Record<string, { thickness: number }>) => groutNeeds([s('Floor', 50, big, 'a', '#aaaaaa'), s('Wall', 50, small, 'b', '#ffffff'), s('Hall', 50, big, 'a', '#AAAAAA')], settings);
    expect(at({}).map((g) => g.surfaces)).toEqual([['Floor', 'Hall'], ['Wall']]);
    expect(at({ a: { thickness: 20 } })[0].kg).toBeCloseTo(at({})[0].kg * 2, 6);
  });
  it('the smallest bag that holds it, else the largest', () => {
    expect(groutBags(4, 'imperial')).toMatchObject({ bags: 1, size: 10 });
    expect(groutBags(8, 'imperial')).toMatchObject({ bags: 1, size: 25 });
    expect(groutBags(20, 'imperial')).toMatchObject({ bags: 2, size: 25 });
    expect(groutBags(5, 'metric')).toMatchObject({ bags: 1, size: 5 });
    expect(groutBags(21, 'metric')).toMatchObject({ bags: 2, size: 20 });
  });
});
