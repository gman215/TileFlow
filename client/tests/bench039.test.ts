import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG as C, layoutRun, runQuality, type WallBench, type WallRun } from '@tileflow/geometry';
import { ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import { benchTexts, buildRunCutList, otherOrderText, trimText } from '../src/components/Controls/RunStatsPanel';
import { jobSections, runJob } from '../src/components/Job/useJobData';
import { buildSnapshot, geometrySig } from '../src/components/Proposal/capture';
import { supplierOrder } from '../src/components/Proposal/supplier';
import { EMPTY_BUSINESS, EMPTY_DRAFT, SurfaceSchema } from '../src/components/Proposal/types';
import { EMPTY_PRICE_LIST } from '../src/components/Proposal/priceList';
import { wallTotals } from '../src/store/planHelpers';
import { bufferOf, EMPTY_ORDER } from '../src/store/orderStore';
import { benchStrip } from '../src/store/wallRuns';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { materialLines } from '../src/utils/materials';
import { rowOrders } from '../src/utils/order';
import { runLines } from '../src/utils/runOrder';
import { spotWords } from '../src/utils/runCheck';
import { banded, captureOf, fitted, IN, mosaicOf, onPanel, preset, type System } from './helpers038';

// 039 — a bench in every list.

const bench = (s: System, more: Partial<WallBench> = {}): WallBench => ({ on: true, side: 'left', offset: 0, height: s === 'metric' ? 450 : 18 * IN, depth: s === 'metric' ? 380 : 15 * IN, ...more });
const on = (run: WallRun, i: number, b: WallBench): WallRun => onPanel(run, i, (p) => ({ ...p, bench: b }));
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

const both = (['imperial', 'metric'] as System[]).flatMap((s): [string, System, WallRun, string[]][] => [
  [`${s}: in the wall tile, a niche and a valve`, s, on(fitted(s), 1, bench(s)), ['wall']],
  [`${s}: its own tile, the niche in it too, a band, a ledger`, s, on(banded({ ...fitted(s, true), startHeight: 250 }, s), 1, bench(s, { tile: mosaicOf(s) })), ['wall', 'niche', 'band']],
  [`${s}: its own tile, a band, a ledger`, s, on(banded({ ...preset('shower', s), startHeight: 250 }, s), 1, bench(s, { tile: mosaicOf(s) })), ['wall', 'band', 'bench']],
  [`${s}: two benches, two tiles, a slab`, s, on(on(preset('shower', s), 0, bench(s, { slab: 20 })), 2, bench(s, { tile: mosaicOf(s) })), ['wall', 'bench']],
  [`${s}: checkerboard, least waste`, s, on(preset('shower', s, (r) => ({ ...r, alignment: 'optimize', tileConfig: { ...mosaicOf(s), width: 100, height: 100, pattern: 'checkerboard' } })), 1, bench(s, { width: 700 })), ['wall']],
]);

describe('the bench in every list', () => {
  it.each(both)('%s: card, takeoff, option, supplier, sheet and Job mode say the same', (_n, system, run, ids) => {
    const layout = layoutRun(run, C);
    expect(layout.issues).toEqual([]);
    const card = runLines(run, layout, 10);
    expect(card.map((l) => l.id)).toEqual(ids);
    const orders = card.map((l) => l.order);
    // Everything laid is in it once.
    const placed = [layout.total, ...(layout.band ? [layout.band.total] : []), ...(layout.interiors ?? []).map((n) => n.total), ...layout.benches!.map((b) => b.total)];
    expect(sum(card.map((l) => l.placed))).toBe(sum(placed.map((t) => t.fullTileCount + t.cutTileCount)));
    expect(sum(card.map((l) => l.areaMm2)) / sum(placed.map((t) => t.roomArea))).toBeCloseTo(1, 6);

    const rows = wallTotals([run], { [run.id]: layout }, (k, id, p) => bufferOf(EMPTY_ORDER, k, id, p));
    expect(rows.map((r) => sum(rowOrders(r)))).toEqual(orders);
    const surfaces = captureOf(run, layout);
    expect(surfaces.map((x) => sum(x.orders))).toEqual(orders);
    expect(surfaces.map((x) => x.areaMm2)).toEqual(card.map((l) => l.areaMm2));
    const supplier = supplierOrder(surfaces, { list: null, attic: {}, boxSizes: {}, unit: 'ft2', sizeName: (x) => x.product });
    expect(sum(supplier.tiles.map((t) => t.pieces))).toBe(sum(orders));
    const job = runJob(run, layout, system, {}, 10);
    expect(job.order.order).toBe(sum(orders));
    if (ids.includes('bench')) {
      const own = card[card.length - 1];
      expect(own).toMatchObject({ name: 'Bench', nicheMm2: 0 });
      expect(otherOrderText(own, undefined, system)).toContain(`${own.order} of `);
      expect(surfaces[surfaces.length - 1]).toMatchObject({ id: 'run-1:bench', name: 'Walls — bench', kind: 'wall', trimMm: 0, niches: 0 });
    }
    // Its cuts: every piece once, in letters of their own, ticked apart from the walls'.
    const sections = jobSections(job).filter((x) => x.id.startsWith('bench'));
    const letters = sections.flatMap((x) => x.rows.map((r) => r.id));
    expect(letters).toEqual(letters.map((_, i) => `s${i + 1}`));
    const pieces = (tiles: { isFull: boolean; pieces: unknown[] }[]) => sum(tiles.filter((t) => !t.isFull).map((t) => t.pieces.length || 1));
    expect(sum(sections.flatMap((x) => x.rows.map((r) => r.count)))).toBe(pieces(layout.benches!.flatMap((b) => b.faces.flatMap((f) => f.result.tiles))));
    expect(sum(sections.flatMap((x) => x.rows.map((r) => r.pieces.length)))).toBe(pieces(layout.benches!.flatMap((b) => b.faces.find((f) => f.id === 'front')!.result.tiles)));
    for (const x of sections as typeof job.regions) for (const p of x.rows.flatMap((r) => r.pieces)) for (const v of p.poly.vertices) {
      expect(v.y).toBeGreaterThan(x.box.minY - 0.01);
      expect(v.y).toBeLessThan(x.box.maxY + 0.01);
    }
    expect(job.rows.some((r) => r.id.startsWith('s'))).toBe(false);
  });

  it('adding one makes a captured option out of date; another tile for it does not', () => {
    for (const s of ['imperial', 'metric'] as System[]) {
      const plain = preset('shower', s);
      const sig = (r: WallRun) => geometrySig(captureOf(r));
      const a = sig(on(plain, 1, bench(s)));
      expect(a).not.toBe(sig(plain));
      expect(sig(on(plain, 1, bench(s, { tile: mosaicOf(s) })))).toBe(a);
      expect(captureOf(on(plain, 1, bench(s, { on: false })))).toEqual(captureOf(plain));
    }
  });

  it('is in a shape the version before takes, and a proposal with it is accepted', () => {
    for (const [, system, run] of both) {
      const surfaces = captureOf(run);
      const known = new Set([...captureOf(fitted(system, true)), ...captureOf(banded(preset('shower', system), system))].flatMap(Object.keys));
      expect(surfaces.flatMap(Object.keys).filter((k) => !known.has(k))).toEqual([]);
      for (const x of surfaces) expect(SurfaceSchema.safeParse(x).success).toBe(true);
      const sig = geometrySig(surfaces);
      const draft = { ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] };
      const snap = buildSnapshot(draft, EMPTY_BUSINESS, { projectName: 'P', system, geometry: sig });
      expect(ProposalSnapshotSchema.safeParse(JSON.parse(JSON.stringify(snap))).success).toBe(true);
    }
  });

  it('is grouted and set once: the materials follow the area laid', () => {
    const plain = preset('shower', 'imperial');
    const need = (r: WallRun) => { const t = captureOf(r); return sum(t.map((x) => x.areaMm2)) && materialLines(t, {}, EMPTY_PRICE_LIST, 'imperial').length; };
    expect(need(on(plain, 1, bench('imperial')))).toBeGreaterThan(0);
    const area = (r: WallRun) => sum(captureOf(r).map((x) => x.areaMm2)) / IN / IN;
    // Hidden: (60 + 15 + 15) × 18. Added: 60 × 15 on top, 60 × 18 in front.
    expect(area(on(plain, 1, bench('imperial'))) - area(plain)).toBeCloseTo(60 * 15 + 60 * 18 - 90 * 18, 1);
  });

  it('is said in words, with its edges, and named in the check', () => {
    const run = on(preset('shower', 'imperial'), 0, bench('imperial', { width: 20 * IN, side: 'right' }));
    const layout = layoutRun(run, C);
    expect(benchTexts(run, layout, 'imperial')[0]).toMatch(/^Wall 1: 20 in wide, 18 in high, 15 in deep; top, front and left end tiled: \d+ full, \d+ cut, /);
    // Along the front and the end, and down one corner: 20 + 15 + 18 in.
    expect(trimText(run, layout, 'imperial')).toContain(', bench 4 ft 5 in');
    const q = runQuality(run, layout);
    const spots = [q.smallestCut!.at, ...q.thin.at];
    expect(q.waste.causes.length).toBeGreaterThan(0);
    for (const s of spots) expect(spotWords(s)).not.toContain('undefined');
    expect(spotWords({ kind: 'feature', panel: 0, featureId: 'bench:p1', feature: 'bench' })).toBe('round the bench on wall 1');
    expect(buildRunCutList(layout, run, 'imperial').bench[0].panelIds).toEqual(['p1']);
  });
});

describe('the store', () => {
  const initial = store.getState();
  beforeEach(() => store.setState(initial, true));
  const run = () => store.getState().wallRuns[0];

  it.each(['shower', 'tub', 'backsplash', 'single'] as const)('a new bench on a %s fits, and is one undo step', (id) => {
    store.getState().addRun(id);
    const i = run().panels.length > 1 ? 1 : 0;
    const past = store.getState().shapePast.length;
    store.getState().setBench(run().id, run().panels[i].id, { on: true });
    const l = layoutRun(run(), C);
    expect(l.issues).toEqual([]);
    // Between two walls either way: no ends.
    expect(l.benches!.map((b) => b.faces.map((f) => f.id))).toEqual([['top', 'front']]);
    expect(store.getState().shapePast).toHaveLength(past + 1);
    store.getState().undoShape();
    expect('bench' in run().panels[i]).toBe(false);
  });

  it('starts on a joint near by, so no thin strip is left along its top; one set by hand off it says how thin', () => {
    store.getState().addRun('shower');
    const at = run().panels[1].id;
    // 12 in courses with a joint 17 7/8 in up: 18 in would leave a 1/8 in strip.
    store.setState({ wallRuns: [{ ...run(), tileConfig: { width: 609.6, height: 304.8, grout: 1.5875, pattern: 'grid' }, startHeight: 17.875 * 25.4 - 306.3875 }] });
    const lay = () => layoutRun(run(), C);
    store.setState({ runLayouts: { [run().id]: lay() } });
    store.getState().setBench(run().id, at, { on: true });
    expect(run().panels[1].bench!.height).toBeCloseTo(17.875 * 25.4, 6);
    const front = () => lay().benches![0].faces.find((f) => f.id === 'front')!.result;
    expect(Math.min(...front().tiles.map((t) => Math.max(...t.clipped.vertices.map((v) => v.y)) - Math.min(...t.clipped.vertices.map((v) => v.y))))).toBeGreaterThan(100);
    expect(benchStrip(lay().benches![0], run().tileConfig)).toBeNull();
    store.getState().setBench(run().id, at, { height: 18 * 25.4 });
    expect(benchStrip(lay().benches![0], run().tileConfig)).toBeCloseTo(25.4 / 8, 6);
  });

  it('keeps its settings while off; a size that is none is refused; nothing undefined is kept', () => {
    store.getState().addRun('shower');
    const p = run().panels[1].id;
    const set = (b: Partial<WallBench>) => store.getState().setBench(run().id, p, b);
    set({ on: true, width: 700, slab: 20 });
    const b = run().panels[1].bench!;
    for (const bad of [{ height: 0 }, { depth: NaN }, { width: -1 }, { offset: -5 }, { slab: 900 }]) set(bad);
    set({ on: false });
    set({ on: true });
    expect(run().panels[1].bench).toEqual(b);
    set({ width: undefined, slab: undefined, against: { left: false }, tile: undefined });
    expect(Object.keys(run().panels[1].bench!).sort()).toEqual(['depth', 'height', 'offset', 'on', 'side']);
  });
});
