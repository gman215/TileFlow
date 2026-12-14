import { describe, it, expect } from 'vitest';
import { cutPieces, groupCuts, setOutLines } from '../cuts';
import { measureCut } from '../cuts/quality';
import { offcutReuse } from '../cuts/reuse';
import { computeLayout } from '../optimization';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { TileConfig } from '../types';

const IN = 25.4;
const W = DEFAULT_OPTIMIZATION_CONFIG.weights;
const room = { width: 8 * 12 * IN, height: 10 * 12 * IN };

describe('017 cuts (T2)', () => {
  it('chevron pieces are measured in the parallelogram\'s own frame and stay within it', () => {
    const c: TileConfig = { width: 12 * IN, height: 3 * IN, grout: 3, pattern: 'chevron', angle: 45 };
    const l = computeLayout(room, c, 0, 0, W);
    const pieces = cutPieces(l, c);
    expect(pieces.length).toBe(l.tiles.filter((t) => !t.isFull).reduce((n, t) => n + t.pieces.length, 0));
    for (const p of pieces) {
      expect(p.part === 0 || p.part === 1).toBe(true);
      expect(p.width).toBeLessThanOrEqual(p.full!.width + 0.5);
      expect(p.height).toBeLessThanOrEqual(p.full!.height + 0.5);
      // Uncut extents: along = ℓ + h·tanθ, across = h
      expect(p.full!.width).toBeCloseTo(12 * IN + 3 * IN, 6);
      expect(p.full!.height).toBeCloseTo(3 * IN, 6);
    }
    // Left and right hands are never one group.
    for (const g of groupCuts(pieces, 1)) expect(new Set(g.pieces.map((p) => p.part)).size).toBe(1);
    expect(new Set(groupCuts(pieces, 1).map((g) => g.part))).toEqual(new Set([0, 1]));
  });

  it('a full chevron tile is not a cut; set-out is from the point', () => {
    const c: TileConfig = { width: 12 * IN, height: 3 * IN, grout: 3, pattern: 'chevron', angle: 45 };
    const l = computeLayout(room, c, 0, 0, W);
    expect(l.fullTileCount).toBeGreaterThan(0);
    const so = setOutLines(room, c, l);
    expect(so.lines.every((x) => !x.onJoint)).toBe(true);
  });

  it('Versailles cuts are measured against their own size, by part', () => {
    const c: TileConfig = { width: 8 * IN, height: 8 * IN, grout: 3, pattern: 'versailles' };
    const l = computeLayout(room, c, 0, 0, W);
    const pieces = cutPieces(l, c);
    for (const p of pieces) {
      const m = measureCut(p, c);
      if (!m) continue;
      expect(m.mm).toBeLessThanOrEqual(Math.max(p.full!.width, p.full!.height) + 0.5);
    }
    const parts = new Set(pieces.map((p) => p.part));
    expect(parts.size).toBeGreaterThan(1);
    // A large piece cut to 10 in is not "thin" against the small square.
    const big = pieces.find((p) => p.part === 3 && p.kind === 'straight');
    if (big) {
      const m = measureCut(big, c)!;
      expect(m.thin).toBe(Math.min(big.width / big.full!.width, big.height / big.full!.height) < 1 / 3);
    }
  });

  it('offcut reuse refuses several sizes or hands', () => {
    for (const pattern of ['chevron', 'windmill', 'versailles'] as const) {
      const c: TileConfig = { width: 12 * IN, height: 4 * IN, grout: 3, pattern };
      const l = computeLayout(room, c, 0, 0, W);
      expect(offcutReuse([cutPieces(l, c)], c).matches).toHaveLength(0);
    }
  });
});
