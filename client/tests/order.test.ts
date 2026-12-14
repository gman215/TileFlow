import { describe, expect, it } from 'vitest';
import type { LayoutResult, Plan, PatternType, TileConfig } from '@tileflow/geometry';
import {
  atticBoxes,
  atticText,
  atticTiles,
  bufferFor,
  bufferLabel,
  colourOrders,
  layoutOrder,
  orderQuantity,
  parseAttic,
  PATTERN_BUFFER,
  rowOrders,
} from '../src/utils/order';
import { bufferOf, parseOrderSettings, EMPTY_ORDER, LEGACY_ORDER } from '../src/store/orderStore';
import { tileTotals } from '../src/store/planHelpers';

// 015 — one order module (R1–R3).

describe('orderQuantity', () => {
  it('equals exact integer arithmetic for 0…5000 tiles at several buffers (AC-1.3)', () => {
    for (const pct of [0, 7, 10, 15, 33, 50]) {
      for (let n = 0; n <= 5000; n++) {
        // ⌈n(100 + p) / 100⌉ in integers only.
        const exact = Math.floor((n * (100 + pct) + 99) / 100);
        if (orderQuantity(n, pct) !== exact) throw new Error(`${n} at ${pct} %: ${orderQuantity(n, pct)} ≠ ${exact}`);
      }
    }
    expect(orderQuantity(100, 10)).toBe(110);
    expect(orderQuantity(100, 15)).toBe(115);
    expect(orderQuantity(101, 15)).toBe(117);
  });
});

describe('buffers', () => {
  it('defaults by pattern (AC-1.1)', () => {
    // 017 added chevron, windmill and Versailles at 15 % and random plank at 10 %.
    const tens: PatternType[] = ['grid', 'offset-1/2', 'offset-1/3', 'offset-1/4', 'checkerboard', 'random-plank'];
    const fifteens: PatternType[] = ['diagonal-45', 'herringbone', 'basketweave', 'hexagon', 'chevron', 'windmill', 'versailles'];
    for (const p of tens) expect(bufferFor(p)).toBe(10);
    for (const p of fifteens) expect(bufferFor(p)).toBe(15);
    expect(Object.keys(PATTERN_BUFFER)).toHaveLength(13);
  });

  it('takes an override over a legacy pin over the default (AC-1.5, AC-5.2)', () => {
    expect(bufferFor('herringbone', undefined, 10)).toBe(10);
    expect(bufferFor('herringbone', 12, 10)).toBe(12);
    expect(bufferFor('herringbone', 0)).toBe(0);
    // Junk is ignored, never used.
    expect(bufferFor('herringbone', 12.5)).toBe(15);
    expect(bufferFor('herringbone', 99)).toBe(15);
    const s = { ...EMPTY_ORDER, rooms: { a: 20 }, runs: { r: 5 } };
    expect(bufferOf(s, 'room', 'a', 'grid')).toBe(20);
    expect(bufferOf(s, 'room', 'b', 'herringbone')).toBe(15);
    expect(bufferOf(s, 'run', 'r', 'grid')).toBe(5);
    expect(bufferOf(LEGACY_ORDER, 'room', 'b', 'herringbone')).toBe(10);
  });

  it('orders a checkerboard’s colours apart, each with the buffer', () => {
    const l = { fullTileCount: 0, cutTileCount: 0, variantCounts: [{ full: 50, cut: 1 }, { full: 49, cut: 1 }] };
    expect(colourOrders(l, 15)).toEqual([59, 58]);
    expect(layoutOrder(l, 15)).toBe(117);
  });

  it('labels one buffer or a range', () => {
    expect(bufferLabel([15])).toBe('15 %');
    expect(bufferLabel([15, 10, 15])).toBe('10–15 %');
  });
});

// A plan with two grid rooms of one tile, derived ok, for tileTotals.
function twoRooms(): { plan: Plan; derived: any; layouts: Record<string, LayoutResult> } {
  const tc: TileConfig = { width: 300, height: 300, grout: 3, pattern: 'grid' };
  const room = (id: string) => ({ id, name: id, seed: { x: 0, y: 0 }, holes: [], expansionGap: 0, tileConfig: tc, alignment: 'optimize', weights: { alpha: 0.7, beta: 0.3 } });
  const plan = { version: 2, nodes: [], walls: [], assemblies: [], rooms: [room('a'), room('b')], groups: [], openings: [], junctions: [] } as unknown as Plan;
  const derived = { rooms: new Map([['a', { status: 'ok' }], ['b', { status: 'ok' }]]) };
  const layout = (n: number) => ({ fullTileCount: n, cutTileCount: 0, roomArea: 1, tiles: [] }) as unknown as LayoutResult;
  return { plan, derived, layouts: { a: layout(55), b: layout(45) } };
}

describe('plan rows (AC-1.4)', () => {
  it('rounds a row once — with one buffer the pre-015 ⌈Σ × 1.1⌉', () => {
    const { plan, derived, layouts } = twoRooms();
    const [row] = tileTotals(plan, derived, layouts, () => 10);
    // 55 × 1.1 = 60.5 and 45 × 1.1 = 49.5: per-room ceilings would give 111.
    expect(rowOrders(row)).toEqual([110]);
    expect(Math.ceil(((55 + 45) * 110) / 100)).toBe(110);
    expect(row.buffers).toEqual([10]);
  });

  it('sums rooms at different buffers exactly', () => {
    const { plan, derived, layouts } = twoRooms();
    const s = { ...EMPTY_ORDER, rooms: { b: 15 } };
    const [row] = tileTotals(plan, derived, layouts, (k, id, p) => bufferOf(s, k, id, p));
    // 55 × 1.10 + 45 × 1.15 = 60.5 + 51.75 = 112.25 → 113
    expect(rowOrders(row)).toEqual([113]);
    expect(bufferLabel(row.buffers)).toBe('10–15 %');
  });
});

describe('attic stock (R2)', () => {
  it('parses tiles and boxes, clears on empty, refuses junk (AC-2.1)', () => {
    expect(parseAttic('1 box')).toEqual({ count: 1, unit: 'boxes' });
    expect(parseAttic('2 boxes')).toEqual({ count: 2, unit: 'boxes' });
    expect(parseAttic(' 10 ')).toEqual({ count: 10, unit: 'tiles' });
    expect(parseAttic('10 tiles')).toEqual({ count: 10, unit: 'tiles' });
    expect(parseAttic('')).toBeNull();
    expect(parseAttic('lots')).toBe('invalid');
    expect(parseAttic('0')).toBe('invalid');
    expect(parseAttic('1.5 boxes')).toBe('invalid');
  });

  it('counts boxes and tiles with and without a box size (AC-2.2, 2.4)', () => {
    const box = { count: 1, unit: 'boxes' as const };
    const tiles = { count: 10, unit: 'tiles' as const };
    expect(atticTiles(box, 8)).toBe(8);
    expect(atticBoxes(box, 8)).toBe(1);
    expect(atticTiles(box)).toBeNull();
    expect(atticBoxes(tiles, 8)).toBe(2);
    expect(atticBoxes(tiles)).toBeNull();
    expect(atticText(box, 8)).toBe('1 box (8 tiles)');
    expect(atticText(box)).toBe('1 box — set Per box to count tiles');
    expect(atticText(tiles, 8)).toBe('10 tiles (2 boxes)');
    expect(atticText(tiles)).toBe('10 tiles');
  });
});

describe('stored settings', () => {
  it('reads a pre-015 project as pinned at 10 % (AC-5.2)', () => {
    expect(parseOrderSettings(null)).toEqual(LEGACY_ORDER);
    expect(parseOrderSettings(undefined)).toEqual(LEGACY_ORDER);
  });

  it('keeps only well-formed entries', () => {
    const s = parseOrderSettings({
      rooms: { a: 12, b: 12.5, c: -1, d: 51 },
      runs: { r: 0 },
      attic: { '300x600': { count: 1, unit: 'boxes' }, '300x300|1': { count: 4, unit: 'tiles' }, bad: { count: 1, unit: 'tiles' }, '300x300': { count: 0, unit: 'tiles' } },
    });
    expect(s).toEqual({
      rooms: { a: 12 },
      runs: { r: 0 },
      attic: { '300x600': { count: 1, unit: 'boxes' }, '300x300|1': { count: 4, unit: 'tiles' } },
    });
  });
});
