import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG as C, layoutRun, polygonArea, smallestRunCut, type WallPanel, type WallRun, type WallTop } from '@tileflow/geometry';
import { ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import { buildRunCutList } from '../src/components/Controls/RunStatsPanel';
import { runJob } from '../src/components/Job/useJobData';
import { rowKind } from '../src/components/Job/CutRows';
import { cutListSignature } from '../src/components/Job/ticks';
import { buildSnapshot, geometrySig } from '../src/components/Proposal/capture';
import { EMPTY_BUSINESS, EMPTY_DRAFT } from '../src/components/Proposal/types';
import { runLines } from '../src/utils/runOrder';
import { runQuality } from '@tileflow/geometry';
import { runRows, runHeadline, wasteReason } from '../src/utils/runCheck';
import { cutKindText } from '../src/hooks/useCutList';
import { wallSizeText } from '../src/utils/wallText';
import { captureOf } from './helpers038';

// 043 — a sloped wall in every list, and in words.
const IN = 25.4;
const FT = 12 * IN;
const down: WallTop = { kind: 'slope', low: 'right', to: 4 * FT };
const wall = (id: string, width: number, height: number, top?: WallTop, more: Partial<WallPanel> = {}): WallPanel => ({ id, width: width * FT, height: height * FT, features: [], ...(top ? { top } : {}), ...more });
const run = (panels: WallPanel[], edit: Partial<WallRun> = {}): WallRun => ({ id: 'r', name: 'Attic', panels, tileConfig: { width: FT, height: FT, grout: 0, pattern: 'grid' }, alignment: 'center-grout', weights: { alpha: 0.7, beta: 0.3 }, ...edit });
const f = (mm: number) => `${+(mm / FT).toFixed(2)} ft`;
const lean = run([wall('a', 10, 8, down)]);
const all = run([
  wall('a', 10, 8, down, { corner: 'inside', bench: { on: true, side: 'left', offset: 0, width: 4 * FT, height: 1.5 * FT, depth: FT }, features: [{ id: 'w', kind: 'window', x: 2 * FT, y: 2 * FT, width: 2 * FT, height: 2 * FT }] }),
  wall('b', 6, 8),
  wall('g', 12, 9, { kind: 'peak', left: 5 * FT, right: 7 * FT, at: 4 * FT }),
], { band: { on: true, bottom: 5 * FT, rows: 1, tile: { width: 6 * IN, height: 3 * IN, grout: 0, pattern: 'grid' } } });

describe('a sloped wall in every list', () => {
  it('card, option and Job mode say the same, and Job mode draws the outline', () => {
    const layout = layoutRun(all, C);
    expect(layout.issues).toEqual([]);
    const card = runLines(all, layout, 10);
    const surfaces = captureOf(all, layout);
    expect(surfaces.map((s) => s.areaMm2)).toEqual(card.map((l) => l.areaMm2));
    const job = runJob(all, layout, 'imperial', {}, 10);
    expect(job.order.order).toBe(card.reduce((a, l) => a + l.order, 0));
    expect(job.drawing.outlines.map((p) => +(polygonArea(p) / FT / FT).toFixed(4))).toEqual([60, 48, 92]);
    // Walls and band, less the window, less the bench where it stands, plus the bench's faces.
    // Its left end is at the run's open end, so both ends show.
    const bench = 4 * 1 + 4 * 1.5 + 2 * 1.5;
    expect(surfaces.reduce((a, s) => a + s.areaMm2, 0) / FT / FT).toBeCloseTo(200 - 4 - 4 * 1.5 + bench, 2);
  });

  it('a proposal with it is accepted as it is', () => {
    const surfaces = captureOf(all);
    const sig = geometrySig(surfaces);
    const draft = { ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] };
    expect(ProposalSnapshotSchema.safeParse(JSON.parse(JSON.stringify(buildSnapshot(draft, EMPTY_BUSINESS, { projectName: 'P', system: 'imperial', geometry: sig })))).success).toBe(true);
  });

  it('says how to mark each angled cut', () => {
    const layout = layoutRun(lean, C);
    const words = buildRunCutList(layout, lean, 'imperial').groups.map((g) => cutKindText(g, 'imperial')).sort();
    expect(words).toEqual([
      'Angled · left side 12, right side 7 3/16, 21.8°',
      'Angled · left side 7 3/16, right side 2 3/8, 21.8°',
      'Angled · left side 9 5/8, right side 4 13/16, 21.8°',
      'Angled · top right corner off, 6 across × 2 3/8 down, 21.8°',
      'Angled · triangle, left side 2 3/8, 21.8°',
      'Angled · triangle, left side 4 13/16, 21.8°',
    ]);
    // Job mode has the same words, and its ticks know one hand from the other.
    const job = (r: WallRun) => runJob(r, layoutRun(r, C), 'imperial', {}, 10).rows;
    expect(job(lean).map((r) => rowKind(r, 'imperial')).sort()).toEqual(words);
    expect(cutListSignature(job(lean))).not.toBe(cutListSignature(job(run([wall('a', 10, 8, { ...down, low: 'left' } as WallTop)]))));
  });

  it('is checked in words that fit', () => {
    const q = runQuality(lean, layoutRun(lean, C));
    const rows = runRows(q, lean.tileConfig, 'imperial', 1);
    expect(rows.find((r) => r.id === 'smallest')!.text).toBe('The only cuts are along the slope');
    expect(rows.find((r) => r.id === 'rows')!.text).toBe('Full tiles at the bottom');
    expect(wasteReason(q, lean.tileConfig, 'imperial')).toBe('Most of the waste is the tiles cut to the slope, which no set-out avoids.');
    expect(runHeadline(q, lean.tileConfig, 'imperial').text).toBe('Good to go');
  });

  it('has its size in words', () => {
    expect(all.panels.map((p) => wallSizeText(p, f))).toEqual([
      '10 ft wide, 8 ft high at the left end and 4 ft at the right',
      '6 ft × 8 ft',
      '12 ft wide, 5 ft high at the left end and 7 ft at the right, peak 9 ft at 4 ft from the left',
    ]);
    expect(wallSizeText(wall('e', 10, 8, { kind: 'slope', low: 'left', to: 0, flat: 3 * FT }), f)).toBe('10 ft wide, 0 ft high at the left end and 8 ft at the right, level for 3 ft from the high end');
  });

  it('the smallest cut told to the AI is never a point of the slope; a level run’s is what it was', () => {
    // Every cut of this wall is on the slope.
    expect(layoutRun(lean, C).total.smallestCutPiece).toBeGreaterThan(0);
    expect(smallestRunCut(layoutRun(lean, C))).toBe(0);
    // A foot and a half more on the level: half tiles, 6 × 12 in, beside points smaller than they are.
    const l = layoutRun(run([wall('a', 10.5, 8, { kind: 'slope', low: 'right', to: 4 * FT }), wall('b', 6, 8)]), C);
    expect(l.total.smallestCutPiece).toBeLessThan(smallestRunCut(l));
    const level = layoutRun(run([wall('a', 10.5, 8)]), C);
    expect(smallestRunCut(level)).toBe(level.total.smallestCutPiece);
  });
});
