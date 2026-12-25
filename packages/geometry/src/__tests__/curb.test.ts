import { describe, expect, it } from 'vitest';
import { computeLayout, curbLine, curbPoint, cutPieces, layoutCurb, tileFaceArea, withMix, type CurbTile, type Polygon, type Room, type TileConfig } from '../index';

// 039 — tile on a shower's curb.

const IN = 25.4;
type Sys = 'metric' | 'imperial';
const u = (s: Sys, mm: number, inches: number) => (s === 'metric' ? mm : inches * IN);
const mosaic = (s: Sys): TileConfig => ({ width: u(s, 50, 2), height: u(s, 50, 2), grout: u(s, 3, 1 / 8), pattern: 'grid' });
const big = (s: Sys): TileConfig => ({ width: u(s, 300, 12), height: u(s, 600, 24), grout: u(s, 3, 1 / 8), pattern: 'offset-1/3' });
const room = (s: Sys, tile: Partial<CurbTile> | null, more: Partial<Room> = {}): Room => ({
  width: u(s, 1500, 60),
  height: u(s, 900, 36),
  shower: { drain: { kind: 'centre', at: { x: 700, y: 450 }, size: 100 }, slope: 1 / 48, curb: { wall: 2, height: u(s, 100, 4) } },
  ...(tile ? { curbTile: { on: true, width: u(s, 125, 5), ...tile } } : {}),
  ...more,
});
const weights = { alpha: 0.7, beta: 0.3 };
const extent = (p: Polygon) => ({ y0: Math.min(...p.vertices.map((v) => v.y)), y1: Math.max(...p.vertices.map((v) => v.y)), x0: Math.min(...p.vertices.map((v) => v.x)), x1: Math.max(...p.vertices.map((v) => v.x)) });

describe.each(['metric', 'imperial'] as Sys[])('%s', (s) => {
  const L = u(s, 1500, 60), h = u(s, 100, 4), w = u(s, 125, 5);
  it.each([
    ['mosaic', mosaic(s)],
    ['large tile', big(s)],
    ['checkerboard', { ...mosaic(s), pattern: 'checkerboard' as const }],
    ['hexagon', { ...mosaic(s), pattern: 'hexagon' as const }],
    ['versailles', { ...mosaic(s), width: 400, height: 400, pattern: 'versailles' as const }],
    ['herringbone', { ...mosaic(s), width: u(s, 150, 6), pattern: 'herringbone' as const }],
  ])('%s: top and both faces, tiled once, never short', (_n, tile) => {
    const c = layoutCurb(room(s, {}), tile)!;
    expect(c.result.roomArea).toBeCloseTo(L * (2 * h + w), 1);
    expect(c.faces.map((f) => [f.id, f.y, f.height])).toEqual([['outside', 0, h], ['top', h, w], ['inside', h + w, h]]);
    expect(c.result.totalTileArea / c.result.roomArea).toBeGreaterThan(0.75);
    // Every piece on one face; ids are unique, so cuts and ticks are too.
    expect(new Set(c.result.tiles.map((t) => t.id)).size).toBe(c.result.tiles.length);
    for (const t of c.result.tiles) {
      const e = extent(t.clipped);
      expect(c.faces.some((f) => e.y0 > f.y - 0.01 && e.y1 < f.y + f.height + 0.01)).toBe(true);
    }
    // The tiles counted can hold what is laid, and are no more than the pieces.
    const used = c.result.fullTileCount + c.result.cutTileCount;
    expect(used).toBeLessThanOrEqual(c.result.fullTileCount + c.pieces);
    if (tile.pattern !== 'versailles') expect(used * tileFaceArea(tile)).toBeGreaterThanOrEqual(c.result.totalTileArea - 1);
    if (c.result.variantCounts) expect(c.result.variantCounts.reduce((a, v) => a + v.full + v.cut, 0)).toBe(used);
  });
  it('strips are ripped several from a large tile', () => {
    const c = layoutCurb(room(s, {}), big(s))!;
    // Five 12 in pieces a face, 4 or 5 in high: five of them from a 24 in tile. Nine 24 in ones would take four tiles.
    expect([c.pieces, c.result.fullTileCount, c.result.cutTileCount]).toEqual([15, 0, 3]);
    expect(cutPieces(c.result, c.tileConfig)).toHaveLength(15);
  });
  it('joints line up over the three faces', () => {
    const c = layoutCurb(room(s, {}), mosaic(s))!;
    const xs = c.faces.map((f) => [...new Set(c.result.tiles.filter((t) => extent(t.clipped).y0 >= f.y - 0.01 && extent(t.clipped).y1 <= f.y + f.height + 0.01).map((t) => +extent(t.clipped).x0.toFixed(2)))].sort((a, b) => a - b));
    expect(xs[1]).toEqual(xs[0]);
    expect(xs[2]).toEqual(xs[0]);
  });
  it('its own tile, its own width, a shorter length in the middle of the wall', () => {
    const c = layoutCurb(room(s, { tile: big(s), width: 150, length: 800 }), mosaic(s))!;
    expect(c.tileConfig).toEqual(big(s));
    expect(c.result.roomArea).toBeCloseTo(800 * (2 * h + 150), 1);
    expect(c.length).toBe(800);
    const mid = curbPoint(c, 400, 2 * h + 150);
    expect(mid.x).toBeCloseTo(L / 2, 6);
    expect(mid.y).toBeCloseTo(u(s, 900, 36), 6);
    // Longer than its wall it is its wall's.
    expect(layoutCurb(room(s, { length: 9e4 }), mosaic(s))!.length).toBeCloseTo(L, 6);
  });
});

describe('where it stands', () => {
  it.each([[0, 'top', { x: 0, y: -1 }], [1, 'right', { x: 1, y: 0 }], [2, 'bottom', { x: 0, y: 1 }], [3, 'left', { x: -1, y: 0 }]])('wall %i (%s): outside the pan, its left end first as you face out', (wall, _n, out) => {
    const l = curbLine({ width: 1500, height: 900 }, wall as number)!;
    expect(l.out.x).toBeCloseTo((out as { x: number }).x, 9);
    expect(l.out.y).toBeCloseTo((out as { y: number }).y, 9);
    // Facing out (y down), right is `out` turned a quarter clockwise on screen.
    expect((l.b.x - l.a.x) * -l.out.y + (l.b.y - l.a.y) * l.out.x).toBeCloseTo(l.length, 6);
  });
  it('unfolds: the floor outside, over the top, the floor inside', () => {
    const c = layoutCurb(room('metric', {}), mosaic('metric'))!;
    const at = (y: number) => curbPoint(c, 0, y);
    expect(at(0)).toMatchObject({ y: 900 + 125, z: 0 });
    expect(at(100)).toMatchObject({ y: 900 + 125, z: 100 });
    expect(at(225)).toMatchObject({ y: 900, z: 100 });
    expect(at(325)).toMatchObject({ y: 900, z: 0 });
  });
});

describe('only when it is there and on', () => {
  const s: Sys = 'metric';
  const lay = (r: Room) => withMix(computeLayout(r, mosaic(s), 0, 0, weights), r, mosaic(s));
  it('off, absent, curbless or on a wall that is gone: the floor as it was, and no curb', () => {
    const plain = lay(room(s, null));
    expect('curb' in plain).toBe(false);
    expect(lay(room(s, { on: false }))).toEqual(plain);
    expect(layoutCurb({ ...room(s, {}), shower: undefined }, mosaic(s))).toBeNull();
    expect(layoutCurb({ ...room(s, {}), shower: { ...room(s, {}).shower!, curb: null } }, mosaic(s))).toBeNull();
    expect(layoutCurb({ ...room(s, {}), shower: { ...room(s, {}).shower!, curb: { wall: 9, height: 100 } } }, mosaic(s))).toBeNull();
  });
  it('nothing of the floor changes for it, border or none', () => {
    for (const mix of [undefined, { border: { width: 150, height: 75, rows: 1, inset: 0, corners: 'butt' as const } }]) {
      const more = mix ? { mix } : {};
      const { curb, ...floor } = lay(room(s, {}, more));
      expect(curb!.id).toBe('curb');
      expect(floor).toEqual(lay(room(s, null, more)));
    }
  });
});
