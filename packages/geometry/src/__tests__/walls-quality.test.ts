import { describe, it, expect } from 'vitest';
import { layoutRun } from '../walls/layout';
import { runQuality } from '../walls/quality';
import { DEFAULT_OPTIMIZATION_CONFIG, MM_PER_INCH, tileFaceArea } from '../types';
import type { TileConfig, WallFeature, WallPanel, WallRun } from '../types';

// 025 T1 — a wall run's check: cuts, rows, corners and why the waste.

const IN = MM_PER_INCH;
const cfg = DEFAULT_OPTIMIZATION_CONFIG;
const panel = (id: string, w: number, h: number, features: WallFeature[] = [], extra: Partial<WallPanel> = {}): WallPanel => ({
  id,
  width: w * IN,
  height: h * IN,
  features,
  corner: 'inside',
  ...extra,
});
const mkRun = (panels: WallPanel[], tile: TileConfig, extra: Partial<WallRun> = {}): WallRun => ({
  id: 'r',
  name: 'Run',
  panels,
  tileConfig: tile,
  alignment: 'center-tile',
  weights: cfg.weights,
  ...extra,
});

/** The Shower example as the app opens it (imperial): 36 / 60 / 36 in walls, 96 in tall, 24 × 12 in ⅓ offset. */
function shower(extra: Partial<WallRun> = {}): WallRun {
  const niche: WallFeature = { id: 'n', kind: 'niche', x: 24 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN };
  const valve: WallFeature = { id: 'v', kind: 'valve', x: 14.5 * IN, y: 44.5 * IN, width: 7 * IN, height: 7 * IN, round: true };
  return mkRun(
    [panel('a', 36, 96), panel('b', 60, 96, [niche]), { ...panel('c', 36, 96, [valve]), corner: undefined }],
    { width: 24 * IN, height: 12 * IN, grout: IN / 16, pattern: 'offset-1/3' },
    extra
  );
}

describe('runQuality — the Shower example', () => {
  const run = shower();
  const layout = layoutRun(run, cfg);
  const q = runQuality(run, layout);

  it('reports the run total the stats card shows', () => {
    expect(q.wastePct).toBe(layout.total.wastePercentage);
    expect(q.wastePct).toBeCloseTo(44.6, 1);
    expect(q.fullCount).toBe(13);
    expect(q.cutCount).toBe(64);
  });

  it('reads the 5 ¾ in rows that centring a tile leaves at the top and bottom', () => {
    expect(q.rows).not.toBeNull();
    // 96 in holds 7 rows of 12 1/16 in with 11.56 in over, split top and bottom less a joint.
    expect(q.rows!.top!.mm / IN).toBeCloseTo(5.75, 2);
    expect(q.rows!.bottom!.mm / IN).toBeCloseTo(5.75, 2);
    expect(q.rows!.top!.thin).toBe(false);
  });

  it('says most of the waste is at the sides of the walls, then the rows', () => {
    const [first, second] = q.waste.causes;
    expect(first.kind).toBe('sides');
    expect(first.share).toBeGreaterThan(0.65);
    if (first.kind !== 'sides') throw new Error();
    const w1 = first.walls.find((w) => w.panel === 0)!;
    expect(w1.width).toBeCloseTo(36 * IN, 3);
    expect(w1.tilesAcross).toBeCloseTo(1.5, 1);
    expect(first.walls.some((w) => w.panel === 2)).toBe(true);
    expect(first.restart).toBe(false);
    expect(second.kind).toBe('rows');
    expect(second.share).toBeGreaterThan(0.2);
  });

  it('splits exactly the lost area the waste figure is built from', () => {
    const { lost, parts } = q.waste;
    expect(parts.sides + parts.rows + parts.features + parts.other).toBeCloseTo(lost, 0);
    const tiles = layout.total.fullTileCount + layout.total.cutTileCount;
    expect((lost / (tiles * tileFaceArea(run.tileConfig))) * 100).toBeCloseTo(layout.total.wastePercentage, 6);
  });

  it('names the thin cuts at the corners and the run ends, narrowest first', () => {
    expect(q.thin.count).toBeGreaterThan(0);
    expect(q.smallestCut!.mm).toBe(q.thin.smallestMm);
    const kinds = new Set(q.thin.at.map((s) => s.kind));
    expect(kinds.has('corner')).toBe(true);
    expect(kinds.has('end')).toBe(true);
    expect(q.corners).toHaveLength(2);
    expect(q.corners[0]).toMatchObject({ index: 0, type: 'inside', continuity: 'wrap' });
  });

  it('joint down the middle leaves nearly full rows, so the sides are the whole story', () => {
    const r = shower({ alignment: 'center-grout' });
    const qq = runQuality(r, layoutRun(r, cfg));
    expect(qq.wastePct).toBeCloseTo(37.4, 1);
    expect(qq.rows!.top!.mm / IN).toBeGreaterThan(11.5);
    expect(qq.waste.causes).toHaveLength(1);
    expect(qq.waste.causes[0].kind).toBe('sides');
  });
});

describe('runQuality — places and edge cases', () => {
  const tile12: TileConfig = { width: 12 * IN, height: 12 * IN, grout: 0, pattern: 'grid' };

  it('a wall of whole tiles has no cuts and no cause', () => {
    const run = mkRun([{ ...panel('a', 48, 24), corner: undefined }], tile12, { alignment: 'center-grout' });
    const q = runQuality(run, layoutRun(run, cfg));
    expect(q.cutCount).toBe(0);
    expect(q.smallestCut).toBeNull();
    expect(q.thin.count).toBe(0);
    expect(q.waste.causes).toEqual([]);
    expect(q.rows).toEqual({ top: null, bottom: null, tileHeight: 12 * IN });
  });

  it('a 1 in strip where two walls meet is at that corner', () => {
    // Joints from the left end: wall 1 (25 in) ends in a 1 in strip at the corner,
    // wall 2 (23 in) starts with the 11 in rest of that course.
    const run = mkRun([panel('a', 25, 12), { ...panel('b', 23, 12), corner: undefined }], tile12, {
      alignment: 'center-grout',
      anchor: { kind: 'point', at: { x: 0, y: 0 } },
    });
    const q = runQuality(run, layoutRun(run, cfg));
    expect(q.smallestCut!.mm / IN).toBeCloseTo(1, 3);
    expect(q.smallestCut!.at).toEqual({ kind: 'corner', panel: 0, corner: 0, type: 'inside' });
    expect(q.corners[0].left! / IN).toBeCloseTo(1, 3);
    expect(q.corners[0].right! / IN).toBeCloseTo(11, 3);
    expect(q.corners[0].thin).toBe(true);
    expect(q.thin.at).toEqual([{ kind: 'corner', panel: 0, corner: 0, type: 'inside' }]);
    expect(q.waste.causes[0].kind).toBe('sides');
    expect(q.waste.causes[0].share).toBeCloseTo(1, 9);
  });

  it('a strip at the open end of the run is at that end, and an outside corner says so', () => {
    const run = mkRun([panel('a', 24, 12, [], { corner: 'outside' }), { ...panel('b', 25, 12), corner: undefined }], tile12, {
      alignment: 'center-grout',
      anchor: { kind: 'point', at: { x: 0, y: 0 } },
    });
    const q = runQuality(run, layoutRun(run, cfg));
    expect(q.smallestCut!.at).toEqual({ kind: 'end', panel: 1, side: 'right' });
    expect(q.corners[0]).toMatchObject({ type: 'outside', left: null, right: null, thin: false });
  });

  it('tiles notched round a niche are cut "around the niche"', () => {
    const niche: WallFeature = { id: 'n1', kind: 'niche', x: 6 * IN, y: 6 * IN, width: 12 * IN, height: 12 * IN };
    const run = mkRun([{ ...panel('a', 36, 36, [niche]), corner: undefined }], tile12, {
      alignment: 'center-grout',
      anchor: { kind: 'point', at: { x: 0, y: 0 } },
    });
    const q = runQuality(run, layoutRun(run, cfg));
    expect(q.cutCount).toBe(4);
    expect(q.smallestCut!.at).toEqual({ kind: 'feature', panel: 0, featureId: 'n1', feature: 'niche' });
    expect(q.waste.causes).toHaveLength(1);
    expect(q.waste.causes[0]).toMatchObject({ kind: 'features', features: [{ id: 'n1', kind: 'niche', panel: 0 }] });
  });

  it('a short top row is read on every wall and called thin under a third of the tile', () => {
    // 26 in tall, rows from the floor: two full rows and a 2 in top row.
    const run = mkRun([panel('a', 24, 26), { ...panel('b', 24, 26), corner: undefined }], tile12, {
      alignment: 'center-grout',
      anchor: { kind: 'point', at: { x: 0, y: 0 } },
    });
    const q = runQuality(run, layoutRun(run, cfg));
    expect(q.rows!.bottom).toBeNull();
    expect(q.rows!.top!.mm / IN).toBeCloseTo(2, 3);
    expect(q.rows!.top!.thin).toBe(true);
    expect(q.thin.at[0].kind).toBe('top');
    const c = q.waste.causes[0];
    expect(c.kind === 'rows' && c.bottom === null && c.top! / IN).toBeCloseTo(2, 6);
  });

  it('a drilled valve is not a cut, and herringbone has no rows', () => {
    const valve: WallFeature = { id: 'v', kind: 'valve', x: 3 * IN, y: 3 * IN, width: 4 * IN, height: 4 * IN, round: true };
    const run = mkRun([{ ...panel('a', 24, 24, [valve]), corner: undefined }], tile12, {
      alignment: 'center-grout',
      anchor: { kind: 'point', at: { x: 0, y: 0 } },
    });
    const layout = layoutRun(run, cfg);
    expect(layout.holes).toHaveLength(1);
    expect(runQuality(run, layout).cutCount).toBe(0);

    const hb = mkRun([{ ...panel('a', 40, 40), corner: undefined }], { width: 4 * IN, height: 12 * IN, grout: 3, pattern: 'herringbone' });
    expect(runQuality(hb, layoutRun(hb, cfg)).rows).toBeNull();
  });
});
