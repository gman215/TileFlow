import { describe, expect, it } from 'vitest';
import { sheetArea, sheetNeed, sheetPieces, sheetsFit, shareWhole, smallTile, suggestSheet } from '../sheets';

// 035 — sheets: never fewer than the pieces, never less than the area.

const IN = 25.4;
const FT2 = 92_903.04;
const mosaic = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' as const };

describe('a sheet', () => {
  it('holds whole rows and columns at the pitch', () => {
    expect(sheetPieces(mosaic, 12 * IN, 12 * IN)).toBe(36);
    // At the joint drawn: a sheet sold as 72 at a 2 in pitch reads low, never high.
    expect(sheetPieces(mosaic, 12 * IN, 24 * IN)).toBe(66);
    expect(sheetPieces({ ...mosaic, width: 50, height: 50, grout: 2 }, 300, 300)).toBe(36);
    expect(sheetPieces({ ...mosaic, width: 25, height: 150, grout: 3, pattern: 'offset-1/2' }, 300, 300)).toBe(22);
    // 3/4 in tile: 225 on 1.15 ft² (design.md)
    const side = Math.sqrt(1.15 * FT2);
    expect(sheetPieces({ ...mosaic, width: 19.05, height: 19.05, grout: 2.7 }, side, side)).toBe(225);
  });
  it('a hexagon by its cell', () => {
    const hex = { width: 50, height: 50, grout: 2, pattern: 'hexagon' as const };
    expect(sheetPieces(hex, 300, 300)).toBe(Math.round(90_000 / ((Math.sqrt(3) / 2) * 52 ** 2)));
  });
  it('covers its size, or its pieces with their joints', () => {
    expect(sheetArea(mosaic, { pieces: 36, width: 300, height: 300 })).toBe(90_000);
    expect(sheetArea(mosaic, { pieces: 36 })).toBeCloseTo(36 * (2.125 * IN) ** 2, 4);
  });
  it('is suggested for small tile of one size', () => {
    expect(suggestSheet(mosaic, 'imperial')).toEqual({ pieces: 36, width: 12 * IN, height: 12 * IN });
    expect(suggestSheet(mosaic, 'metric').width).toBe(300);
    expect(smallTile(mosaic)).toBe(true);
    expect(smallTile({ ...mosaic, width: 100, height: 100 })).toBe(true);
    expect(smallTile({ ...mosaic, height: 6 * IN })).toBe(false);
    expect(sheetsFit({ pattern: 'versailles' })).toBe(false);
    expect(smallTile({ ...mosaic, pattern: 'windmill' })).toBe(false);
  });
});

describe('the need', () => {
  it('is by area on an open floor and by pieces along edges', () => {
    // 100 ft² at a 2 1/8 in pitch is 3189 pieces: 97.4 sheets of 36, but 110 ft² with the overage.
    expect(sheetNeed([3508], 100 * FT2, 10, 36, FT2)[0]).toBeCloseTo(110, 6);
    // A strip half a tile wide: every piece is a whole tile.
    expect(sheetNeed([72], 1 * FT2, 10, 36, FT2)[0]).toBe(2);
  });
  it('covers pieces and area for each colour, whatever the numbers', () => {
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647) % n) + 1;
    for (let k = 0; k < 2000; k++) {
      const pieces = rnd(300), sheet = rnd(200_000) + 10_000, pct = rnd(50);
      const jobs = Array.from({ length: rnd(5) }, () => ({ orders: [rnd(900), rnd(900)], area: rnd(20_000_000) }));
      for (const c of [0, 1]) {
        const needs = jobs.map((j) => sheetNeed(j.orders, j.area, pct, pieces, sheet)[c]);
        const shares = shareWhole(needs);
        const total = shares.reduce((a, n) => a + n, 0);
        expect(total).toBe(Math.ceil(Math.round(needs.reduce((a, n) => a + n, 0) * 1e6) / 1e6));
        expect(shares.every((n) => Number.isInteger(n) && n >= 0)).toBe(true);
        expect(total * pieces).toBeGreaterThanOrEqual(jobs.reduce((a, j) => a + j.orders[c], 0));
        const area = jobs.reduce((a, j) => a + j.area * (j.orders[c] / (j.orders[0] + j.orders[1])), 0) * (1 + pct / 100);
        expect(total * sheet).toBeGreaterThanOrEqual(area - sheet * 1e-6);
      }
    }
  });
});

it('shares whole sheets without rounding twice', () => {
  expect(shareWhole([2.3, 0.4, 0.2])).toEqual([3, 0, 0]);
  expect(shareWhole([2.3, 0.8])).toEqual([3, 1]);
  expect(shareWhole([0.1 + 0.2, 0.7])).toEqual([1, 0]);
  expect(shareWhole([])).toEqual([]);
});
