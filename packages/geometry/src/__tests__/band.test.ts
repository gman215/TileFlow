import { describe, expect, it } from 'vitest';
import {
  bandHeight,
  bandHeights,
  bandOpenings,
  bandStart,
  DEFAULT_OPTIMIZATION_CONFIG as C,
  evaluateRunOption,
  featureOutline,
  foldRun,
  layoutRun,
  runCutList,
  runJointMarks,
  runMeshData,
  runProducts,
  runQuality,
  runSetOut,
  runSurfaces,
  runVariants,
  type PatternType,
  type Polygon,
  type RunLayout,
  type TileConfig,
  type WallBand,
  type WallFeature,
  type WallRun,
} from '../index';

// 038 — one level accent band round a wall run.

const IN = 25.4;
type Sys = 'metric' | 'imperial';
const u = (s: Sys, mm: number, inches: number) => (s === 'metric' ? mm : inches * IN);
const field = (s: Sys, pattern: PatternType = 'grid'): TileConfig => ({ width: u(s, 300, 12), height: u(s, 600, 24), grout: u(s, 3, 1 / 8), pattern });
const listello = (s: Sys): TileConfig => ({ width: u(s, 300, 12), height: u(s, 75, 3), grout: u(s, 3, 1 / 8), pattern: 'grid' });
const feat = (id: string, kind: WallFeature['kind'], x: number, y: number, width: number, height: number, more: Partial<WallFeature> = {}): WallFeature => ({ id, kind, x, y, width, height, ...more });

function run(s: Sys, edit: Partial<WallRun> = {}, features: WallFeature[][] = [], heights: number[] = []): WallRun {
  const H = u(s, 2400, 96);
  const widths = [u(s, 900, 36), u(s, 1500, 60), u(s, 900, 36)];
  return {
    id: 'r',
    name: 'Shower',
    panels: widths.map((width, i) => ({ id: `p${i}`, width, height: heights[i] ?? H, features: features[i] ?? [], corner: 'inside', continuity: 'wrap' })),
    tileConfig: field(s),
    alignment: 'center-tile',
    weights: { alpha: 0.7, beta: 0.3 },
    band: { on: true, bottom: u(s, 1200, 48), rows: 1, tile: listello(s) },
    ...edit,
  };
}
const lay = (r: WallRun) => layoutRun(r, C);
const without = (r: WallRun): WallRun => {
  const { band: _b, ...rest } = r;
  return rest;
};
const shoelace = (p: Polygon) => Math.abs(p.vertices.reduce((a, v, i) => a + v.x * p.vertices[(i + 1) % p.vertices.length].y - p.vertices[(i + 1) % p.vertices.length].x * v.y, 0)) / 2;
const box = (p: Polygon) => ({ x0: Math.min(...p.vertices.map((v) => v.x)), x1: Math.max(...p.vertices.map((v) => v.x)), y0: Math.min(...p.vertices.map((v) => v.y)), y1: Math.max(...p.vertices.map((v) => v.y)) });
const tilesOf = (l: RunLayout, i: number) => l.panels[i].result.tiles;

/** Field + band + openings = the walls, and the tiles with their joints fill what they are said to. */
function areas(r: WallRun, l: RunLayout) {
  const surfaces = runSurfaces(r);
  const walls = r.panels.reduce((a, p) => a + p.width * p.height, 0);
  const drilled = new Set(l.holes.map((h) => h.featureId));
  const open = surfaces.panels.flatMap((p) => p.features.filter((f) => !drilled.has(f.id))).reduce((a, f) => a + shoelace(f.polygon), 0);
  return { walls, sum: l.total.roomArea + (l.band?.total.roomArea ?? 0) + open };
}

const cases: [string, (s: Sys) => WallRun][] = [
  ['clear of everything', (s) => run(s)],
  ['round restarts and corners', (s) => { const r = run(s); return { ...r, panels: r.panels.map((p) => ({ ...p, continuity: 'restart' as const })) }; }],
  ['across a window', (s) => run(s, {}, [[], [feat('w', 'window', u(s, 400, 16), u(s, 1000, 40), u(s, 600, 24), u(s, 700, 28))]])],
  ['through a door from the floor', (s) => run(s, {}, [[], [feat('d', 'cut-out', u(s, 300, 12), 0, u(s, 800, 32), u(s, 2030, 80))]])],
  ['a round valve in the band', (s) => run(s, {}, [[], [], [feat('v', 'valve', u(s, 400, 16), u(s, 1150, 46), u(s, 160, 6.5), u(s, 160, 6.5), { round: true })]])],
  ['a pipe through one band tile', (s) => run(s, {}, [[feat('v', 'valve', u(s, 430, 17), u(s, 1220, 48.8), u(s, 30, 1.25), u(s, 30, 1.25), { round: true })]])],
  ['across a niche, tiled inside', (s) => run(s, {}, [[], [feat('n', 'niche', u(s, 600, 24), u(s, 1000, 40), u(s, 300, 12), u(s, 600, 24), { interior: { tiled: true, depth: 89 } })]])],
  ['the edge of a niche in it', (s) => run(s, {}, [[], [feat('n', 'niche', u(s, 600, 24), u(s, 1230, 49), u(s, 300, 12), u(s, 600, 24), { interior: { tiled: true, depth: 89 } })]])],
  ['at the floor', (s) => run(s, { band: { on: true, bottom: 0, rows: 2, tile: listello(s) } })],
  ['a hair off the floor', (s) => run(s, { band: { on: true, bottom: 2, rows: 1, tile: listello(s) } })],
  ['at the very top', (s) => run(s, { band: { on: true, bottom: u(s, 2325, 93), rows: 1, tile: listello(s) } })],
  ['walls of three heights', (s) => run(s, {}, [], [u(s, 1000, 40), u(s, 2400, 96), u(s, 1600, 64)])],
  ['a mosaic band of four rows', (s) => run(s, { band: { on: true, bottom: u(s, 1111, 43), rows: 4, tile: { width: u(s, 50, 2), height: u(s, 50, 2), grout: 2, pattern: 'checkerboard' } } })],
  ['least waste', (s) => run(s, { alignment: 'optimize' })],
  ['a ledger', (s) => run(s, { startHeight: u(s, 250, 10) })],
  ...(['checkerboard', 'offset-1/2', 'offset-1/3', 'basketweave', 'herringbone', 'diagonal-45', 'hexagon', 'chevron', 'windmill', 'random-plank'] as PatternType[]).map(
    (pattern): [string, (s: Sys) => WallRun] => [`a ${pattern} field`, (s) => run(s, { tileConfig: pattern === 'hexagon' ? { ...field(s, pattern), height: u(s, 300, 12) } : { ...field(s, pattern), height: u(s, 150, 6) } })]
  ),
];

describe('no area twice, none left out (AC-2.5)', () => {
  for (const s of ['metric', 'imperial'] as Sys[]) {
    it.each(cases)(`${s}: %s`, (_, make) => {
      const r = make(s);
      const l = lay(r);
      const a = areas(r, l);
      expect(Math.abs(a.sum - a.walls)).toBeLessThan(1);
      expect(l.band).toBeDefined();
      const b = l.band!;
      const g = r.tileConfig.grout;
      for (const strip of b.panels) {
        const i = l.panels.findIndex((p) => p.panelId === strip.panelId);
        const p = r.panels[i];
        expect(strip.bottom).toBeCloseTo(p.height - r.band!.bottom, 6);
        // The band's tiles stay in it, the field's a joint clear of it; none lies on another.
        for (const t of strip.result.tiles) for (const poly of t.pieces ?? [t.clipped]) {
          expect(box(poly).y0).toBeGreaterThan(strip.top - 1e-3);
          expect(box(poly).y1).toBeLessThan(strip.bottom + 1e-3);
        }
        for (const t of tilesOf(l, i)) for (const poly of t.pieces?.length ? t.pieces : [t.clipped]) {
          const q = box(poly);
          expect(q.y1 <= strip.top - g + 1e-3 || q.y0 >= strip.bottom + g - 1e-3).toBe(true);
        }
      }
      // Laid area is never more than the surface it is on, and the totals are the walls'.
      for (const x of [l.total, b.total]) expect(x.totalTileArea).toBeLessThanOrEqual(x.roomArea + 1e-3);
      expect(l.total.fullTileCount + l.total.cutTileCount).toBe(l.panels.reduce((n, p) => n + p.result.fullTileCount + p.result.cutTileCount, 0));
      expect(b.total.fullTileCount + b.total.cutTileCount).toBe(b.panels.reduce((n, p) => n + p.result.tiles.length, 0));
      const ids = b.panels.flatMap((p) => p.result.tiles.map((t) => t.id));
      expect(new Set(ids).size).toBe(ids.length);
      for (const p of l.panels) expect(new Set(p.result.tiles.map((t) => t.id)).size).toBe(p.result.tiles.length);
    });
  }
});

describe('the band and the field round it', () => {
  it('counts by hand: three 900/1500/900 walls, one row of 300 × 75', () => {
    // 3300 long, a 300 tile centred on 1650: tiles start at 1500 + 303k, so 894–1194 and 2106–2406 turn the corners.
    const l = lay(run('metric'));
    const at = l.band!.panels.map((p) => p.result.tiles.map((t) => box(t.clipped)));
    expect(at.map((p) => p.length)).toEqual([4, 5, 4]);
    expect(l.band!.total.roomArea).toBeCloseTo(3300 * 75, 3);
    // Round the first corner one tile carries on: what is left of it on wall 1 and on wall 2 make 300.
    const end = Math.max(...at[0].map((b) => b.x1));
    const [a, b] = [at[0].find((q) => q.x1 === end)!, at[1].find((q) => q.x0 < 1e-6)!];
    expect(a.x1 - a.x0 + (b.x1 - b.x0)).toBeCloseTo(300, 3);
    // The field's own joints: the band's 300 tile is the field's width.
    expect(at[1].map((q) => q.x0).sort((x, y) => x - y)[1]).toBeCloseTo(tilesOf(l, 1).map((t) => box(t.clipped).x0).filter((x) => x > 1).sort((x, y) => x - y)[0], 3);
  });

  it.each(['metric', 'imperial'] as Sys[])('%s: lined up, the course below is all full tiles and the one above is too', (s) => {
    const r = run(s);
    const off = lay(r).band!;
    expect(off.below!.height).toBeLessThan(off.below!.whole);
    const l = lay({ ...r, band: { ...r.band!, bottom: off.lineUp! } });
    expect(l.band!.below).toEqual({ height: field(s).height, whole: field(s).height });
    expect(l.band!.lineUp).toBeUndefined();
    const g = r.tileConfig.grout;
    const strip = l.band!.panels[1];
    const near = tilesOf(l, 1).map((t) => box(t.clipped));
    for (const q of near.filter((b) => Math.abs(b.y0 - strip.bottom - g) < 0.01)) expect(q.y1 - q.y0).toBeCloseTo(field(s).height, 3);
    const above = near.filter((b) => Math.abs(b.y1 - strip.top + g) < 0.01);
    expect(above.length).toBeGreaterThan(0);
    for (const q of above) expect(q.y1 - q.y0).toBeCloseTo(field(s).height, 3);
    // Every height on offer does the same, and the field does not move for it.
    for (const bottom of bandHeights(r, l)) {
      const at = lay({ ...r, band: { ...r.band!, bottom } });
      expect(at.band!.below!.height).toBeCloseTo(field(s).height, 6);
      expect(at.panels[0].offset).toEqual(l.panels[0].offset);
    }
  });

  it.each(['center-tile', 'center-grout', 'optimize'] as const)('%s: turning the band on leaves the field where it was', (alignment) => {
    const r = run('metric', { alignment });
    const [a, b] = [lay(r), lay(without(r))];
    expect(a.panels.map((p) => [p.setOut, p.offset])).toEqual(b.panels.map((p) => [p.setOut, p.offset]));
    expect(lay({ ...r, band: { ...r.band!, on: false } })).toEqual(b);
  });

  it('carries the colours of a checkerboard and the stagger of a ½ bond on over the band', () => {
    for (const pattern of ['checkerboard', 'offset-1/2'] as const) {
      const r = run('metric', { tileConfig: { width: 200, height: 200, grout: 2, pattern } });
      const first = lay(r);
      const l = lay({ ...r, band: { ...r.band!, bottom: first.band!.lineUp ?? r.band!.bottom } });
      const s = l.band!.panels[1];
      const under = tilesOf(l, 1).filter((t) => Math.abs(box(t.clipped).y0 - s.bottom - 2) < 0.01);
      const over = tilesOf(l, 1).filter((t) => Math.abs(box(t.clipped).y1 - s.top + 2) < 0.01);
      expect(under.length).toBeGreaterThan(3);
      for (const t of under) {
        const x = box(t.original).x0;
        if (pattern === 'checkerboard') {
          const mate = over.find((o) => Math.abs(box(o.original).x0 - x) < 0.01)!;
          expect(mate.variant).toBe(1 - t.variant!);
        } else expect(over.some((o) => Math.abs(Math.abs(box(o.original).x0 - x) - 101) < 0.01)).toBe(true);
      }
      const v = l.total.variantCounts;
      if (pattern === 'checkerboard') expect(v![0].full + v![0].cut + v![1].full + v![1].cut).toBe(l.total.fullTileCount + l.total.cutTileCount);
    }
  });

  it('says what it left out or ran into, and never lays half a band', () => {
    const low = lay(run('metric', {}, [], [1000, 2400, 1250]));
    expect(low.band!.panels.map((p) => p.panelId)).toEqual(['p1']);
    expect(low.issues.map((i) => [i.panelId, i.featureId])).toEqual([['p0', undefined], ['p2', undefined]]);
    expect(low.panels[0].result).toEqual(lay(without(run('metric', {}, [], [1000, 2400, 1250]))).panels[0].result);
    const none = run('metric', { band: { on: true, bottom: 2390, rows: 1, tile: listello('metric') } });
    const l = lay(none);
    expect(l.band).toBeUndefined();
    expect(l.issues).toHaveLength(1);
    expect(l.total).toEqual(lay(without(none)).total);
    for (const bottom of [NaN, -5]) expect(lay({ ...none, band: { ...none.band!, bottom } }).band).toBeUndefined();
    const niche = (y: number) => lay(run('metric', {}, [[], [feat('n', 'niche', 600, y, 300, 600, { interior: { tiled: true, depth: 89 } })]])).band!.notes;
    expect(niche(1000)).toEqual(['The band stops at the niche on wall 2. Inside it, the joints follow the courses above the band.']);
    expect(niche(1240)[0]).toMatch(/runs through the band/);
    expect(niche(1400)).toEqual([]);
    expect(lay(run('metric', { startHeight: 1300 })).band!.notes[0]).toMatch(/ledger/);
  });

  it('a niche above the band is laid on the courses above it', () => {
    const r = run('metric', { tileConfig: { width: 100, height: 100, grout: 2, pattern: 'grid' } }, [[], [feat('n', 'niche', 600, 1500, 300, 400, { interior: { tiled: true, depth: 89 } })]]);
    const l = lay(r);
    const bottoms = new Set(tilesOf(l, 1).filter((t) => box(t.clipped).y1 < l.band!.panels[1].top).map((t) => Math.round((box(t.original).y1 % 102) * 100)));
    const back = l.interiors![0].faces.find((f) => f.kind === 'back')!;
    for (const t of back.result.tiles) expect([...bottoms].some((b) => Math.abs(b - Math.round(((box(t.original).y1 + back.at.y) % 102) * 100)) <= 1)).toBe(true);
  });

  it('drills only what is wholly inside one tile that is really there', () => {
    // In the band: a hole in a band tile, not in the field tile whose outline runs on behind it.
    const l = lay(run('metric', {}, [[feat('v', 'valve', 430, 1222, 30, 30, { round: true })]]));
    expect(l.holes).toHaveLength(1);
    const h = l.holes[0];
    expect(h.band).toBe(true);
    const t = l.band!.panels[0].result.tiles.find((q) => q.id === h.tileId)!;
    expect(h.fromLeft).toBeCloseTo(445 - box(t.original).x0, 6);
    expect(h.fromBottom).toBeCloseTo(37, 6);
    expect(l.band!.total.roomArea).toBeCloseTo(3300 * 75, 3);
    // Over the band's edge: cut round, in both.
    const edge = lay(run('metric', {}, [[feat('v', 'valve', 430, 1190, 30, 30, { round: true })]]));
    expect(edge.holes).toEqual([]);
    const area = shoelace(featureOutline(feat('v', 'valve', 430, 1190, 30, 30, { round: true })));
    expect(edge.total.roomArea + edge.band!.total.roomArea).toBeCloseTo(3300 * 2400 - area, 2);
  });
});

describe('a new band starts on a joint, clear of the niche (AC-1.2)', () => {
  it.each(['metric', 'imperial'] as Sys[])('%s', (s) => {
    const make = (features: WallFeature[][]) => { const r = run(s, { tileConfig: { ...field(s), height: u(s, 150, 6) } }, features); return { ...without(r), band: undefined } as WallRun; };
    const spec: Pick<WallBand, 'rows' | 'tile'> = { rows: 1, tile: listello(s) };
    const plain = make([]);
    const want = u(s, 1200, 48);
    const at = bandStart(plain, lay(plain), spec, want);
    expect(Math.abs(at - want)).toBeLessThan(u(s, 80, 3.2));
    const l = lay({ ...plain, band: { on: true, bottom: at, ...spec } });
    expect(l.band!.below!.height).toBeCloseTo(l.band!.below!.whole, 6);
    const niche = feat('n', 'niche', u(s, 600, 24), u(s, 1100, 44), u(s, 300, 12), u(s, 300, 12));
    const beside = make([[], [niche]]);
    const b = bandStart(beside, lay(beside), spec, want);
    expect(b + bandHeight(spec) <= niche.y || b >= niche.y + niche.height).toBe(true);
    // A valve is stepped clear of when a course near by is clear of it: with small tile, not with large.
    const valve = feat('v', 'valve', u(s, 360, 14.5), u(s, 1130, 44.5), u(s, 180, 7), u(s, 180, 7), { round: true });
    const small = { ...make([[], [], [valve]]), tileConfig: { ...plain.tileConfig, width: u(s, 150, 6), height: u(s, 75, 3) } };
    const c = bandStart(small, lay(small), spec, want);
    expect(c + bandHeight(spec) <= valve.y || c >= valve.y + valve.width).toBe(true);
    expect(Math.abs(c - want)).toBeLessThan(u(s, 250, 10));
    const tall = (features: WallFeature[][]) => ({ ...make(features), tileConfig: { ...plain.tileConfig, height: u(s, 600, 24) } });
    const large = tall([[], [], [valve]]);
    expect(bandStart(large, lay(large), spec, want)).toBeCloseTo(bandStart(tall([]), lay(tall([])), spec, want), 6);
    // No level joint: the height asked for.
    const hex = { ...plain, tileConfig: { ...plain.tileConfig, pattern: 'herringbone' as const } };
    expect(bandStart(hex, lay(hex), spec, want)).toBe(want);
  });
});

describe('what reads the layout', () => {
  const r = run('metric', {}, [[feat('v', 'valve', 430, 1222, 30, 30, { round: true })], [feat('n', 'niche', 600, 1500, 300, 300, { interior: { tiled: true, depth: 89, tile: { width: 50, height: 50, grout: 2, pattern: 'grid' } } })]]);
  const l = lay(r);

  it('is a product of its own, last', () => {
    const list = runProducts(r, l);
    expect(list.map((p) => p.kind)).toEqual(['wall', 'niche', 'band']);
    expect(list[2].result).toBe(l.band!.total);
    expect(runProducts(without(r), lay(without(r))).map((p) => p.kind)).toEqual(['wall', 'niche']);
  });

  it('letters its cuts b1, b2 …, every piece once', () => {
    const c = runCutList(l, r.tileConfig, 1);
    expect(c.band.map((g) => g.label)).toEqual(c.band.map((_, i) => `b${i + 1}`));
    expect(c.band.reduce((n, g) => n + g.count, 0)).toBe(l.band!.total.cutTileCount);
    expect(c.groups.reduce((n, g) => n + g.count, 0)).toBe(l.panels.reduce((n, p) => n + p.result.tiles.reduce((k, t) => k + (t.isFull ? 0 : t.pieces?.length || 1), 0), 0));
    expect(runCutList(lay(without(r)), r.tileConfig, 1).band).toEqual([]);
  });

  it('marks the band and the courses that start on it, and no joint that is not there', () => {
    const marks = runJointMarks(r, l, runSetOut(r, l))[1];
    const top = 1200 + 75 + 3;
    expect(marks.heights.marks.filter((m) => m.band)).toEqual([{ height: 1200, band: 'bottom' }, { height: top, band: 'above' }]);
    for (const m of marks.heights.marks.filter((q) => q.height > top)) expect(((m.height - top) % 603 + 603) % 603).toBeCloseTo(0, 3);
    const real = tilesOf(l, 1).map((t) => 2400 - box(t.clipped).y1);
    for (const m of marks.heights.marks.filter((q) => !q.band)) expect(real.some((y) => Math.abs(y - m.height) < 0.01)).toBe(true);
    expect(marks.across.marks.length).toBeGreaterThan(1);
    // Staggered: still one course to measure along.
    const half = run('metric', { tileConfig: { width: 300, height: 100, grout: 3, pattern: 'offset-1/2' } });
    const hl = lay(half);
    expect(runJointMarks(half, hl, runSetOut(half, hl)).every((p) => p.across.status === 'course')).toBe(true);
  });

  it('the check names a cut at the band, and every loss is somewhere', () => {
    const q = runQuality(r, l);
    const { sides, rows, features, other, band } = q.waste.parts;
    expect(band).toBeGreaterThan(0);
    expect(sides + rows + features + other + band!).toBeCloseTo(q.waste.lost, 0);
    const thin = lay({ ...r, band: { ...r.band!, bottom: l.band!.lineUp! + 23 } });
    expect(runQuality(r, thin).thin.at).toContainEqual({ kind: 'band', panel: 1 });
    expect(runQuality(without(r), lay(without(r))).waste.parts).not.toHaveProperty('band');
    expect(runVariants(r).map((v) => v.kind)).not.toContain('ledger-top');
    const preview = evaluateRunOption('x', r, C).preview!;
    expect(preview.full.length + preview.cut.length + preview.thin.length).toBe([...l.panels, ...l.band!.panels].reduce((n, p) => n + p.result.tiles.reduce((k, t) => k + (t.isFull ? 1 : t.pieces?.length || 1), 0), 0));
  });

  it('3D: every tile once, the band a set of its own on every wall, nothing behind it twice', () => {
    const surfaces = runSurfaces(r);
    const m = runMeshData(r, l, surfaces, foldRun(r, surfaces));
    const keys = m.tiles.map((t) => `${t.panelId}:${t.band ?? ''}:${t.interior?.faceId ?? ''}:${t.interior?.featureId ?? ''}:${t.tileId}:${t.piece}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(m.tiles.filter((t) => t.band)).toHaveLength(l.band!.panels.reduce((n, p) => n + p.result.tiles.length, 0));
    expect(m.niches.map((n) => n.featureId)).toEqual(['band', 'band', 'band', 'n']);
    const area = (s: { positions: Float32Array; indices: Uint32Array }) => {
      let a = 0;
      for (let i = 0; i < s.indices.length; i += 3) {
        const [p, q, t] = [0, 1, 2].map((k) => Array.from(s.positions.slice(s.indices[i + k] * 3, s.indices[i + k] * 3 + 3)));
        const [e, f] = [q.map((v, k) => v - p[k]), t.map((v, k) => v - p[k])];
        a += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2;
      }
      return a;
    };
    expect(area(m.backing) + m.niches.slice(0, 3).reduce((a, n) => a + area(n.backing), 0)).toBeCloseTo(3300 * 2400 - 300 * 300, -2);
  });
});

describe('what a drawing keeps clear of the band', () => {
  it('is the part of a window or niche at its height: not one above it, nor a round valve', () => {
    const r = run('metric', { band: { on: true, bottom: 1000, rows: 1, tile: listello('metric') } }, [[
      feat('w', 'window', 100, 900, 200, 600),
      feat('high', 'niche', 400, 1500, 200, 300),
      feat('v', 'valve', 700, 990, 100, 100, { round: true }),
    ]]);
    const s = runSurfaces(r).panels[0];
    const b = layoutRun(r, C).band!.panels[0];
    expect(bandOpenings(s, b)).toEqual([{ x: 100, y: b.top, width: 200, height: b.bottom - b.top }]);
  });
});
