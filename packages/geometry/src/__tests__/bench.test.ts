import polygonClipping from 'polygon-clipping';
import { describe, expect, it } from 'vitest';
import {
  benchPoint,
  DEFAULT_OPTIMIZATION_CONFIG as C,
  layoutRun,
  runCutList,
  runProducts,
  runSurfaces,
  type BenchLayout,
  type PatternType,
  type Polygon,
  type RunLayout,
  type TileConfig,
  type WallBench,
  type WallFeature,
  type WallRun,
} from '../index';

// 039 — a bench against a wall of a run.

const IN = 25.4;
type Sys = 'metric' | 'imperial';
const u = (s: Sys, mm: number, inches: number) => (s === 'metric' ? mm : inches * IN);
const tile = (s: Sys, pattern: PatternType = 'grid'): TileConfig => ({ width: u(s, 600, 24), height: u(s, 300, 12), grout: u(s, 3, 1 / 8), pattern });
const mosaic = (s: Sys): TileConfig => ({ width: u(s, 50, 2), height: u(s, 50, 2), grout: u(s, 3, 1 / 8), pattern: 'grid' });
const feat = (id: string, kind: WallFeature['kind'], x: number, y: number, width: number, height: number, more: Partial<WallFeature> = {}): WallFeature => ({ id, kind, x, y, width, height, ...more });
const bench = (s: Sys, more: Partial<WallBench> = {}): WallBench => ({ on: true, side: 'left', offset: 0, height: u(s, 450, 18), depth: u(s, 380, 15), ...more });

/** Three walls, 36 + 60 + 36 in × 96; `benches` by wall. */
function run(s: Sys, benches: (WallBench | undefined)[], edit: Partial<WallRun> = {}, features: WallFeature[][] = []): WallRun {
  return {
    id: 'r',
    name: 'Shower',
    panels: [u(s, 900, 36), u(s, 1500, 60), u(s, 900, 36)].map((width, i) => ({ id: `p${i}`, width, height: u(s, 2400, 96), features: features[i] ?? [], corner: 'inside', ...(benches[i] ? { bench: benches[i] } : {}) })),
    tileConfig: tile(s),
    alignment: 'center-tile',
    weights: { alpha: 0.7, beta: 0.3 },
    ...edit,
  };
}
const lay = (r: WallRun) => layoutRun(r, C);
const shoelace = (p: Polygon) => Math.abs(p.vertices.reduce((a, v, i) => a + v.x * p.vertices[(i + 1) % p.vertices.length].y - p.vertices[(i + 1) % p.vertices.length].x * v.y, 0)) / 2;
const extent = (p: Polygon) => ({ x0: Math.min(...p.vertices.map((v) => v.x)), x1: Math.max(...p.vertices.map((v) => v.x)), y0: Math.min(...p.vertices.map((v) => v.y)), y1: Math.max(...p.vertices.map((v) => v.y)) });
const faces = (b: BenchLayout) => Object.fromEntries(b.faces.map((f) => [f.id, [f.width, f.height]]));
const patterns: PatternType[] = ['checkerboard', 'offset-1/2', 'offset-1/3', 'basketweave', 'herringbone', 'diagonal-45', 'hexagon', 'chevron', 'windmill', 'versailles', 'random-plank'];
const band = (s: Sys, bottom: number) => ({ on: true, bottom, rows: 1, tile: { width: u(s, 300, 12), height: u(s, 75, 3), grout: 2, pattern: 'grid' as const } });
const niche = (s: Sys, y: number) => feat('n', 'niche', u(s, 600, 24), y, u(s, 300, 12), u(s, 600, 24), { interior: { tiled: true, depth: 89 } });

/** What each case hides of the walls, by hand (mm²). */
const D = (s: Sys) => u(s, 380, 15), H = (s: Sys) => u(s, 450, 18), W = (s: Sys) => u(s, 1500, 60);
const full = (s: Sys) => (W(s) + 2 * D(s)) * H(s);
const cases: [string, (s: Sys) => WallRun, (s: Sys) => number][] = [
  ['between two walls', (s) => run(s, [undefined, bench(s)]), full],
  ['part of a wall, clear of both ends', (s) => run(s, [undefined, bench(s, { offset: 200, width: 700 })]), (s) => 700 * H(s)],
  ['in the right corner', (s) => run(s, [undefined, bench(s, { side: 'right', width: 700 })]), (s) => (700 + D(s)) * H(s)],
  ['on the first wall, to the open end', (s) => run(s, [bench(s)]), (s) => (u(s, 900, 36) + D(s)) * H(s)],
  ['one at each end', (s) => run(s, [bench(s), undefined, bench(s)]), (s) => 2 * (u(s, 900, 36) + D(s)) * H(s)],
  ['a slab top, in its own tile', (s) => run(s, [undefined, bench(s, { slab: 20, tile: mosaic(s) })]), full],
  ['with a niche, a valve and a window above it', (s) => run(s, [undefined, bench(s)], {}, [[feat('w', 'window', 100, 1500, 300, 400)], [niche(s, u(s, 1200, 48))], [feat('v', 'valve', 500, 1000, 180, 180, { round: true })]]), full],
  ['with a niche that stands on it', (s) => run(s, [undefined, bench(s)], {}, [[], [niche(s, H(s))]]), full],
  ['with a niche behind it', (s) => run(s, [undefined, bench(s)], {}, [[], [{ ...niche(s, 100), height: 200 }]]), full],
  ['with a band above it', (s) => run(s, [undefined, bench(s)], { band: band(s, u(s, 1200, 48)) }), full],
  ['with a band that runs behind it', (s) => run(s, [undefined, bench(s, { width: 700 })], { band: band(s, u(s, 300, 12)) }), (s) => (700 + D(s)) * H(s)],
  ['with a band across its top edge, a niche in it', (s) => run(s, [undefined, bench(s)], { band: band(s, u(s, 430, 17)) }, [[], [niche(s, u(s, 480, 19))]]), full],
  ['least waste, a ledger', (s) => run(s, [undefined, bench(s)], { alignment: 'optimize', startHeight: u(s, 250, 10) }), full],
  ['restarts at the corners', (s) => { const r = run(s, [undefined, bench(s)]); return { ...r, panels: r.panels.map((p) => ({ ...p, continuity: 'restart' as const })) }; }, full],
  ...patterns.map((pattern): [string, (s: Sys) => WallRun, (s: Sys) => number] => [
    `a ${pattern} wall`,
    (s) => run(s, [undefined, bench(s)], { tileConfig: { width: u(s, 150, 6), height: pattern === 'offset-1/2' || pattern === 'offset-1/3' ? u(s, 75, 3) : u(s, 150, 6), ...(pattern === 'basketweave' || pattern === 'herringbone' || pattern === 'chevron' ? { height: u(s, 75, 3) } : {}), grout: 3, pattern } }),
    full,
  ]),
];

/** Openings that are cut out of the walls. */
const openings = (r: WallRun, l: RunLayout) => {
  const drilled = new Set(l.holes.map((h) => h.featureId));
  return runSurfaces(r).panels.flatMap((p) => p.features.filter((f) => !drilled.has(f.id))).reduce((a, f) => a + shoelace(f.polygon), 0);
};

describe.each(['metric', 'imperial'] as Sys[])('%s: nothing is counted twice', (s) => {
  it.each(cases)('%s', (_n, make, hidden) => {
    const r = make(s);
    const l = lay(r);
    const walls = r.panels.reduce((a, p) => a + p.width * p.height, 0);
    expect(l.total.roomArea + (l.band?.total.roomArea ?? 0) + openings(r, l) + hidden(s)).toBeCloseTo(walls, 1);
    for (const p of l.panels) {
      // No tile of the field or band is behind a bench.
      const covered = runSurfaces(r).panels.find((q) => q.panelId === p.panelId)!.covered ?? [];
      const strip = l.band?.panels.find((q) => q.panelId === p.panelId)?.result.tiles ?? [];
      for (const t of [...p.result.tiles, ...strip]) for (const c of covered) for (const piece of t.pieces.length ? t.pieces : [t.clipped]) {
        const hit = polygonClipping.intersection([piece.vertices.map((v) => [v.x, v.y] as [number, number])], [[[c.x, c.y], [c.x + c.width, c.y], [c.x + c.width, c.y + c.height], [c.x, c.y + c.height]]]);
        const area = hit.reduce((n, poly) => n + shoelace({ vertices: poly[0].slice(0, -1).map(([x, y]) => ({ x, y })) }), 0);
        expect(area).toBeLessThan(0.5);
      }
    }
    // Its faces: each is tiled over its own rectangle, and the total is theirs.
    for (const b of l.benches!) {
      expect(b.total.roomArea).toBeCloseTo(b.faces.reduce((a, f) => a + f.width * f.height, 0), 1);
      expect(b.total.fullTileCount + b.total.cutTileCount).toBe(b.faces.reduce((a, f) => a + f.result.tiles.length, 0));
      for (const f of b.faces) {
        expect(f.result.totalTileArea).toBeLessThanOrEqual(f.width * f.height + 0.1);
        expect(f.result.totalTileArea / (f.width * f.height)).toBeGreaterThan(0.85);
        for (const t of f.result.tiles) for (const v of t.clipped.vertices) {
          expect(v.x).toBeGreaterThan(-0.01);
          expect(v.x).toBeLessThan(f.width + 0.01);
          expect(v.y).toBeGreaterThan(-0.01);
          expect(v.y).toBeLessThan(f.height + 0.01);
        }
      }
    }
    // Every product, once: tiles and area.
    const products = runProducts(r, l);
    const count = (x: { fullTileCount: number; cutTileCount: number }) => x.fullTileCount + x.cutTileCount;
    const all = [l.total, ...(l.band ? [l.band.total] : []), ...(l.interiors ?? []).map((n) => n.total), ...l.benches!.map((b) => b.total)];
    expect(products.reduce((a, p) => a + count(p.result), 0)).toBe(all.reduce((a, x) => a + count(x), 0));
    expect(products.reduce((a, p) => a + p.result.roomArea, 0)).toBeCloseTo(all.reduce((a, x) => a + x.roomArea, 0), 1);
  });
});

describe('where it stands and what is tiled', () => {
  const s: Sys = 'imperial';
  const L = (n: number) => n * IN;
  it('between two walls: a top and a front, no ends', () => {
    expect(faces(lay(run(s, [undefined, bench(s)])).benches![0])).toEqual({ top: [L(60), L(15)], front: [L(60), L(18)] });
  });
  it('ends that show are tiled: clear of a corner, at an outside corner, at the end of the run unless a wall is there', () => {
    const ends = (r: WallRun) => lay(r).benches![0].faces.map((f) => f.id).filter((f) => f === 'left' || f === 'right');
    expect(ends(run(s, [undefined, bench(s, { offset: 100, width: 700 })]))).toEqual(['left', 'right']);
    expect(ends(run(s, [undefined, bench(s, { width: 700 })]))).toEqual(['right']);
    expect(ends(run(s, [undefined, bench(s, { side: 'right', width: 700 })]))).toEqual(['left']);
    expect(ends(run(s, [bench(s)]))).toEqual(['left']);
    expect(ends(run(s, [bench(s, { against: { left: true } })]))).toEqual([]);
    const out = run(s, [undefined, bench(s)]);
    out.panels[0].corner = 'outside';
    expect(ends(out)).toEqual(['left']);
    // … and hides nothing of the wall round the outside corner.
    expect(runSurfaces(out).panels.map((p) => p.covered?.length ?? 0)).toEqual([0, 1, 1]);
  });
  it('a slab: no top, and the rest starts under it', () => {
    const b = lay(run(s, [bench(s, { slab: 19 })])).benches![0];
    expect(faces(b)).toEqual({ front: [L(36), L(18) - 19], left: [L(15), L(18) - 19] });
  });
  it('the wall’s joints run on over the front and up onto the top; full tiles at the front edge', () => {
    const r = run(s, [undefined, bench(s)], { tileConfig: { width: L(4), height: L(4), grout: 3, pattern: 'grid' } });
    const l = lay(r);
    const xs = (tiles: { original: Polygon }[]) => [...new Set(tiles.map((t) => +extent(t.original).x0.toFixed(2)))].sort((a, b) => a - b);
    const [top, front] = l.benches![0].faces;
    expect(xs(front.result.tiles)).toEqual(xs(l.panels[1].result.tiles));
    expect(xs(top.result.tiles)).toEqual(xs(front.result.tiles));
    expect(Math.max(...top.result.tiles.map((t) => extent(t.original).y1))).toBeCloseTo(L(15), 6);
    // The front is the wall's own courses, where they would have been.
    const { frame, offset } = { frame: l.panels[1].setOut, offset: l.panels[1].offset };
    const down = extent(front.result.tiles[0].original).y0 + L(96 - 18) - frame.y - offset.y;
    expect(Math.abs(down / (L(4) + 3) - Math.round(down / (L(4) + 3)))).toBeLessThan(1e-6);
  });
  it('one tile on end is used when it reaches the wall in fewer', () => {
    // 15 in deep, 12 × 24 tile: two rows of 3 against five on end.
    const top = lay(run(s, [undefined, bench(s)])).benches![0].faces[0].result;
    expect(top.tiles).toHaveLength(5);
    expect(new Set(top.tiles.map((t) => extent(t.clipped).y1 - extent(t.clipped).y0))).toEqual(new Set([L(15)]));
  });
  it('a tile of its own: centred, and a full course at the front’s top edge', () => {
    const b = lay(run(s, [undefined, bench(s, { tile: mosaic(s) })])).benches![0];
    expect(b.ownTile).toBe(true);
    const e = b.faces[1].result.tiles.map((t) => extent(t.clipped));
    expect(Math.min(...e.map((x) => x.y0))).toBeCloseTo(0, 6);
    expect(e.filter((x) => x.y0 < 0.01).every((x) => x.y1 > L(2) - 0.01)).toBe(true);
    const left = Math.min(...e.map((x) => x.x1)), right = L(60) - Math.max(...e.map((x) => x.x0));
    expect(left).toBeCloseTo(right, 6);
    // The run's own tile set as the bench's is no other product.
    expect(lay(run(s, [undefined, bench(s, { tile: tile(s) })])).benches![0].ownTile).toBe(false);
  });
  it('offers a height that leaves the course above whole, and nothing once it is there', () => {
    const r = run(s, [undefined, bench(s)]);
    const to = lay(r).benches![0].lineUp!;
    expect(Math.abs(to - L(18))).toBeLessThan(L(12.2));
    const at = lay(run(s, [undefined, bench(s, { height: to })]));
    expect(at.benches![0].lineUp).toBeUndefined();
    const lowest = Math.max(...at.panels[1].result.tiles.map((t) => extent(t.clipped).y1));
    const course = at.panels[1].result.tiles.map((t) => extent(t.clipped)).filter((e) => Math.abs(e.y1 - lowest) < 0.01);
    for (const e of course) expect(e.y1 - e.y0).toBeCloseTo(L(12), 6);
    expect(lay(run(s, [undefined, bench(s)], { tileConfig: { ...tile(s), pattern: 'herringbone' } })).benches![0].lineUp).toBeUndefined();
  });
  it('follows the wall when it changes, unless it has a width', () => {
    const wide = (b: WallBench) => { const r = run(s, [undefined, b]); r.panels[1].width = L(72); return lay(r).benches![0].box; };
    expect(wide(bench(s)).width).toBe(L(72));
    expect(wide(bench(s, { side: 'right', width: 700 }))).toMatchObject({ x: L(72) - 700, width: 700 });
  });
  it('faces fold back onto the box', () => {
    const b = lay(run(s, [undefined, bench(s, { offset: 100, width: 700, slab: 20 })])).benches![0];
    const y = b.box.y + 20;
    expect(benchPoint(b, 'front', 0, 0)).toEqual({ x: 100, y, out: b.depth });
    expect(benchPoint(b, 'left', b.depth, 5)).toEqual({ x: 100, y: y + 5, out: b.depth });
    expect(benchPoint(b, 'right', 0, 5)).toEqual({ x: 800, y: y + 5, out: b.depth });
    expect(benchPoint(b, 'top', 3, b.depth)).toEqual({ x: 103, y: b.box.y, out: b.depth });
  });
});

describe('what does not fit is left out, and said', () => {
  const s: Sys = 'metric';
  const said = (r: WallRun) => { const l = lay(r); return [l.benches?.length ?? 0, l.issues.map((i) => i.message)] as const; };
  it.each([
    ['as high as the wall', [undefined, bench(s, { height: 2400 })], 'Bench on wall 2 left out: it is as high as the wall.'],
    ['past the end', [undefined, bench(s, { offset: 1000, width: 700 })], 'Bench on wall 2 left out: it runs past the end of the wall.'],
    ['deeper than the next wall', [undefined, bench(s, { depth: 950 })], 'Bench on wall 2 left out: it is deeper than wall 1 is wide.'],
    ['over another', [bench(s), bench(s)], 'Bench on wall 2 left out: another bench stands there.'],
    ['no size', [undefined, bench(s, { depth: 0 })], 'Bench on wall 2 left out: it has no size.'],
    ['a slab thicker than it is high', [undefined, bench(s, { slab: 500 })], 'Bench on wall 2 left out: the slab is thicker than the bench is high.'],
  ] as [string, (WallBench | undefined)[], string][])('%s', (_n, b, message) => {
    const [n, issues] = said(run(s, b));
    expect(n).toBe(b.filter(Boolean).length - 1);
    expect(issues).toEqual([message]);
  });
  it('a wall it would hide whole: a low wall beside it', () => {
    const r = run(s, [undefined, bench(s, { depth: 900 })]);
    r.panels[0].height = 400;
    expect(said(r)).toEqual([0, ['Bench on wall 2 left out: it would hide all of wall 1.']]);
    r.panels[1].bench!.depth = 400;
    expect(said(r)).toEqual([1, []]);
  });
  it('left out, the run is laid as without one', () => {
    const plain = lay(run(s, []));
    const l = lay(run(s, [undefined, bench(s, { height: 2400 })]));
    expect(l.total).toEqual(plain.total);
    expect(lay(run(s, [undefined, bench(s, { on: false })]))).toEqual(plain);
    expect('benches' in plain).toBe(false);
  });
  it('a fitting behind it or half behind it', () => {
    const with_ = (f: WallFeature) => said(run(s, [undefined, bench(s)], {}, [[], [f]]))[1];
    expect(with_(feat('v', 'valve', 400, 100, 180, 180))).toEqual(['Valve is behind the bench']);
    expect(with_(feat('n', 'niche', 400, 300, 300, 600))).toEqual(['Niche runs into the bench — move one of them clear']);
    // On the wall its end stands against, too.
    expect(said(run(s, [undefined, bench(s)], {}, [[feat('v', 'valve', 700, 100, 100, 100)]]))[1]).toEqual(['Valve is behind the bench']);
  });
});

describe('its cuts', () => {
  it('are lettered s1, s2 … over every bench, each piece once', () => {
    const s: Sys = 'imperial';
    const r = run(s, [bench(s, { tile: mosaic(s), width: 300, side: 'left' }), undefined, bench(s)]);
    const l = lay(r);
    const list = runCutList(l, r.tileConfig, 1).bench;
    expect(list.map((x) => [x.ownTile, x.panelIds])).toEqual([[false, ['p2']], [true, ['p0']]]);
    expect(list.flatMap((x) => x.groups.map((g) => g.label))).toEqual(list.flatMap((x) => x.groups).map((_, i) => `s${i + 1}`));
    const pieces = l.benches!.flatMap((b) => b.faces.flatMap((f) => f.result.tiles)).filter((t) => !t.isFull).reduce((n, t) => n + (t.pieces.length || 1), 0);
    expect(list.flatMap((x) => x.groups).reduce((n, g) => n + g.count, 0)).toBe(pieces);
    expect(runProducts(r, l).map((p) => [p.kind, p.benches?.length ?? 0])).toEqual([['wall', 1], ['bench', 1]]);
    expect(runCutList(lay(run(s, [])), r.tileConfig, 1).bench).toEqual([]);
  });
});
