import { describe, expect, it } from 'vitest';
import { layoutRun } from '../walls/layout';
import { nicheCuts, nichePoint, packStrips, runProducts, shelfHeights } from '../walls/niche';
import { runQuality } from '../walls/quality';
import { runCutList } from '../walls/cuts';
import { DEFAULT_OPTIMIZATION_CONFIG as C } from '../types';
import type { NicheInterior, NicheLayout, PatternType, TileConfig, WallFeature, WallRun } from '../types';
import { polygonArea } from '../utils/math';

// 032 T1 — a niche's inside, laid on the wall's joints and counted.

const IN = 25.4;
const big: TileConfig = { width: 24 * IN, height: 12 * IN, grout: IN / 16, pattern: 'offset-1/3' };
const mosaic: TileConfig = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' };

function shower(interior?: NicheInterior, tile: TileConfig = big, box = { x: 24 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN }): WallRun {
  const niche: WallFeature = { id: 'n1', kind: 'niche', ...box, ...(interior ? { interior } : {}) };
  const valve: WallFeature = { id: 'v1', kind: 'valve', x: 14.5 * IN, y: 44.5 * IN, width: 7 * IN, height: 7 * IN, round: true };
  return {
    id: 'run-1',
    name: 'Shower',
    tileConfig: tile,
    alignment: 'center-tile',
    weights: { alpha: 0.7, beta: 0.3 },
    panels: [
      { id: 'p1', width: 36 * IN, height: 96 * IN, features: [], corner: 'inside' },
      { id: 'p2', width: 60 * IN, height: 96 * IN, features: [niche], corner: 'inside' },
      { id: 'p3', width: 36 * IN, height: 96 * IN, features: [valve] },
    ],
  };
}
const D = 3.5 * IN;
const W = 12 * IN;
const H = 24 * IN;
const inside = (over: Partial<NicheInterior> = {}, tile?: TileConfig, box?: Parameters<typeof shower>[2]): NicheLayout => layoutRun(shower({ tiled: true, depth: D, ...over }, tile, box), C).interiors![0];
const surface = (w: number, h: number, d: number, n = 0, t = 0) => w * h + 2 * d * h + 2 * w * d + n * 2 * d * (w - t);
const laidArea = (n: NicheLayout) => n.faces.reduce((a, f) => a + f.result.tiles.reduce((b, t) => b + t.pieces.reduce((c, p) => c + polygonArea(p), 0), 0), 0);

describe('an old niche', () => {
  // Written down from the code before 032 (aa0fc3d).
  it('keeps the counts it had, and has no inside', () => {
    const l = layoutRun(shower(), C);
    expect(Object.keys(l).sort()).toEqual(['holes', 'issues', 'panels', 'runId', 'total']);
    expect(l.total).toMatchObject({ fullTileCount: 13, cutTileCount: 64 });
    expect(l.total.roomArea).toBeCloseTo(7989661.44, 2);
    expect(l.total.wastePercentage).toBeCloseTo(44.591281114718626, 9);
    expect(runProducts(shower(), l)).toEqual([{ kind: 'wall', tileConfig: big, result: l.total, niches: [] }]);
    const o = layoutRun({ ...shower(), alignment: 'optimize' }, C);
    expect(o.total).toMatchObject({ fullTileCount: 11, cutTileCount: 57 });
    expect(o.total.roomArea).toBeCloseTo(7964992.003458222, 2);
  });

  it('switched off is the same as never on', () => {
    expect(layoutRun(shower({ tiled: false, depth: 120, shelves: [200] }), C)).toEqual(layoutRun(shower(), C));
  });

  it('and tiling the inside leaves the wall, its waste and its check alone', () => {
    const run = shower({ tiled: true, depth: D });
    const { interiors, ...wall } = layoutRun(run, C);
    expect(interiors).toHaveLength(1);
    expect(wall).toEqual(layoutRun(shower(), C));
    expect(runQuality(run, layoutRun(run, C))).toEqual(runQuality(shower(), layoutRun(shower(), C)));
  });
});

describe('areas', () => {
  it('the faces are the niche’s surface, with and without shelves', () => {
    expect(inside().total.roomArea).toBeCloseTo(surface(W, H, D), 3);
    expect(inside({ shelves: [300], shelfThickness: 20 }).total.roomArea).toBeCloseTo(surface(W, H, D, 1, 20), 3);
    expect(inside({ shelves: [150, 380], shelfThickness: 25 }).total.roomArea).toBeCloseTo(surface(W, H, D, 2, 25), 3);
  });

  const patterns: PatternType[] = ['grid', 'checkerboard', 'offset-1/2', 'offset-1/3', 'herringbone', 'basketweave', 'diagonal-45', 'hexagon', 'chevron', 'windmill', 'random-plank'];
  it.each(patterns)('with no joints the laid pieces cover it: %s', (pattern) => {
    // Under 1 % of a tile the engine lays nothing, hence the 1 %.
    for (const own of [false, true]) {
      const tile: TileConfig = { width: 100, height: 50, grout: 0, pattern, ...(pattern === 'hexagon' || pattern === 'checkerboard' ? { height: 100 } : {}) };
      const n = own ? inside({ tile, shelves: [280], shelfThickness: 20 }) : inside({ shelves: [280], shelfThickness: 20 }, tile);
      const real = surface(W, H, D, 1, 20);
      expect(n.ownTile).toBe(own);
      expect(laidArea(n)).toBeLessThanOrEqual(real + 1);
      expect(laidArea(n)).toBeGreaterThan(real * 0.99);
    }
  });

  it('with joints, short by about the joints', () => {
    const n = inside({ tile: mosaic });
    const joint = 1 - (2 / 2.125) ** 2;
    expect(1 - laidArea(n) / surface(W, H, D)).toBeGreaterThan(joint * 0.6);
    expect(1 - laidArea(n) / surface(W, H, D)).toBeLessThan(joint * 1.2);
    expect(n.total.totalTileArea).toBeCloseTo(laidArea(n), 3);
  });
});

describe('set-out', () => {
  const edges = (n: NicheLayout, id: string, axis: 'x' | 'y') => {
    const f = n.faces.find((q) => q.id === id)!;
    return [...new Set(f.result.tiles.flatMap((t) => t.original.vertices.map((v) => Math.round((v[axis] + f.at[axis]) * 100) / 100)))];
  };

  it('the back in the run’s tile is the wall’s own lattice', () => {
    for (const pattern of ['offset-1/3', 'herringbone', 'hexagon'] as const) {
      const tile = { width: 100, height: pattern === 'hexagon' ? 100 : 50, grout: 2, pattern };
      const l = layoutRun(shower({ tiled: true, depth: D }, tile), C);
      const key = (v: { x: number; y: number }[], dx = 0, dy = 0) => v.map((p) => `${(p.x + dx).toFixed(2)},${(p.y + dy).toFixed(2)}`).join(' ').replace(/-0\.00/g, '0.00');
      const wall = new Set(l.panels[1].result.tiles.map((t) => key(t.original.vertices)));
      const back = l.interiors![0].faces[0];
      // Tiles cut by the opening are in both: the same tile, seen through.
      const shared = back.result.tiles.filter((t) => wall.has(key(t.original.vertices, back.at.x, back.at.y)));
      const cut = back.result.tiles.filter((t) => !t.isFull && t.coverageRatio < 0.98);
      expect(cut.length).toBeGreaterThan(3);
      expect(shared.length).toBeGreaterThanOrEqual(cut.length);
    }
  });

  it('side courses and sill joints meet the back’s, with a tile edge at the front', () => {
    const n = inside({}, { width: 6 * IN, height: 3 * IN, grout: IN / 16, pattern: 'offset-1/2' });
    const rows = edges(n, 'back-0', 'y');
    for (const id of ['left-0', 'right-0']) for (const y of edges(n, id, 'y')) expect(rows).toContain(y);
    const left = n.faces.find((f) => f.id === 'left-0')!;
    const right = n.faces.find((f) => f.id === 'right-0')!;
    // One piece deep: 3 1/2 in off a 6 in tile, no sliver at the back.
    expect(left.result.tiles.every((t) => Math.min(...t.original.vertices.map((v) => v.x)) === 0)).toBe(true);
    expect(right.result.tiles.every((t) => Math.abs(Math.max(...t.original.vertices.map((v) => v.x)) - D) < 1e-6)).toBe(true);
    // The 3 in side does not reach 3 1/2 in, so the sill's tile is turned: one row.
    const sill = n.faces.find((f) => f.id === 'sill-0')!;
    expect(new Set(sill.result.tiles.map((t) => Math.round(Math.max(...t.clipped.vertices.map((v) => v.y))))).size).toBe(1);
  });

  it('sill joints follow the bottom course of the back', () => {
    const n = inside({}, { width: 100, height: 100, grout: 2, pattern: 'offset-1/2' });
    const back = n.faces[0];
    const bottom = back.result.tiles.filter((t) => Math.max(...t.clipped.vertices.map((v) => v.y)) > back.height - 0.01);
    const x = (ts: typeof bottom) => [...new Set(ts.map((t) => Math.min(...t.original.vertices.map((v) => v.x)).toFixed(2)))].sort();
    expect(x(n.faces.find((f) => f.id === 'sill-0')!.result.tiles)).toEqual(x(bottom));
  });

  it('its own tile is centred on the back', () => {
    const n = inside({ tile: mosaic });
    const xs = n.faces[0].result.tiles.map((t) => t.clipped.vertices.map((v) => v.x)).flat();
    const widths = (edge: 'l' | 'r') => {
      const row = n.faces[0].result.tiles.slice(0).filter((t) => (edge === 'l' ? Math.min(...t.clipped.vertices.map((v) => v.x)) < 0.01 : Math.max(...t.clipped.vertices.map((v) => v.x)) > W - 0.01));
      return row.map((t) => Math.max(...t.clipped.vertices.map((v) => v.x)) - Math.min(...t.clipped.vertices.map((v) => v.x)))[0] ?? 0;
    };
    expect(Math.min(...xs)).toBeCloseTo(W - Math.max(...xs), 6);
    expect(widths('l')).toBeCloseTo(widths('r'), 6);
  });

  it('nichePoint puts every face’s front edge on the wall and its back edge at the depth', () => {
    const n = inside({ shelves: [300] });
    for (const f of n.faces) {
      const c = [[0, 0], [f.width, 0], [f.width, f.height], [0, f.height]].map(([x, y]) => nichePoint(f, D, x, y));
      const depths = [...new Set(c.map((p) => Math.round(p.depth * 1000) / 1000))].sort((a, b) => a - b);
      expect(depths).toEqual(f.kind === 'back' ? [Math.round(D * 1000) / 1000] : f.kind === 'shelf-front' ? [0] : [0, D].map((v) => Math.round(v * 1000) / 1000));
      for (const p of c) {
        expect(p.x).toBeGreaterThanOrEqual(n.box.x - 1e-6);
        expect(p.x).toBeLessThanOrEqual(n.box.x + W + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(n.box.y - 1e-6);
        expect(p.y).toBeLessThanOrEqual(n.box.y + H + 1e-6);
      }
    }
  });
});

it('a niche the wall refuses (off its edge) is not tiled inside either', () => {
  const l = layoutRun(shower({ tiled: true, depth: D }, big, { x: 55 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN }), C);
  expect(l.issues.map((i) => i.featureId)).toEqual(['n1']);
  expect(l.interiors).toBeUndefined();
});

describe('shelves', () => {
  it('are spaced evenly, and one that does not fit is left out and said so', () => {
    expect(shelfHeights(1, 620, 20)).toEqual([300]);
    const [a, b] = shelfHeights(2, 640, 20);
    expect([a, b - a - 20, 640 - b - 20]).toEqual([200, 200, 200]);
    const n = inside({ shelves: [300, 310, 605] });
    expect(n.shelves).toHaveLength(1);
    expect(n.issues).toHaveLength(2);
    // Not a refused feature: the niche is still drawn and cut round.
    expect(layoutRun(shower({ tiled: true, depth: D, shelves: [605] }), C).issues).toEqual([]);
  });
});

describe('counting', () => {
  it('packs strips without overlap, inside the tile, a kerf apart', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 50; k++) {
      const p = Array.from({ length: 1 + Math.floor(rnd() * 20) }, () => ({ width: 10 + rnd() * 290, height: 10 + rnd() * 590 }));
      const at = packStrips(p, 300, 600, 3);
      at.forEach((a, i) => {
        expect(a.x + p[i].width).toBeLessThanOrEqual(300.001);
        expect(a.y + p[i].height).toBeLessThanOrEqual(600.001);
        at.forEach((b, j) => {
          if (j <= i || a.tile !== b.tile) return;
          const apart = a.x + p[i].width + 3 <= b.x + 1e-6 || b.x + p[j].width + 3 <= a.x + 1e-6 || a.y + p[i].height + 3 <= b.y + 1e-6 || b.y + p[j].height + 3 <= a.y + 1e-6;
          expect(apart).toBe(true);
        });
      });
      const area = p.reduce((s, q) => s + q.width * q.height, 0);
      expect(Math.max(...at.map((a) => a.tile)) + 1).toBeGreaterThanOrEqual(Math.ceil(area / 180_000));
    }
  });

  it('strips share tiles, and never fewer tiles than the area needs', () => {
    const n = inside();
    expect(n.total.fullTileCount + n.total.cutTileCount).toBeLessThan(n.pieces);
    expect((n.total.fullTileCount + n.total.cutTileCount) * big.width * big.height).toBeGreaterThan(laidArea(n));
    expect(n.total.wastePercentage).toBeGreaterThan(0);
  });

  it('colours are counted apart and add up', () => {
    const t = inside({}, { width: 100, height: 100, grout: 2, pattern: 'checkerboard' }).total;
    expect(t.variantCounts!.reduce((a, c) => a + c.full, 0)).toBe(t.fullTileCount);
    expect(t.variantCounts!.reduce((a, c) => a + c.cut, 0)).toBe(t.cutTileCount);
  });

  it('runProducts: the run’s tile takes it in; another tile is its own product, once for two niches', () => {
    const run = shower({ tiled: true, depth: D });
    const l = layoutRun(run, C);
    const [p] = runProducts(run, l);
    const n = l.interiors![0];
    expect(p.result.fullTileCount + p.result.cutTileCount).toBe(13 + 64 + n.total.fullTileCount + n.total.cutTileCount);
    expect(p.result.roomArea).toBeCloseTo(l.total.roomArea + surface(W, H, D), 3);
    expect(p.result.wastePercentage).toBe(l.total.wastePercentage);

    const two = shower({ tiled: true, depth: D, tile: mosaic });
    two.panels[0].features.push({ id: 'n2', kind: 'niche', x: 12 * IN, y: 48 * IN, width: W, height: 12 * IN, interior: { tiled: true, depth: D, tile: { ...mosaic } } });
    const l2 = layoutRun(two, C);
    const ps = runProducts(two, l2);
    expect(ps.map((x) => x.kind)).toEqual(['wall', 'niche']);
    expect(ps[0].result).toBe(l2.total);
    expect(ps[1].niches.map((x) => x.featureId).sort()).toEqual(['n1', 'n2']);
    expect(ps[1].result.roomArea).toBeCloseTo(surface(W, H, D) + surface(W, 12 * IN, D), 3);
    // The same tile given as "its own" is not a second product.
    expect(inside({ tile: { ...big } }).ownTile).toBe(false);
  });

  it('the cut list has every inside cut once, on letters the walls do not use', () => {
    const run = shower({ tiled: true, depth: D, shelves: [300] });
    const l = layoutRun(run, C);
    const list = runCutList(l, big, 1);
    expect(list.groups).toEqual(runCutList(layoutRun(shower(), C), big, 1).groups);
    const g = list.niches[0].groups;
    expect(g.reduce((a, x) => a + x.count, 0)).toBe(l.interiors![0].pieces);
    expect(g.every((x) => /^n[A-Z]+$/.test(x.label))).toBe(true);
    expect(nicheCuts(layoutRun(shower(), C), 1)).toEqual([]);
  });

  it('a niche drilled in one large tile is still tiled inside', () => {
    const slab = { width: 1200, height: 1200, grout: 2, pattern: 'grid' as const };
    const l = layoutRun(shower({ tiled: true, depth: D }, slab, { x: 600, y: 1100, width: 300, height: 300 }), C);
    expect(l.holes.some((h) => h.featureId === 'n1')).toBe(true);
    expect(l.interiors![0].total.roomArea).toBeCloseTo(surface(300, 300, D), 3);
  });
});
