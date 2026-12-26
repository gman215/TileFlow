import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPTIMIZATION_CONFIG as C,
  bandOutline,
  endHeights,
  heightAt,
  layoutRun,
  lowestOver,
  mirrorTop,
  panelOutline,
  planFeatures,
  runSurfaces,
  sharedEdge,
  spanAbove,
  topLength,
  topProblem,
  type PatternType,
  type Plan,
  type Polygon,
  type TileConfig,
  type WallFeature,
  type WallPanel,
  type WallRun,
  type WallTop,
} from '../index';

// 043 — walls whose top slopes. Sizes by hand, in feet and inches.
const IN = 25.4;
const FT = 12 * IN;
const SQFT = FT * FT;
const tile = (pattern: PatternType = 'grid', grout = IN / 8): TileConfig => ({ width: 12 * IN, height: 12 * IN, grout, pattern });
const wall = (id: string, width: number, height: number, top?: WallTop, more: Partial<WallPanel> = {}): WallPanel => ({ id, width, height, features: [], ...(top ? { top } : {}), ...more });
const run = (panels: WallPanel[], edit: Partial<WallRun> = {}): WallRun => ({ id: 'r', name: 'Attic', panels, tileConfig: tile(), alignment: 'center-tile', weights: { alpha: 0.7, beta: 0.3 }, ...edit });
const feat = (id: string, x: number, y: number, width: number, height: number, more: Partial<WallFeature> = {}): WallFeature => ({ id, kind: 'window', x, y, width, height, ...more });
const area = (p: Polygon) => Math.abs(p.vertices.reduce((a, v, i) => a + v.x * p.vertices[(i + 1) % p.vertices.length].y - p.vertices[(i + 1) % p.vertices.length].x * v.y, 0)) / 2;

/** 10 ft wide, 8 ft down to 4 ft at the right */
const lean = wall('a', 10 * FT, 8 * FT, { kind: 'slope', low: 'right', to: 4 * FT });
/** 12 ft wide, sides 5 ft and 7 ft, 9 ft at 4 ft from the left */
const gable = wall('g', 12 * FT, 9 * FT, { kind: 'peak', left: 5 * FT, right: 7 * FT, at: 4 * FT });
/** 10 ft wide, level for 3 ft at 8 ft, then down to nothing */
const eaves = wall('e', 10 * FT, 8 * FT, { kind: 'slope', low: 'right', to: 0, flat: 3 * FT });

describe('the top of a wall', () => {
  it('has the area, slant length and heights measured by hand', () => {
    expect(area(panelOutline(lean)) / SQFT).toBeCloseTo(60, 6); // 10 × (8 + 4) / 2
    expect(topLength(lean) / FT).toBeCloseTo(Math.sqrt(10 ** 2 + 4 ** 2), 9);
    expect(heightAt(lean, 5 * FT) / FT).toBeCloseTo(6, 9);
    expect(area(panelOutline(gable)) / SQFT).toBeCloseTo((4 * (5 + 9)) / 2 + (8 * (9 + 7)) / 2, 6); // 92
    expect(topLength(gable) / FT).toBeCloseTo(Math.hypot(4, 4) + Math.hypot(8, 2), 9);
    expect(area(panelOutline(eaves)) / SQFT).toBeCloseTo(3 * 8 + (7 * 8) / 2, 6); // 52
    expect(panelOutline(eaves).vertices).toHaveLength(4);
    expect(topLength(wall('l', 10 * FT, 8 * FT))).toBe(10 * FT);
  });

  it('answers for a stretch, a shared edge and a level line', () => {
    expect(lowestOver(lean, FT, 6 * FT) / FT).toBeCloseTo(5.6, 9);
    expect(lowestOver(gable, 2 * FT, 6 * FT) / FT).toBeCloseTo(7, 9);
    expect(sharedEdge(lean, gable)).toEqual({ both: 4 * FT, step: FT });
    const at = spanAbove(gable, 8 * FT)!;
    expect([at.x0 / FT, at.x1 / FT].map((v) => +v.toFixed(6))).toEqual([3, 8]);
    expect(spanAbove(lean, 8 * FT)).toBeNull();
    expect(spanAbove(eaves, 4 * FT)!.x1 / FT).toBeCloseTo(6.5, 9);
  });

  it('mirrors, and back', () => {
    for (const p of [lean, gable, eaves]) {
      const m = { ...p, top: mirrorTop(p.top!, p.width) };
      expect(endHeights(m)).toEqual({ left: endHeights(p).right, right: endHeights(p).left });
      expect(area(panelOutline(m))).toBeCloseTo(area(panelOutline(p)), 3);
      expect(mirrorTop(m.top, p.width)).toEqual(p.top);
    }
  });

  it('that cannot be is laid level at the tallest, and says so', () => {
    const bad: [WallTop, string][] = [
      [{ kind: 'slope', low: 'left', to: 9 * FT }, 'its low end is higher than its high end'],
      [{ kind: 'slope', low: 'left', to: FT, flat: 10 * FT }, 'the level part of its top is as long as the wall'],
      [{ kind: 'peak', left: FT, right: 9 * FT }, 'a side is higher than its peak'],
      [{ kind: 'peak', left: FT, right: FT, at: 11 * FT }, 'its peak is past the end of the wall'],
    ];
    for (const [top, why] of bad) {
      const p = wall('a', 10 * FT, 8 * FT, top);
      expect(topProblem(p)).toBe(why);
      const l = layoutRun(run([p]), C);
      expect(l.issues.map((i) => i.message)).toContain(`Wall 1: ${why}, so it is laid level at its tallest.`);
      expect(l.total).toEqual(layoutRun(run([wall('a', 10 * FT, 8 * FT)]), C).total);
    }
  });

  it('no higher anywhere than its ends is a level wall, to the last figure', () => {
    const level = run([wall('a', 10 * FT, 8 * FT)]);
    const same = run([wall('a', 10 * FT, 8 * FT, { kind: 'slope', low: 'left', to: 8 * FT })]);
    expect(runSurfaces(same)).toEqual(runSurfaces(level));
    expect(layoutRun(same, C)).toEqual(layoutRun(level, C));
  });
});

const patterns: PatternType[] = ['grid', 'checkerboard', 'offset-1/2', 'offset-1/3', 'basketweave', 'herringbone', 'diagonal-45', 'hexagon', 'chevron', 'windmill', 'versailles', 'random-plank'];

describe('tile on a sloped wall', () => {
  it.each(patterns)('%s covers the wall and no more', (pattern) => {
    for (const p of [lean, gable, eaves]) {
      const t: TileConfig = pattern === 'hexagon' ? tile(pattern, 0) : { width: 12 * IN, height: 6 * IN, grout: 0, pattern };
      const l = layoutRun(run([p], { tileConfig: t }), C);
      const want = area(panelOutline(p));
      expect(l.total.roomArea).toBeCloseTo(want, 2);
      expect(l.total.totalTileArea).toBeLessThanOrEqual(want + 1);
      // Away from the slope the layout leaves out scraps under 1 % of a tile; along it only what a joint fills.
      const biggest = Math.max(...l.panels[0].result.tiles.map((x) => x.originalArea));
      expect(l.total.totalTileArea).toBeGreaterThan(want - l.total.cutTileCount * 100 - 0.01 * biggest * l.total.cutTileCount * (pattern === 'grid' || pattern.startsWith('offset') ? 0 : 1) - 1);
    }
  });

  it('keeps its courses level with a level wall round the corner', () => {
    const l = layoutRun(run([wall('l', 6 * FT, 8 * FT, undefined, { corner: 'inside' }), lean]), C);
    expect(l.panels[1].offset).toEqual(l.panels[0].offset);
    expect(l.panels[1].setOut).toEqual(l.panels[0].setOut);
    // 48 + 60 sq ft
    expect(l.total.roomArea / SQFT).toBeCloseTo(108, 6);
  });

  it('needs fewer tiles than the wall it would be if level', () => {
    const n = (p: WallPanel) => { const t = layoutRun(run([p]), C).total; return t.fullTileCount + t.cutTileCount; };
    expect(n(lean)).toBeLessThan(n(wall('a', 10 * FT, 8 * FT)));
  });

  it('refuses a window that pokes through the slope, by its corners or its curve', () => {
    const at = (f: WallFeature) => runSurfaces(run([{ ...lean, features: [f] }]));
    // At x = 8 ft the top is 4.8 ft up.
    expect(at(feat('w', 6 * FT, 2 * FT, 2 * FT, 2.7 * FT)).issues).toEqual([]);
    const bad = at(feat('w', 6 * FT, 2 * FT, 2 * FT, 3 * FT));
    expect(bad.issues.map((i) => i.message)).toEqual(['Window pokes through the sloped top of the wall — move it down or make it smaller']);
    expect(bad.panels[0].features).toEqual([]);
    // A round one may go where its box's corner could not.
    const r = 2 * FT;
    const y = heightAt(lean, 6 * FT) - r / 2 - (r / 2) * Math.hypot(1, 0.4) + 1;
    expect(at(feat('o', 5 * FT, y - 5, r, r, { round: true })).issues).toEqual([]);
    expect(at(feat('o', 5 * FT, y + 10, r, r, { round: true })).issues).toHaveLength(1);
  });
});

describe('band, bench and window together under a slope', () => {
  const band = (bottom: number) => ({ on: true, bottom, rows: 1, tile: { width: 6 * IN, height: 3 * IN, grout: 0, pattern: 'grid' as const } });
  const bench = { on: true, side: 'left' as const, offset: 0, width: 4 * FT, height: 1.5 * FT, depth: FT };
  it('adds up to the wall, by hand', () => {
    const r = run([{ ...lean, bench, features: [feat('w', 2 * FT, 2 * FT, 2 * FT, 2 * FT)] }], { band: band(5 * FT), tileConfig: tile('grid', 0) });
    const l = layoutRun(r, C);
    expect(l.issues).toEqual([]);
    // The band is 3 in high from 5 ft up; the slope meets 5 ft at 7.5 ft and 5.25 ft at 6.875 ft along.
    const strip = (0.25 * (7.5 + 6.875)) / 2;
    expect(l.band!.total.roomArea / SQFT).toBeCloseTo(strip, 6);
    // 60 less a 4 × 1½ ft bench and a 2 × 2 ft window, less the band
    expect(l.total.roomArea / SQFT).toBeCloseTo(60 - 6 - 4 - strip, 6);
    expect((l.total.totalTileArea + l.band!.total.totalTileArea) / SQFT).toBeCloseTo(50, 1);
    expect(l.band!.notes).toContain('The sloped top of wall 1 cuts the band.');
    expect(area(bandOutline(runSurfaces(r).panels[0], l.band!.panels[0])) / SQFT).toBeCloseTo(strip, 6);
  });
  it('leaves out a bench the slope cuts, and trims the one it wraps to', () => {
    const over = layoutRun(run([{ ...lean, bench: { ...bench, side: 'right', height: 4.5 * FT } }]), C);
    expect(over.benches).toBeUndefined();
    expect(over.issues[0].message).toBe('Bench on wall 1 left out: it pokes through the sloped top of the wall.');
    // Next to a wall that comes down to 1 ft at the corner: over a foot it rises to 1.7 ft, all behind the bench.
    const low = wall('b', 10 * FT, 8 * FT, { kind: 'slope', low: 'left', to: FT });
    const s = runSurfaces(run([{ ...wall('a', 5 * FT, 8 * FT), corner: 'inside', bench: { ...bench, side: 'right', height: 1.5 * FT } }, low]));
    expect(s.issues).toEqual([]);
    const hidden = (0.5 / 0.7) * FT; // where the slope is 1.5 ft up
    const cut = (hidden * (1 + 1.5) * FT) / 2 + (FT - hidden) * 1.5 * FT;
    expect(area(s.panels[1].room.shape!.boundary)).toBeCloseTo(area(panelOutline(low)) - cut, 1);
  });
  it('two benches that would cut a gable in two leave its wall whole: high, not short', () => {
    const g = wall('g', 4 * FT, 5 * FT, { kind: 'peak', left: 0, right: 4.6 * FT, at: FT });
    const side = (h: number, depth: number) => ({ ...wall('s', 6 * FT, 8 * FT), corner: 'inside' as const, bench: { on: true, side: 'left' as const, offset: 0, height: h, depth } });
    const s = runSurfaces(run([{ ...side(4.9 * FT, 2 * FT), id: 'l' }, { ...g, corner: 'inside' }, { ...side(4 * FT, 2 * FT), id: 'q' }]));
    expect(area(s.panels[1].room.shape!.boundary)).toBeCloseTo(area(panelOutline(g)), 3);
    expect(s.issues.map((i) => i.message)).toEqual(['Wall 2: the benches cut it in two, so the tile behind them is counted too.']);
  });
});

it('a plan window over the slope is left off; one across it stays to be reported', () => {
  const plan = { nodes: [{ id: 'n1', position: { x: 0, y: 0 } }, { id: 'n2', position: { x: 10 * FT, y: 0 } }], walls: [{ id: 'w', a: 'n1', b: 'n2' }], openings: [
    { id: 'high', wallId: 'w', kind: 'window', center: 9 * FT, roughWidth: FT, roughHeight: 7 * FT, sillHeight: 6 * FT },
    { id: 'across', wallId: 'w', kind: 'window', center: 6 * FT, roughWidth: 2 * FT, roughHeight: 7 * FT, sillHeight: 3 * FT },
  ] } as unknown as Plan;
  const face = { start: { x: 0, y: 0 }, end: { x: 10 * FT, y: 0 }, along: { x: 1, y: 0 }, length: 10 * FT, split: false } as Parameters<typeof planFeatures>[1];
  expect(planFeatures(plan, face, 'w', 8 * FT).map((f) => f.id)).toHaveLength(2);
  const f = planFeatures(plan, face, 'w', 8 * FT, lean.top);
  expect(f).toHaveLength(1);
  expect(runSurfaces(run([{ ...lean, features: f }])).issues[0].message).toContain('pokes through');
});
