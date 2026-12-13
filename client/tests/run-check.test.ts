import { describe, it, expect } from 'vitest';
import {
  DEFAULT_OPTIMIZATION_CONFIG as cfg,
  layoutRun,
  applyRunChange,
  chooseRunFixes,
  evaluateRunOption,
  runVariants,
  type RunQuality,
  type WallRun,
} from '@tileflow/geometry';
import { buildRun, defaultFeature } from '../src/store/wallRuns';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { aOrAn, runWhyLine, runCardText, runFixResult, runHeadline, runRows, spotWords, tilesText, usualGrouts, wasteReason, wasteReasonShort } from '../src/utils/runCheck';

// 025 T3 — a wall run's check in plain words, and its fixes as one undo step.

/** The Shower example as the app opens it: the preset plus a niche on the back wall and a valve on the right. */
function showerExample(system: 'imperial' | 'metric'): WallRun {
  const run = buildRun('shower', system, cfg.weights, 'Shower');
  run.panels[1].features.push(defaultFeature('niche', run.panels[1], system));
  run.panels[2].features.push(defaultFeature('valve', run.panels[2], system));
  return run;
}
const KEYS = /\b(press|Ctrl|Esc|Enter|Shift)\b/;

describe('the Shower in plain words (imperial)', () => {
  const run = showerExample('imperial');
  const q = evaluateRunOption('current', run, cfg).quality;

  it('says why it wastes 44.6 %: the row ends on the 36 in walls, then the 5 ¾ in rows', () => {
    const why = wasteReason(q, run.tileConfig, 'imperial')!;
    expect(why).toBe(
      'Most of the waste is cut off at the ends of the rows: walls 1 and 3 are 36 in wide, 1½ tiles of 24 in; wall 2 is 60 in wide, 2½ tiles, so the rows end in cut tiles. Also 5 3/4 in rows at the top and bottom of a 96 in wall.'
    );
    expect(wasteReasonShort(q, run.tileConfig, 'imperial')).toBe('Most waste: the row ends — 36 in is 1½ tiles of 24 in, 60 in is 2½ tiles');
  });

  it('rows: waste with its reason, the smallest cut and where, thin cuts, rows and corners', () => {
    const rows = runRows(q, run.tileConfig, 'imperial', run.panels.length);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.waste.text).toBe('Waste 44.6% — high');
    expect(by.waste.tone).toBe('bad');
    expect(by.waste.detail).toMatch(/^Most of the waste is cut off at the ends of the rows/);
    expect(by.smallest.text).toBe('Smallest cut 1 7/8 in, at the corner between walls 1 and 2');
    expect(by.thin.text).toMatch(/^24 thin cuts \(under a third of a tile\), as small as 1 7\/8 in, at the corner between walls 1 and 2, at the left end of wall 1 and \d+ more$/);
    expect(by.rows.text).toBe('Top row 5 3/4 in, bottom row 5 3/4 in (of 12 in)');
    expect(by.rows.tone).toBe('good');
    expect(by.corners.text).toMatch(/^Thin cuts at the corner between walls 1 and 2 \(1 7\/8 in\) and the corner between walls 2 and 3/);
    expect(runHeadline(q, run.tileConfig, 'imperial').text).toBe('Worth a look: thin cuts at the corner between walls 1 and 2 and at the left end of wall 1');
    for (const r of rows) expect(r.text).not.toMatch(KEYS);
  });

  it('the fix the engine picks, in words with its own figures', () => {
    const variants = runVariants(run, { grouts: usualGrouts('imperial') });
    const options = variants.map((v) => evaluateRunOption(v.id, applyRunChange(run, v.change), cfg));
    const fixes = chooseRunFixes(q, options);
    expect(fixes).toEqual([{ row: 'thin', id: 'best-each' }]);
    const v = variants.find((x) => x.id === 'best-each')!;
    const o = options.find((x) => x.id === 'best-each')!;
    expect(runCardText(v, run.tileConfig, 'imperial').label).toBe('Best fit on each wall');
    expect(runFixResult(o, 'imperial')).toBe('Waste 29.0% · smallest cut 5 7/8 in · 8 thin cuts');
  });
});

describe('metric, and the little words', () => {
  it('the 900 / 1500 / 2400 mm Shower reads in cm', () => {
    const run = showerExample('metric');
    expect(run.panels.map((p) => p.width)).toEqual([900, 1500, 900]);
    const q = evaluateRunOption('current', run, cfg).quality;
    const why = wasteReason(q, run.tileConfig, 'metric')!;
    expect(why).toMatch(/^Most of the waste is /);
    expect(why).toMatch(/90 cm wide/);
    expect(why).toMatch(/of 60 cm/);
    expect(why).not.toMatch(/\d in\b/);
    for (const r of runRows(q, run.tileConfig, 'metric', 3)) expect(r.text).not.toMatch(/\d in\b/);
  });

  it('tiles across, to the nearest quarter', () => {
    expect(tilesText(1.4977)).toBe('1½');
    expect(tilesText(2.49)).toBe('2½');
    expect(tilesText(2.0)).toBe('2');
    expect(tilesText(2.9)).toBe('about 3');
    expect(tilesText(0.75)).toBe('¾');
  });

  it('places', () => {
    expect(spotWords({ kind: 'corner', panel: 1, corner: 0, type: 'outside' })).toBe('the outside corner between walls 1 and 2');
    expect(spotWords({ kind: 'end', panel: 2, side: 'right' })).toBe('the right end of wall 3');
    expect(spotWords({ kind: 'feature', panel: 1, featureId: 'n', feature: 'niche' })).toBe('round the niche on wall 2');
    expect(spotWords({ kind: 'top', panel: 0 })).toBe('the top of wall 1');
  });

  it('a thin top row and a niche off the joints have their own rows and headline', () => {
    const run = showerExample('imperial');
    const q = evaluateRunOption('current', run, cfg).quality;
    const thinTop: RunQuality = {
      ...q,
      thin: { count: 0, smallestMm: 0, at: [] },
      rows: { top: { mm: 50.8, panel: 0, thin: true }, bottom: null, tileHeight: 304.8 },
      warnings: [{ kind: 'niche-off-joint', panelId: 'b', featureId: 'n', to: { x: 0, y: 0, width: 1, height: 1 } }],
    };
    const rows = runRows(thinTop, run.tileConfig, 'imperial', 3);
    expect(rows.find((r) => r.id === 'rows')).toMatchObject({ tone: 'warn', text: 'Top row 2 in, full tiles at the bottom (of 12 in) — a thin row' });
    expect(rows.find((r) => r.id === 'niche')?.text).toBe('The niche is just off the grout lines — its edges would leave slivers');
    expect(runHeadline(thinTop, run.tileConfig, 'imperial').text).toBe('Worth a look: a thin row at the top');
  });

  it('cards: every variant has a label and a why', () => {
    const run = showerExample('metric');
    for (const v of runVariants(run, { grouts: usualGrouts('metric') })) {
      const t = runCardText(v, run.tileConfig, 'metric');
      expect(t.label.length).toBeGreaterThan(3);
      expect(t.why.length).toBeGreaterThan(10);
    }
    expect(usualGrouts('metric')).toEqual([2, 3, 5]);
  });
});

describe('applyRunChange in the store (AC-2.3)', () => {
  it('is one undo step, however many corners it sets', () => {
    const initial = store.getState();
    store.getState().addRun('shower');
    const s = store.getState();
    const run = s.wallRuns[s.wallRuns.length - 1];
    const past = s.shapePast.length;
    s.applyRunChange(run.id, { alignment: 'optimize', continuity: 'restart', startHeight: 0, tile: { grout: 3 } });
    const changed = store.getState().wallRuns.find((r) => r.id === run.id)!;
    expect(changed.alignment).toBe('optimize');
    expect(changed.panels.slice(0, -1).every((p) => p.continuity === 'restart')).toBe(true);
    expect(changed.startHeight).toBe(0);
    expect(changed.tileConfig.grout).toBe(3);
    expect(store.getState().shapePast.length).toBe(past + 1);
    store.getState().undoShape();
    expect(store.getState().wallRuns.find((r) => r.id === run.id)).toEqual(run);
    store.setState(initial, true);
  });
});

describe('the stats card line (AC-3.3)', () => {
  it('shows the reason over 10 % and nothing on a wall of whole tiles', () => {
    const shower = showerExample('imperial');
    expect(runWhyLine(shower, layoutRun(shower, cfg), 'imperial')).toBe('Most waste: the row ends — 36 in is 1½ tiles of 24 in, 60 in is 2½ tiles');
    const whole: WallRun = {
      ...buildRun('single', 'imperial', cfg.weights, 'Wall'),
      tileConfig: { width: 304.8, height: 304.8, grout: 0, pattern: 'grid' },
      alignment: 'center-grout',
    };
    whole.panels = [{ ...whole.panels[0], width: 1219.2, height: 609.6 }];
    const layout = layoutRun(whole, cfg);
    expect(layout.total.wastePercentage).toBe(0);
    expect(runWhyLine(whole, layout, 'imperial')).toBeNull();
    expect(runWhyLine(whole, undefined, 'imperial')).toBeNull();
  });

  it('reads the article as the number is said', () => {
    expect(aOrAn('18 in')).toBe('an 18 in');
    expect(aOrAn('11 3/4 in')).toBe('an 11 3/4 in');
    expect(aOrAn('80 cm')).toBe('an 80 cm');
    expect(aOrAn('96 in')).toBe('a 96 in');
    expect(aOrAn('110 cm')).toBe('a 110 cm');
    expect(aOrAn('1 5/16 in')).toBe('a 1 5/16 in');
  });
});
