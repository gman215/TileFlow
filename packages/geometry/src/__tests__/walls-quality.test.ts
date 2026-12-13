import { describe, it, expect } from 'vitest';
import { layoutRun } from '../walls/layout';
import { runQuality, runVariants, applyRunChange, isCurrentChange, evaluateRunOption, chooseRunFixes, topRowLedger, evenRowsLedger, type RunQuality } from '../walls/quality';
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

// 025 T2 — variants, changes and the fixes the engine stands behind.

describe('run variants and changes', () => {
  const grouts = [IN / 16, IN / 8, (3 * IN) / 16];

  it('offers the Shower its cards, the corner flip, a turn and the other grouts', () => {
    const ids = runVariants(shower(), { grouts }).map((v) => v.id);
    expect(ids).toEqual([
      'centre-tile',
      'centre-joint',
      'best',
      'best-each',
      'feature-n',
      'feature-v',
      'rows-auto',
      'ledger-floor',
      'ledger-top',
      'ledger-even',
      'continuity',
      'turn',
      `grout-${(IN / 8).toFixed(3)}`,
      `grout-${((3 * IN) / 16).toFixed(3)}`,
    ]);
  });

  it('a one-wall square-tile herringbone run gets no corner, turn or ledger variants', () => {
    const hb = mkRun([{ ...panel('a', 40, 40), corner: undefined }], { width: 6 * IN, height: 6 * IN, grout: 3, pattern: 'herringbone' });
    const kinds = runVariants(hb).map((v) => v.kind);
    expect(kinds).toEqual(['centre-tile', 'centre-joint', 'best']);
  });

  it('the top-row ledger puts a course top at the wall height', () => {
    const r = shower();
    const s = topRowLedger(r)!;
    const pitch = 12 * IN + IN / 16;
    const k = Math.round((96 * IN - 12 * IN - s) / pitch);
    expect(s + k * pitch + 12 * IN).toBeCloseTo(96 * IN, 6);
    const q = runQuality(applyRunChange(r, { startHeight: s }), layoutRun(applyRunChange(r, { startHeight: s }), cfg));
    expect(q.rows!.top).toBeNull();
  });

  it('the even-rows ledger cuts the top and bottom rows alike', () => {
    const tile12: TileConfig = { width: 12 * IN, height: 12 * IN, grout: 0, pattern: 'grid' };
    const r = mkRun([{ ...panel('a', 24, 26), corner: undefined }], tile12, { alignment: 'center-grout' });
    expect(evenRowsLedger(r)! / IN).toBeCloseTo(7, 6);
    const laid = applyRunChange(r, { startHeight: evenRowsLedger(r)! });
    const q = runQuality(laid, layoutRun(laid, cfg));
    expect(q.rows!.top!.mm / IN).toBeCloseTo(7, 3);
    expect(q.rows!.bottom!.mm / IN).toBeCloseTo(7, 3);
    // The Shower: even rows of about 11 ¾ in, not 5 ¾ in.
    const sh = shower();
    const lq = runQuality(applyRunChange(sh, { startHeight: evenRowsLedger(sh)! }), layoutRun(applyRunChange(sh, { startHeight: evenRowsLedger(sh)! }), cfg));
    expect(lq.rows!.top!.mm).toBeCloseTo(lq.rows!.bottom!.mm, 3);
    expect(lq.rows!.top!.mm / IN).toBeGreaterThan(11.5);
  });

  it('applies a change in one go and knows when a card is current', () => {
    const r = shower({ anchor: { kind: 'feature-centre', featureId: 'n' }, startHeight: 100 });
    const each = applyRunChange(r, { alignment: 'optimize', continuity: 'restart' });
    expect(each.alignment).toBe('optimize');
    expect(each.panels.map((p) => p.continuity)).toEqual(['restart', 'restart', undefined]);
    expect(each.anchor).toEqual(r.anchor);
    const plain = applyRunChange(r, { anchor: null, startHeight: null, tile: { grout: 3 } });
    expect('anchor' in plain).toBe(false);
    expect('startHeight' in plain).toBe(false);
    expect(plain.tileConfig).toEqual({ ...r.tileConfig, grout: 3 });
    expect(r.startHeight).toBe(100); // the input is untouched

    expect(isCurrentChange(r, { alignment: 'center-tile', anchor: { kind: 'feature-centre', featureId: 'n' }, continuity: 'wrap' })).toBe(true);
    expect(isCurrentChange(r, { alignment: 'center-tile', anchor: null, continuity: 'wrap' })).toBe(false);
    expect(isCurrentChange(r, { startHeight: 100 })).toBe(true);
    expect(isCurrentChange(r, { startHeight: null })).toBe(false);
    expect(isCurrentChange(shower(), { anchor: { kind: 'run-centre' } })).toBe(true);
    expect(isCurrentChange(each, { continuity: 'restart' })).toBe(true);
    expect(isCurrentChange(each, { continuity: 'wrap' })).toBe(false);
  });
});

describe('evaluateRunOption and chooseRunFixes', () => {
  const r = shower();
  const current = evaluateRunOption('current', r, cfg);

  it('lays the run exactly as layoutRun does, with a picture in run space', () => {
    const layout = layoutRun(r, cfg);
    expect(current.wastePct).toBe(layout.total.wastePercentage);
    expect(current.fullCount).toBe(13);
    expect(current.preview!.full).toHaveLength(13);
    expect(current.preview!.thin.length).toBeGreaterThan(0);
    // Wall 3's pieces sit past walls 1 and 2 (96 in along the run).
    const xs = current.preview!.cut.flatMap((p) => p.filter((_, i) => i % 2 === 0));
    expect(Math.max(...xs)).toBeCloseTo(132 * IN, 0);
  });

  it('offers the Shower a fix the engine shows is better, and never the ⅛ in turned tile', () => {
    const variants = runVariants(r, { grouts: [IN / 16, IN / 8] });
    const options = variants.map((v) => ({ id: v.id, quality: evaluateRunOption(v.id, applyRunChange(r, v.change), cfg).quality }));
    const fixes = chooseRunFixes(current.quality, options);
    expect(fixes.length).toBeGreaterThan(0);
    for (const f of fixes) {
      const q = options.find((o) => o.id === f.id)!.quality;
      expect(f.id).not.toBe('turn');
      if (f.row === 'thin') {
        expect(q.thin.count).toBeLessThan(current.quality.thin.count);
        expect(q.smallestCut!.mm).toBeGreaterThan(current.quality.smallestCut!.mm);
      }
      if (f.row === 'waste') expect(q.wastePct).toBeLessThanOrEqual(current.quality.wastePct - 2);
    }
    // The turned tile wastes less but leaves a sliver at the wall ends — the guard sees it.
    const turn = options.find((o) => o.id === 'turn')!.quality;
    expect(turn.wastePct).toBeLessThan(current.quality.wastePct - 2);
    expect(turn.smallestCut!.mm).toBeLessThan(current.quality.smallestCut!.mm);
    // One button: the thin-cut fix here also saves the waste.
    expect(fixes.map((f) => f.row)).toEqual(['thin']);
    const best = options.find((o) => o.id === fixes[0].id)!.quality;
    expect(best.wastePct).toBeLessThan(current.quality.wastePct - 2);
  });

  it('offers nothing when nothing is better', () => {
    const worse = (q: RunQuality): RunQuality => ({ ...q, wastePct: q.wastePct + 5, thin: { ...q.thin, count: q.thin.count + 1 } });
    expect(chooseRunFixes(current.quality, [{ id: 'x', quality: worse(current.quality) }])).toEqual([]);
    expect(chooseRunFixes(current.quality, [{ id: 'same', quality: current.quality }])).toEqual([]);
  });

  it('a thin top row gets a rows fix that is no worse', () => {
    const tile12: TileConfig = { width: 12 * IN, height: 12 * IN, grout: 0, pattern: 'grid' };
    const thinTop = mkRun([{ ...panel('a', 24, 26), corner: undefined }], tile12, { alignment: 'center-grout', startHeight: 0 });
    const cur = evaluateRunOption('current', thinTop, cfg).quality;
    expect(cur.rows!.top!.thin).toBe(true);
    const opts = runVariants(thinTop).map((v) => ({ id: v.id, quality: evaluateRunOption(v.id, applyRunChange(thinTop, v.change), cfg).quality }));
    const fixes = chooseRunFixes(cur, opts);
    const fix = fixes.find((f) => f.row === 'rows' || f.row === 'thin')!;
    const q = opts.find((o) => o.id === fix.id)!.quality;
    expect(q.rows!.top?.thin ?? false).toBe(false);
    expect(q.rows!.bottom?.thin ?? false).toBe(false);
  });
});
