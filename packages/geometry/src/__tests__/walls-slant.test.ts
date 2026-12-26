import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPTIMIZATION_CONFIG as C,
  evenRowsLedger,
  layoutRun,
  mirrorTop,
  nicheSnap,
  runCutList,
  runOffcutReuse,
  runQuality,
  runVariants,
  topRowLedger,
  type TileConfig,
  type WallPanel,
  type WallRun,
  type WallTop,
} from '../index';

// 043 — the cuts along a sloped top, marked by hand.
const IN = 25.4;
const FT = 12 * IN;
const foot: TileConfig = { width: FT, height: FT, grout: 0, pattern: 'grid' };
const wall = (width: number, height: number, top?: WallTop, more: Partial<WallPanel> = {}): WallPanel => ({ id: 'a', width: width * FT, height: height * FT, features: [], ...(top ? { top } : {}), ...more });
const run = (panels: WallPanel[], edit: Partial<WallRun> = {}): WallRun => ({ id: 'r', name: 'Attic', panels, tileConfig: foot, alignment: 'center-grout', weights: { alpha: 0.7, beta: 0.3 }, ...edit });
const down: WallTop = { kind: 'slope', low: 'right', to: 4 * FT };
/** 10 ft wide, 8 ft down to 4 ft: 4.8 in down in every foot, joints on the foot */
const lean = run([wall(10, 8, down)]);
const inches = (mm: number) => +(mm / IN).toFixed(3);
const rows = (r: WallRun, step = 0.1) => runCutList(layoutRun(r, C), r.tileConfig, step).groups.map((g) => [g.kind, inches(g.width), inches(g.height), g.slant?.off.map((c) => [c.corner, inches(c.across), inches(c.down)]), g.count]);

describe('angled cuts', () => {
  it('are the six a tiler would mark on a 10 ft wall from 8 ft to 4 ft', () => {
    const got = rows(lean, IN / 100).sort((a, b) => (b[2] as number) - (a[2] as number) || (b[1] as number) - (a[1] as number) || JSON.stringify(b[3]).localeCompare(JSON.stringify(a[3])));
    expect(got).toEqual([
      ['angled', 12, 12, [['right', 6, 2.4]], 2], // only a corner off: too small for the rectangle test, still a cut
      ['angled', 12, 12, [['right', 12, 4.8]], 2],
      ['angled', 12, 9.6, [['right', 12, 4.8]], 2],
      ['angled', 12, 7.2, [['right', 12, 4.8]], 2],
      ['angled', 12, 4.8, [['right', 12, 4.8]], 2],
      ['angled', 6, 2.4, [['right', 6, 2.4]], 2],
    ]);
    const l = layoutRun(lean, C);
    expect(l.total.cutTileCount).toBe(12);
    expect(l.total.fullTileCount).toBe(60 - 6); // by columns: 7+7+6+6+6, then 2 less each
    for (const g of runCutList(l, foot, 1).groups) expect(g.slant!.angle).toBeCloseTo(21.801, 3);
  });

  it('left and right hands never share a letter', () => {
    const both = run([wall(10, 8, down), { ...wall(10, 8, mirrorTop(down, 10 * FT)), id: 'b' }], { anchor: { kind: 'point', at: { x: 10 * FT, y: 4 * FT } } });
    const g = runCutList(layoutRun(both, C), foot, 1).groups;
    expect(g).toHaveLength(12);
    for (const x of g) expect(new Set(x.pieces.map((p) => p.panelId)).size).toBe(1);
  });

  it('a tile under the peak loses both corners', () => {
    const r = run([wall(5, 6, { kind: 'peak', left: 5 * FT, right: 5 * FT })], { alignment: 'center-tile', startHeight: 0 });
    const top = rows(r, IN / 100).find((g) => (g[3] as unknown[])?.length === 2)!;
    // Centred: 1 ft in 2½, so half a tile either side of the peak drops 2.4 in.
    expect(top).toEqual(['angled', 12, 12, [['left', 6, 2.4], ['right', 6, 2.4]], 1]);
  });

  it('straight cuts by the bottom and sides of the wall stay what they were', () => {
    const r = run([wall(10, 8, down)], { alignment: 'center-tile' });
    const kinds = new Set(rows(r).filter((g) => !g[3]).map((g) => g[0]));
    expect([...kinds].sort()).toEqual(['corner', 'straight']);
  });

  it('a turned tile and a notched one say the angle, and unlike pieces keep apart', () => {
    const d = run([wall(10, 8, down)], { tileConfig: { ...foot, pattern: 'diagonal-45' } });
    const g = runCutList(layoutRun(d, C), d.tileConfig, 1).groups.filter((x) => x.slant);
    expect(g.length).toBeGreaterThan(3);
    for (const x of g) {
      expect(x.slant!.off).toEqual([]);
      const areas = x.pieces.map((p) => p.area);
      expect(Math.max(...areas) - Math.min(...areas)).toBeLessThan(0.02 * FT * FT);
    }
  });

  it('are never offcuts, nor cut from one', () => {
    const l = layoutRun(run([wall(10, 8, down)], { alignment: 'center-tile' }), C);
    const list = runCutList(l, foot, 1);
    const angled = new Set(list.pieces.filter((p) => p.slant).map((p) => `${p.tileId}:${p.piece}`));
    const reuse = runOffcutReuse(l, foot);
    expect(angled.size).toBeGreaterThan(5);
    for (const m of reuse.matches) for (const r of [m.from, m.to]) expect(angled.has(`${r.tileId}:${r.piece}`)).toBe(false);
  });

  it('the band’s ends are marked the same way', () => {
    const r = run([wall(10, 8, down)], { band: { on: true, bottom: 5 * FT, rows: 1, tile: { width: 6 * IN, height: 6 * IN, grout: 0, pattern: 'grid' } } });
    const ends = runCutList(layoutRun(r, C), foot, IN / 100).band.filter((g) => g.slant);
    expect(ends.reduce((n, g) => n + g.count, 0)).toBeGreaterThan(1);
    for (const g of ends) expect(g.slant!.off[0]?.corner).toBe('right');
  });
});

describe('the check on a sloped wall', () => {
  it('does not call the points along the slope thin', () => {
    const q = runQuality(lean, layoutRun(lean, C));
    expect(q.thin.count).toBe(0);
    expect(q.smallestCut).toBeNull();
    expect(q.slope).toEqual({ count: 12 });
    expect(q.rows).toEqual({ top: null, bottom: null, tileHeight: FT, noTop: true });
    expect(q.waste.causes[0]).toEqual({ kind: 'slope', share: 1 });
    // 66 tiles laid over 60 sq ft
    expect(q.waste.lost / (FT * FT)).toBeCloseTo(6, 6);
  });

  it('still finds a thin side and a thin bottom under it', () => {
    // 2 in left over at each end of the rows, 2 in at the floor.
    const r = run([wall(10 + 4 / 12, 8 + 2 / 12, { kind: 'slope', low: 'right', to: 4 * FT })], { startHeight: 2 * IN });
    const q = runQuality(r, layoutRun(r, C));
    expect(q.thin.at.map((a) => a.kind).sort()).toEqual(['bottom', 'end', 'end']);
    expect(q.thin.smallestMm / IN).toBeCloseTo(2, 6);
    expect(q.rows!.bottom!.mm / IN).toBeCloseTo(2, 6);
    expect(q.waste.parts.slope).toBeGreaterThan(0);
    const { sides, rows, features, other, slope } = q.waste.parts;
    expect(sides + rows + features + other + slope!).toBeCloseTo(q.waste.lost, 3);
  });

  it('“a full row at the top” goes by the highest level top, or is not offered', () => {
    const t = { ...foot, height: 10 * IN };
    const at = (panels: WallPanel[]) => run(panels, { tileConfig: t });
    expect(topRowLedger(at([wall(10, 8, down)]))).toBeNull();
    expect(evenRowsLedger(at([wall(10, 8, down)]))).toBeNull();
    expect(runVariants(at([wall(10, 8, down)])).map((v) => v.id)).not.toContain('ledger-top');
    // Level for 3 ft at 8 ft: as a level 8 ft wall.
    expect(topRowLedger(at([wall(10, 8, { ...down, flat: 3 * FT })]))).toBeCloseTo(topRowLedger(at([wall(10, 8)]))!, 9);
    // Beside a level 7 ft wall: that one's top.
    expect(topRowLedger(at([wall(10, 8, down), { ...wall(5, 7), id: 'b' }]))).toBeCloseTo(topRowLedger(at([wall(5, 7)]))!, 9);
  });

  it('“best fit” sees past the slope to the cuts it can choose', () => {
    const r = run([wall(10.5, 8, { kind: 'slope', low: 'right', to: 4 * FT })], { alignment: 'optimize' });
    const q = runQuality(r, layoutRun(r, C));
    expect(q.thin.count).toBe(0);
  });

  it('does not move a niche through the slope', () => {
    const n = { id: 'n', kind: 'niche' as const, x: 5.9 * FT, y: 3.9 * FT, width: FT, height: 1.15 * FT };
    const flat = run([wall(10, 8, undefined, { features: [n] })]);
    const sl = run([wall(10, 8, down, { features: [{ ...n, y: 4.1 * FT, x: 5.9 * FT, height: 1.1 * FT }] })]);
    expect(nicheSnap(flat, layoutRun(flat, C), 'n')).not.toBeNull();
    const s = nicheSnap(sl, layoutRun(sl, C), 'n');
    expect(s === null || s.to.y + s.to.height <= 8 * FT - 0.4 * (s.to.x + s.to.width) + 0.5).toBe(true);
  });
});
