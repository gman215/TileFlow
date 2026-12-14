import { describe, it, expect } from 'vitest';
import { showerSlope } from '../shower/slope';
import { tileSuitability, splitShowerLayout, foldStep } from '../shower/envelope';
import { DEFAULT_SHOWER_SLOPE, LIPPAGE_LIMIT } from '../shower/rules';
import { computeLayout } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { cutPieces } from '../cuts';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { Room, TileConfig, Vec2 } from '../types';
import { polygonArea } from '../utils/math';

// 016 R3 — envelope lines and the cuts along them.
const IN = 25.4;
const shower: Room = {
  width: 60 * IN,
  height: 36 * IN,
  anchor: { kind: 'point', at: { x: 30 * IN, y: 18 * IN } },
  shower: { drain: { kind: 'centre', at: { x: 30 * IN, y: 18 * IN }, size: 4 * IN }, slope: DEFAULT_SHOWER_SLOPE, curb: { wall: 2, height: 4 * IN } },
};
const tile = (w: number, h = w): TileConfig => ({ width: w * IN, height: h * IN, grout: w <= 2 ? IN / 16 : IN / 8, pattern: 'grid' });
function lay(room: Room, t: TileConfig, mode: 'center-tile' | 'center-grout' = 'center-grout') {
  const { offsetX, offsetY } = computeAlignmentOffset(room, t, mode);
  return computeLayout(room, t, offsetX, offsetY, DEFAULT_OPTIMIZATION_CONFIG.weights);
}
const slope = showerSlope(shower)!;
/** Which side of line a→b a point is on: -1, 0, 1. */
const side = (a: Vec2, b: Vec2, p: Vec2) => Math.sign(Math.round(((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) * 1e3) / 1e3);

describe('tileSuitability', () => {
  it('2 × 2 in follows the slope; 4 × 4 must be cut; 12 × 24 is large format', () => {
    const two = tileSuitability(slope, tile(2));
    expect(two.fit).toBe('mosaic');
    expect(two.cutOnLines).toBe(false);
    const four = tileSuitability(slope, tile(4));
    expect(four.fit).toBe('cut');
    expect(four.step).toBeGreaterThan(LIPPAGE_LIMIT);
    const big = tileSuitability(slope, tile(12, 24));
    expect(big.fit).toBe('large');
    expect(big.largeFormat).toBe(true);
  });

  it('a centred square drain: the step is s·a/2 on the 5 ft side lines (the worst)', () => {
    // A square 36 × 36 shower has equal slopes s on all four facets.
    const sq: Room = { ...shower, width: 36 * IN, shower: { ...shower.shower!, drain: { kind: 'centre', at: { x: 18 * IN, y: 18 * IN }, size: 4 * IN } } };
    const sl = showerSlope(sq)!;
    expect(foldStep(sl, tile(12)) / IN).toBeCloseTo((DEFAULT_SHOWER_SLOPE * 12) / 2, 9);
  });

  it('a linear drain is planar: any tile', () => {
    const lin = showerSlope({ ...shower, shower: { ...shower.shower!, drain: { kind: 'linear', wall: 3, offset: 0, length: 32 * IN, width: 2.5 * IN } } })!;
    const s = tileSuitability(lin, tile(12, 24));
    expect(s.fit).toBe('planar');
    expect(s.largeFormat).toBe(true);
    expect(s.cutOnLines).toBe(false);
  });
});

describe('splitShowerLayout', () => {
  it('4 × 4 tile: pieces sum to the tile less the drain, none crosses a line, counts unchanged', () => {
    const t = tile(4);
    const layout = lay(shower, t);
    const split = splitShowerLayout(layout, slope, true);
    expect(split.foldTiles.length).toBeGreaterThan(10);
    expect(split.drainTiles.length).toBeGreaterThan(0);
    expect(split.layout.fullTileCount).toBe(layout.fullTileCount);
    expect(split.layout.cutTileCount).toBe(layout.cutTileCount);
    const before = layout.tiles.reduce((s, x) => s + (x.isOutside ? 0 : x.pieces.reduce((a, p) => a + polygonArea(p), 0)), 0);
    const after = split.layout.tiles.reduce((s, x) => s + (x.isOutside ? 0 : x.pieces.reduce((a, p) => a + polygonArea(p), 0)), 0);
    // The grate sits on a joint crossing: the two grout strips under it were never tile.
    const g = t.grout;
    const grate = (4 * IN) ** 2 - (2 * g * 4 * IN - g * g);
    expect(after).toBeCloseTo(before - grate, -1);
    for (const id of split.foldTiles) {
      const tl = split.layout.tiles[id];
      for (const p of tl.pieces) {
        for (const l of slope.lines) {
          const sides = new Set(p.vertices.map((v) => side(l.from, l.to, v)).filter((x) => x !== 0));
          // a piece on this line's reach is on one side only
          const onSeg = p.vertices.some((v) => {
            const t2 = ((v.x - l.from.x) * (l.to.x - l.from.x) + (v.y - l.from.y) * (l.to.y - l.from.y)) / ((l.to.x - l.from.x) ** 2 + (l.to.y - l.from.y) ** 2);
            return t2 > 0 && t2 < 1;
          });
          if (onSeg) expect(sides.size).toBeLessThanOrEqual(1);
        }
      }
    }
    // the cut list reads the split pieces: angled cuts along the lines
    const cuts = cutPieces(split.layout, t);
    expect(cuts.some((c) => c.kind === 'angled')).toBe(true);
    expect(new Set(cuts.map((c) => c.tileId)).size).toBeGreaterThan(layout.cutTileCount);
  });

  it('a 2 × 2 mosaic is not split on the lines — only the grate is cut out', () => {
    const t = tile(2);
    const layout = lay(shower, t);
    const split = splitShowerLayout(layout, slope, tileSuitability(slope, t).cutOnLines);
    expect(split.foldTiles).toHaveLength(0);
    expect(split.drainTiles.length).toBeGreaterThan(0);
  });

  it('grate centred on a 12 × 12 tile: that tile is cut in two and notched round it', () => {
    const t = tile(12);
    const layout = lay(shower, t, 'center-tile');
    const split = splitShowerLayout(layout, slope, false);
    expect(split.drainTiles).toHaveLength(1);
    const tl = split.layout.tiles[split.drainTiles[0]];
    expect(tl.pieces).toHaveLength(2);
    const sum = tl.pieces.reduce((a, p) => a + polygonArea(p), 0);
    expect(sum).toBeCloseTo((12 * IN) ** 2 - (4 * IN) ** 2, 0);
    const cuts = cutPieces(split.layout, t).filter((c) => c.tileId === tl.id);
    expect(cuts.map((c) => c.kind)).toEqual(['notched', 'notched']);
  });
});

describe('the largest tile that follows the slope', () => {
  const at = (slope: number, x = 30) => showerSlope({ ...shower, shower: { ...shower.shower!, slope, drain: { kind: 'centre', at: { x: x * IN, y: 18 * IN }, size: 4 * IN } } })!;
  for (const [what, sl] of [
    ['¼ in/ft', at(0.25 / 12)],
    ['⅜ in/ft', at(0.375 / 12)],
    ['½ in/ft', at(0.5 / 12)],
    ['¼ in/ft, drain off centre', at(0.25 / 12, 20)],
  ] as const) {
    it(`${what}: a square tile of that size follows, a little bigger is cut`, () => {
      const max = tileSuitability(sl, tile(12)).maxFollowing;
      expect(Number.isFinite(max)).toBe(true);
      expect(tileSuitability(sl, { ...tile(1), width: max * 0.999, height: max * 0.999 }).fit).toBe('mosaic');
      expect(tileSuitability(sl, { ...tile(1), width: max * 1.05, height: max * 1.05 }).fit).toBe('cut');
    });
  }
  it('2 × 2 follows at ¼ in/ft but not at ½ in/ft — the advice must come from the engine, not a fixed size', () => {
    expect(tileSuitability(at(0.25 / 12), tile(2)).fit).toBe('mosaic');
    expect(tileSuitability(at(0.5 / 12), tile(2)).fit).toBe('cut');
  });
});
