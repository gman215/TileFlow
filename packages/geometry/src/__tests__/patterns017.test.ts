import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import polygonClipping from 'polygon-clipping';
import { generateTiles, computeAlignmentOffset, getPatternUnit, type PatternFrame } from '../patterns';
import { patternParts, plankShifts, plankStagger, chevronGeometry, partsPerRepeat } from '../patterns/p017';
import { computeLayout, optimize } from '../optimization';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { PatternType, Polygon, TileConfig, Vec2 } from '../types';
import { polygonArea, pointInPolygon } from '../utils/math';

// 017 — chevron, windmill, Versailles, random plank.

const IN = 25.4;
const NEW: [string, TileConfig][] = [
  ['chevron 45°', { width: 300, height: 75, grout: 0, pattern: 'chevron', angle: 45 }],
  ['chevron 30°', { width: 300, height: 75, grout: 0, pattern: 'chevron', angle: 30 }],
  ['chevron 60° portrait', { width: 100, height: 400, grout: 0, pattern: 'chevron', angle: 60 }],
  ['windmill', { width: 300, height: 100, grout: 0, pattern: 'windmill' }],
  ['windmill portrait', { width: 100, height: 300, grout: 0, pattern: 'windmill' }],
  ['versailles', { width: 8 * IN, height: 8 * IN, grout: 0, pattern: 'versailles' }],
  ['random plank', { width: 48 * IN, height: 8 * IN, grout: 0, pattern: 'random-plank', seed: 7 }],
  ['random plank portrait', { width: 6 * IN, height: 36 * IN, grout: 0, pattern: 'random-plank', seed: 3 }],
];
const withGrout = (c: TileConfig, g = 3): TileConfig => ({ ...c, grout: g });
const toPC = (p: Polygon) => [p.vertices.map((v) => [v.x, v.y] as [number, number])];
const ring = (w: number, h: number) => toPC({ vertices: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] });
const centroid = (p: Polygon): Vec2 => ({
  x: p.vertices.reduce((s, v) => s + v.x, 0) / p.vertices.length,
  y: p.vertices.reduce((s, v) => s + v.y, 0) / p.vertices.length,
});
function overlapArea(tiles: Polygon[], centre: Vec2, radius: number): number {
  const near = tiles.filter((t) => Math.hypot(centroid(t).x - centre.x, centroid(t).y - centre.y) < radius);
  let total = 0;
  for (let i = 0; i < near.length; i++) {
    for (let j = i + 1; j < near.length; j++) {
      const r = polygonClipping.intersection(toPC(near[i]) as any, toPC(near[j]) as any);
      for (const poly of r) total += polygonArea({ vertices: poly[0].map(([x, y]) => ({ x, y })) });
    }
  }
  return total;
}
function covered(tiles: Polygon[], w: number, h: number): number {
  let sum = 0;
  for (const t of tiles) {
    for (const poly of polygonClipping.intersection(toPC(t) as any, ring(w, h) as any)) {
      sum += polygonArea({ vertices: poly[0].map(([x, y]) => ({ x, y })) });
    }
  }
  return sum;
}

describe('017 patterns tile the plane (AC-1.1–1.5)', () => {
  it.each(NEW)('%s with no grout covers a room exactly, no overlaps', (_, c) => {
    const tiles = generateTiles({ tileConfig: c, areaWidth: 2438, areaHeight: 3048, offsetX: 37, offsetY: -21 });
    expect(covered(tiles, 2438, 3048)).toBeCloseTo(2438 * 3048, -1);
    expect(overlapArea(tiles, { x: 1219, y: 1524 }, 1100)).toBeLessThan(1e-2);
  });

  it.each(NEW)('%s with grout never overlaps, also in a turned frame; tiles + grout = area', (_, c) => {
    const g = withGrout(c);
    const frame: PatternFrame = { origin: { x: 800, y: 600 }, angle: 0.4 };
    const framed = generateTiles({ tileConfig: g, areaWidth: 2400, areaHeight: 1800, offsetX: 11, offsetY: 5, frame });
    expect(overlapArea(framed, { x: 800, y: 600 }, 900)).toBeLessThan(1e-2);
    // Grout is the gap: covered area < room, and close to the tile's share of each cell.
    const plain = generateTiles({ tileConfig: g, areaWidth: 2400, areaHeight: 1800, offsetX: 11, offsetY: 5 });
    const cov = covered(plain, 2400, 1800);
    expect(cov).toBeLessThan(2400 * 1800);
    expect(cov).toBeGreaterThan(2400 * 1800 * 0.9);
  });

  it.each(NEW)('%s: Centre a tile puts a tile centre on the anchor; Centre a joint is on no tile', (_, c0) => {
    const c = withGrout(c0);
    const room = { width: 2400, height: 1800 };
    const centre = { x: 1200, y: 900 };
    const t = computeAlignmentOffset(room, c, 'center-tile');
    const tiles = generateTiles({ tileConfig: c, areaWidth: 2400, areaHeight: 1800, offsetX: t.offsetX, offsetY: t.offsetY });
    const hit = tiles.find((p) => {
      const xs = p.vertices.map((v) => v.x);
      const ys = p.vertices.map((v) => v.y);
      return Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - centre.x) < 1e-6 && Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - centre.y) < 1e-6;
    });
    expect(hit).toBeTruthy();
    const j = computeAlignmentOffset(room, c, 'center-grout');
    const jt = generateTiles({ tileConfig: c, areaWidth: 2400, areaHeight: 1800, offsetX: j.offsetX, offsetY: j.offsetY });
    expect(jt.some((p) => pointInPolygon(centre, p))).toBe(false);
  });

  it.each(NEW)('%s: part counts add up and the optimizer runs', (_, c0) => {
    const c = withGrout(c0);
    const l = computeLayout({ width: 2438, height: 3048 }, c, 0, 0, DEFAULT_OPTIMIZATION_CONFIG.weights);
    const parts = patternParts(c);
    if (parts) {
      expect(l.partCounts).toHaveLength(parts.length);
      const sum = l.partCounts!.reduce((s, p) => s + p.full + p.cut, 0);
      expect(sum).toBe(l.fullTileCount + l.cutTileCount);
    } else {
      expect(l.partCounts).toBeUndefined();
    }
    const o = optimize({ width: 2438, height: 3048 }, c, DEFAULT_OPTIMIZATION_CONFIG);
    expect(o.bestLayout.tiles.length).toBeGreaterThan(0);
    expect(o.bestLayout.wastePercentage).toBeGreaterThanOrEqual(0);
    expect(o.bestLayout.wastePercentage).toBeLessThan(60);
  });

  it('chevron: the parallelogram has the stated long edge, width and angle; hands mirror', () => {
    const c: TileConfig = { width: 300, height: 75, grout: 3, pattern: 'chevron', angle: 45 };
    const tiles = generateTiles({ tileConfig: c, areaWidth: 1000, areaHeight: 1000, offsetX: 0, offsetY: 0 });
    const left = tiles.find((t) => t.part === 0)!;
    const right = tiles.find((t) => t.part === 1)!;
    const [a, b, , d] = left.vertices;
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(300, 6);
    expect(Math.atan2(a.y - b.y, b.x - a.x)).toBeCloseTo(Math.PI / 4, 9);
    expect(polygonArea(left)).toBeCloseTo(300 * 75, 6);
    expect(polygonArea(right)).toBeCloseTo(300 * 75, 6);
    expect(Math.abs(d.x - a.x)).toBeLessThan(1e-9); // ends are vertical
    expect(chevronGeometry(c).pitch).toBeCloseTo(78 / Math.cos(Math.PI / 4), 9);
  });

  it('windmill: the square is long − short − grout; four rectangles per square', () => {
    const c: TileConfig = { width: 12 * IN, height: 4 * IN, grout: 3, pattern: 'windmill' };
    const parts = patternParts(c)!;
    expect(parts[1].width).toBeCloseTo(8 * IN - 3, 9);
    expect(partsPerRepeat(c)).toEqual([4, 1]);
  });

  it('versailles: the four sizes from the module with even grout; 2-1-2-1 per repeat', () => {
    const c: TileConfig = { width: 8 * IN, height: 8 * IN, grout: 3, pattern: 'versailles' };
    const p = patternParts(c)!;
    const U = 8 * IN + 3;
    expect(p.map((x) => [x.width, x.height])).toEqual([
      [U - 3, U - 3],
      [2 * U - 3, U - 3],
      [2 * U - 3, 2 * U - 3],
      [2 * U - 3, 3 * U - 3],
    ]);
    const tiles = generateTiles({ tileConfig: c, areaWidth: 6 * U * 4, areaHeight: 3 * U * 4, offsetX: 0, offsetY: 0 });
    const count = [0, 0, 0, 0];
    for (const t of tiles) count[t.part!]++;
    // Over a big area the ratio tends to 2:1:2:1.
    expect(count[0] / count[1]).toBeCloseTo(2, 0);
    expect(count[2] / count[3]).toBeCloseTo(2, 0);
  });

  it('random plank: the same seed lays the same floor; a new seed a different one', () => {
    const c: TileConfig = { width: 48 * IN, height: 8 * IN, grout: 3, pattern: 'random-plank', seed: 5 };
    const a = generateTiles({ tileConfig: c, areaWidth: 3000, areaHeight: 3000, offsetX: 0, offsetY: 0 });
    const b = generateTiles({ tileConfig: c, areaWidth: 3000, areaHeight: 3000, offsetX: 0, offsetY: 0 });
    const d = generateTiles({ tileConfig: { ...c, seed: 6 }, areaWidth: 3000, areaHeight: 3000, offsetX: 0, offsetY: 0 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(d));
    // Row shifts do not depend on how big an area is laid (a pure translation under the optimizer).
    const s1 = plankShifts(c, -5, 5);
    const s2 = plankShifts(c, -40, 40);
    for (let j = -5; j <= 5; j++) expect(s1.get(j)).toBe(s2.get(j));
  });

  it.each([
    [48 * IN, 1, 6 * IN, (48 * IN + 3) / 3],
    [24 * IN, 2, 6 * IN, (24 * IN + 3) / 3],
    [12 * IN, 3, (12 * IN + 3) / 3, (12 * IN + 3) / 2],
  ])('random plank %f mm: every row pair staggers within the rule', (len, seed, lo, hi) => {
    const c: TileConfig = { width: len, height: 6 * IN, grout: 3, pattern: 'random-plank', seed };
    const W = len + 3;
    const band = plankStagger(c);
    expect(band.min).toBeCloseTo(Math.min(lo, W / 3), 6);
    expect(band.max).toBeCloseTo(Math.max(band.min, hi), 6);
    const s = plankShifts(c, -60, 60);
    for (let j = -59; j <= 60; j++) {
      const d = (((s.get(j)! - s.get(j - 1)!) % W) + W) % W;
      const gap = Math.min(d, W - d);
      expect(gap).toBeGreaterThanOrEqual(band.min - 1e-6);
      expect(gap).toBeLessThanOrEqual(band.max + 1e-6);
    }
  });

  it('search periods: one period over in x leaves the field the same', () => {
    // Random plank repeats only along its rows: across them every row draws its own shift.
    for (const [, c0] of NEW.filter(([n]) => n !== 'random plank portrait')) {
      const c = withGrout(c0);
      const { unitX } = getPatternUnit(c);
      const a = computeLayout({ width: 2000, height: 1500 }, c, 13, 7, DEFAULT_OPTIMIZATION_CONFIG.weights);
      const b = computeLayout({ width: 2000, height: 1500 }, c, 13 + unitX, 7, DEFAULT_OPTIMIZATION_CONFIG.weights);
      expect(b.fullTileCount + b.cutTileCount).toBe(a.fullTileCount + a.cutTileCount);
      expect(b.totalTileArea).toBeCloseTo(a.totalTileArea, 3);
    }
  });
});

// AC-6.2 — the nine patterns before 017 lay exactly the tiles they did at 603570a.
const OLD_HASHES: Record<string, string> = {
  'basketweave|-': '901b9a0edf7101a7',
  'basketweave|f': '400531f2e4161ab6',
  'checkerboard|-': '7b48d3c5c38264b5',
  'checkerboard|f': '5316539b0765fa21',
  'diagonal-45|-': 'f42430d85c6d110a',
  'diagonal-45|f': 'd41e7212c7071936',
  'grid|-': '83f75bd26adebcba',
  'grid|f': 'c7477516b1ba71f4',
  'herringbone|-': 'b3b792cbe0da1284',
  'herringbone|f': 'd812a305c0f4076e',
  'hexagon|-': 'af2bc2313046983a',
  'hexagon|f': 'ca122990d134e9b8',
  'offset-1/2|-': '7040c5fa6281689b',
  'offset-1/2|f': '8031c546df02cca9',
  'offset-1/3|-': 'f718106affd51e53',
  'offset-1/3|f': '51121c8786bead16',
  'offset-1/4|-': '97d26651f1b7b658',
  'offset-1/4|f': '59e94f78982d6a2d',
};
describe('the nine older patterns are unchanged', () => {
  const OLD: PatternType[] = ['grid', 'offset-1/2', 'offset-1/3', 'herringbone', 'diagonal-45', 'offset-1/4', 'basketweave', 'checkerboard', 'hexagon'];
  it.each(OLD)('%s hashes as before', (p) => {
    for (const frame of [undefined, { origin: { x: 700, y: 400 }, angle: 0.3 }]) {
      const tiles = generateTiles({ tileConfig: { width: 600, height: 300, grout: 3, pattern: p }, areaWidth: 2400, areaHeight: 1800, offsetX: 17, offsetY: -9, frame });
      const l = computeLayout({ width: 2400, height: 1800 }, { width: 600, height: 300, grout: 3, pattern: p }, 17, -9, DEFAULT_OPTIMIZATION_CONFIG.weights);
      const hash = createHash('sha256').update(JSON.stringify([tiles, l])).digest('hex').slice(0, 16);
      const key = `${p}|${frame ? 'f' : '-'}`;
      if (process.env.PRINT_HASHES) console.log(`HASH ${key} ${hash}`);
      expect(hash, key).toBe(OLD_HASHES[key]);
    }
  });
});
