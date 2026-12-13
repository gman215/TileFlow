import { describe, it, expect } from 'vitest';
import { computeLayout } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { layoutQuality, evaluateSetOut, measureCut, SLIVER_FRACTION } from '../cuts/quality';
import { cutPieces } from '../cuts';
import { DEFAULT_OPTIMIZATION_CONFIG, tileFaceArea } from '../types';
import type { AlignmentMode, Polygon, Room, TileConfig } from '../types';

// 023 R4 — the check's figures.
const IN = 25.4;
const weights = DEFAULT_OPTIMIZATION_CONFIG.weights;
const ring = (pts: [number, number][]): Polygon => ({ vertices: pts.map(([x, y]) => ({ x, y })) });

function lay(room: Room, tile: TileConfig, mode: Exclude<AlignmentMode, 'optimize'>) {
  const { offsetX, offsetY } = computeAlignmentOffset(room, tile, mode);
  return computeLayout(room, tile, offsetX, offsetY, weights);
}

describe('layoutQuality', () => {
  it('a 10 × 12 ft bathroom, 12 × 24 tile, joint down the middle: hand-computed edge cuts, centred both ways', () => {
    const room: Room = { width: 120 * IN, height: 144 * IN };
    const tile: TileConfig = { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' };
    const q = layoutQuality(lay(room, tile, 'center-grout'), tile, room);
    // From the centre joint: n full tiles and n joints, the rest (less half a joint) is the cut.
    const cutX = 60 * IN - 4 * (tile.width + tile.grout) - tile.grout / 2;
    const cutY = 72 * IN - 2 * (tile.height + tile.grout) - tile.grout / 2;
    expect(q.sides!.left).toBeCloseTo(cutX, 3);
    expect(q.sides!.right).toBeCloseTo(cutX, 3);
    expect(q.sides!.top).toBeCloseTo(cutY, 3);
    expect(q.centred).toEqual({ x: true, y: true });
    expect(q.smallestCut!.mm).toBeCloseTo(cutX, 3);
    expect(q.thin.count).toBe(0);
  });

  it('a centred tile that leaves 50 mm strips: thin on all four walls, still centred', () => {
    const room: Room = { width: 1000, height: 1000 };
    const tile: TileConfig = { width: 300, height: 300, grout: 0, pattern: 'grid' };
    const q = layoutQuality(lay(room, tile, 'center-tile'), tile, room);
    expect(q.smallestCut!.mm).toBeCloseTo(50, 3);
    expect(q.thin.smallestMm).toBeCloseTo(50, 3);
    // 4 strips of 3 pieces each, minus nothing: corners included.
    expect(q.thin.count).toBe(16);
    const sides = q.thin.at.map((s) => (s.kind === 'wall' ? s.side : 'cutout')).sort();
    expect(sides).toEqual(['bottom', 'left', 'right', 'top']);
    expect(q.centred).toEqual({ x: true, y: true });
  });

  it('an off-centre point anchor: 30 mm on the left, 70 mm on the right — not centred across', () => {
    const room: Room = { width: 1000, height: 1000, anchor: { kind: 'point', at: { x: 480, y: 500 } } };
    const tile: TileConfig = { width: 300, height: 300, grout: 0, pattern: 'grid' };
    const q = layoutQuality(lay(room, tile, 'center-tile'), tile, room);
    expect(q.sides!.left).toBeCloseTo(30, 3);
    expect(q.sides!.right).toBeCloseTo(70, 3);
    expect(q.centred).toEqual({ x: false, y: true });
    expect(q.smallestCut!.at).toMatchObject({ kind: 'wall', side: 'left' });
  });

  it('a layout with no cuts has no smallest cut and counts as centred', () => {
    const room: Room = { width: 900, height: 900 };
    const tile: TileConfig = { width: 300, height: 300, grout: 0, pattern: 'grid' };
    const result = lay(room, tile, 'center-tile');
    expect(result.cutTileCount).toBe(0);
    const q = layoutQuality(result, tile, { ...room });
    expect(q.smallestCut).toBeNull();
    expect(q.thin.count).toBe(0);
    expect(q.centred).toEqual({ x: true, y: true });
  });

  it('cuts beside a cut-out are placed "around cut-out n"', () => {
    const room: Room = {
      width: 2000,
      height: 2000,
      shape: { boundary: ring([[0, 0], [2000, 0], [2000, 2000], [0, 2000]]), holes: [ring([[880, 880], [1420, 880], [1420, 1420], [880, 1420]])] },
    };
    // Centred tile on a 300 grid: tiles at 850..1150 and 1150..1450 straddle the island's 880 and 1420 edges.
    const tile: TileConfig = { width: 300, height: 300, grout: 0, pattern: 'grid' };
    const q = layoutQuality(lay(room, tile, 'center-tile'), tile, room);
    expect(q.thin.at.some((s) => s.kind === 'cutout' && s.index === 0)).toBe(true);
    // 30 mm strips and L's are left round the island.
    expect(q.thin.smallestMm).toBeGreaterThan(20);
    expect(q.thin.smallestMm).toBeLessThan(45);
  });

  it('diagonal layouts report no sides', () => {
    const room: Room = { width: 1500, height: 1200 };
    const tile: TileConfig = { width: 300, height: 300, grout: 3, pattern: 'diagonal-45' };
    const q = layoutQuality(lay(room, tile, 'center-tile'), tile, room);
    expect(q.sides).toBeNull();
    expect(q.centred).toBeNull();
    expect(q.smallestCut).not.toBeNull();
  });
});

describe('measureCut', () => {
  const tile: TileConfig = { width: 300, height: 600, grout: 0, pattern: 'grid' };
  const piece = (width: number, height: number, kind: 'straight' | 'corner' | 'shave' = 'straight') =>
    ({ tileId: 0, piece: 0, kind, width, height, area: width * height, labelAt: { x: 0, y: 0 }, labelSize: 1 });

  it('a straight cut is its short side; a corner its smaller cut side', () => {
    expect(measureCut(piece(120, 600), tile)).toEqual({ mm: 120, thin: false });
    expect(measureCut(piece(250, 150, 'corner'), tile)!.mm).toBe(150);
  });
  it('shaves and uncut pieces are not cuts', () => {
    expect(measureCut(piece(300, 600, 'shave'), tile)).toBeNull();
    expect(measureCut(piece(300, 600), tile)).toBeNull();
  });
  it('thin: a cut under a third of the side it was cut from — for a straight cut, the brief\'s area rule too', () => {
    expect(measureCut(piece(99, 600), tile)!.thin).toBe(true); // 99 < 300/3
    expect(measureCut(piece(300, 199), tile)!.thin).toBe(true); // 199 < 600/3
    expect(99 * 600 < tileFaceArea(tile) * SLIVER_FRACTION).toBe(true); // the brief agrees on a straight cut
    // A corner piece with both cuts over a third is not thin, however small its area.
    expect(measureCut(piece(110, 210, 'corner'), tile)!.thin).toBe(false);
    expect(measureCut(piece(200, 600), tile)!.thin).toBe(false);
  });
});

describe('evaluateSetOut', () => {
  it('matches the pipeline: Least waste equals optimize, a fixed mode equals the placed layout', () => {
    const room: Room = { width: 120 * IN, height: 144 * IN };
    const tile: TileConfig = { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' };
    const fixed = evaluateSetOut('j', room, tile, DEFAULT_OPTIMIZATION_CONFIG, 'center-grout');
    const direct = lay(room, tile, 'center-grout');
    expect(fixed.wastePct).toBeCloseTo(direct.wastePercentage, 9);
    expect(fixed.cutCount).toBe(direct.cutTileCount);
    expect(fixed.preview!.full.length).toBe(direct.fullTileCount);
    const pieces = cutPieces(direct, tile).filter((p) => p.kind !== 'shave');
    expect(fixed.preview!.cut.length + fixed.preview!.thin.length).toBeGreaterThanOrEqual(pieces.length);
    const least = evaluateSetOut('l', room, tile, DEFAULT_OPTIMIZATION_CONFIG, 'optimize');
    expect(least.wastePct).toBeLessThanOrEqual(fixed.wastePct + 1e-9);
  });
});
