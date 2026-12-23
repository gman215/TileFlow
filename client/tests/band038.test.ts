import { writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG as C, foldRun, layoutRun, runCutList, runMeshData, runSurfaces, type WallRun } from '@tileflow/geometry';
import { ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import { bandText, otherOrderText } from '../src/components/Controls/RunStatsPanel';
import { jobSections, runJob } from '../src/components/Job/useJobData';
import { buildSnapshot, geometrySig, isStale } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { areaQty, costOption } from '../src/components/Proposal/math';
import type { PriceList } from '../src/components/Proposal/priceList';
import { supplierOrder } from '../src/components/Proposal/supplier';
import { EMPTY_BUSINESS, EMPTY_DRAFT, SnapshotSchema, SurfaceSchema } from '../src/components/Proposal/types';
import { wallTotals } from '../src/store/planHelpers';
import { bufferOf, EMPTY_ORDER } from '../src/store/orderStore';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { BAND_COLOUR } from '../src/store/wallRuns';
import { labelIndex } from '../src/three/interact';
import { finishKey, nicheLooks } from '../src/utils/finish';
import { materialLines } from '../src/utils/materials';
import { rowOrders } from '../src/utils/order';
import { runLines } from '../src/utils/runOrder';
import before from './fixtures/before038.json';
import { banded, captureOf, cases, everything, fitted, IN, onPanel, preset, type System } from './helpers038';

// 038 — one accent band round a wall run.

describe('a run without a band is what it was (written down at 8593525, before 038)', () => {
  const all = (['imperial', 'metric'] as System[]).flatMap((system) => cases(system).map(([name, run]) => [`${system}: ${name}`, () => JSON.parse(JSON.stringify(everything(run, system)))] as const));
  if (process.env.WRITE_038) writeFileSync(new URL('./fixtures/before038.json', import.meta.url), `${JSON.stringify(Object.fromEntries(all.map(([n, f]) => [n, f()])), null, 1)}\n`);
  it.each(all)('%s', (name, now) => {
    expect(now()).toEqual((before as Record<string, unknown>)[name]);
  });
});

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const both = (['imperial', 'metric'] as System[]).flatMap((s): [string, System, WallRun][] => [
  [`${s}: shower with a niche and a valve`, s, banded(fitted(s), s)],
  [`${s}: the niche in its own tile, a ledger`, s, banded({ ...fitted(s, true), startHeight: 250 }, s)],
  [`${s}: least waste, two rows of checkerboard`, s, banded({ ...fitted(s), alignment: 'optimize' }, s, { rows: 2, tile: { width: 50, height: 50, grout: 2, pattern: 'checkerboard' } })],
  [`${s}: a low wall`, s, banded(preset('backsplash', s), s, { bottom: 150 })],
]);

describe('the band in every list', () => {
  it.each(both)('%s: card, takeoff, option, supplier, sheet and Job mode say the same', (_n, system, run) => {
    const layout = layoutRun(run, C);
    const card = runLines(run, layout, 10);
    const line = card[card.length - 1];
    expect(line).toMatchObject({ id: 'band', name: 'Band', placed: layout.band!.total.fullTileCount + layout.band!.total.cutTileCount, nicheMm2: 0 });
    const orders = card.map((l) => l.order);
    const rows = wallTotals([run], { [run.id]: layout }, (k, id, p) => bufferOf(EMPTY_ORDER, k, id, p));
    expect(rows.map((r) => sum(rowOrders(r)))).toEqual(orders);
    const surfaces = captureOf(run, layout);
    expect(surfaces.map((x) => sum(x.orders))).toEqual(orders);
    const boxSizes = {};
    const supplier = supplierOrder(surfaces, { list: null, attic: {}, boxSizes, unit: 'ft2', sizeName: (x) => x.product });
    expect(sum(supplier.tiles.map((t) => t.pieces))).toBe(sum(orders));
    const job = runJob(run, layout, system, boxSizes, 10);
    expect(job.order.order).toBe(sum(orders));
    expect(job.order.regions[job.order.regions.length - 1]).toMatchObject({ name: 'Band', order: line.order, placed: line.placed });
    expect(otherOrderText(line, undefined, system)).toContain(`${line.order} of `);
    // Its cuts: every piece once, lettered apart, with a place on the drawing.
    const [walls, band] = jobSections(job);
    expect([walls.name, band.id, band.name]).toEqual(['Walls', 'band', 'Band']);
    expect(band.rows.map((r) => r.id)).toEqual(band.rows.map((_, i) => `b${i + 1}`));
    const pieces = layout.band!.panels.flatMap((p) => p.result.tiles).filter((t) => !t.isFull).reduce((n, t) => n + (t.pieces?.length || 1), 0);
    expect(sum(band.rows.map((r) => r.count))).toBe(pieces);
    expect(sum(band.rows.map((r) => r.pieces.length))).toBe(pieces);
    expect(walls.rows.some((r) => r.id.startsWith('b'))).toBe(false);
    for (const p of band.rows.flatMap((r) => r.pieces)) for (const v of p.poly.vertices) {
      expect(v.y).toBeGreaterThan(job.regions[0].box.minY - 0.01);
      expect(v.y).toBeLessThan(job.regions[0].box.maxY + 0.01);
    }
    // 3D knows a band tile from a wall tile with the same number.
    const cuts = runCutList(layout, run.tileConfig, 1);
    const labels = labelIndex(cuts);
    expect(labels.size).toBe(cuts.pieces.length + pieces + sum(cuts.niches.flatMap((n) => n.groups.map((g) => g.count))));
    const f = runSurfaces(run);
    expect(runMeshData(run, layout, f, foldRun(run, f)).tiles.filter((t) => t.band)).toHaveLength(line.placed - layout.band!.total.cutTileCount + pieces);
  });

  it('is its own surface, in a shape the version before 038 takes; adding it dates no option', () => {
    for (const [, system, run] of both) {
      const { band: _b, ...plain } = run;
      const [was, now] = [captureOf(plain), captureOf(run)];
      const band = now[now.length - 1];
      expect(band).toMatchObject({ id: 'run-1:band', name: 'Walls — band', kind: 'wall', trimMm: 0, niches: 0 });
      expect(band.nicheMm2).toBeUndefined();
      // The same keys as a niche in its own tile, which 032 captures.
      const known = new Set(captureOf(fitted(system, true)).flatMap(Object.keys));
      expect(now.flatMap(Object.keys).filter((k) => !known.has(k) && k !== 'look')).toEqual([]);
      for (const x of now) expect(SurfaceSchema.safeParse(x).success).toBe(true);
      expect(now[0].trimMm).toBe(was[0].trimMm);
      // Same walls, same area, unless a feature that was drilled is now cut round.
      if (layoutRun(run, C).holes.length === layoutRun(plain, C).holes.length) {
        expect(geometrySig(now)).toBe(geometrySig(was));
        expect(isStale({ geometrySig: geometrySig(was) }, geometrySig(now))).toBe(false);
      }
      expect(captureOf({ ...run, band: { ...run.band!, on: false } })).toEqual(was);
    }
  });

  it('is priced, set and grouted once: its area at the wall rate, and none twice', () => {
    const list: PriceList = { v: 1, unit: 'ft2', products: [], labour: { wall: 10, niche: 150, trim: 4 }, materials: [], supplier: { name: '', email: '' } };
    const price = (run: WallRun) => {
      const r = fillOption({ surfaces: captureOf(run), prices: { tile: {}, labour: null } }, list, 'ft2');
      return { r, cost: costOption({ surfaces: r.surfaces, prices: r.prices }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 }) };
    };
    const run = banded(preset('shower', 'imperial'), 'imperial');
    const { r, cost } = price(run);
    const qty = cost.groups.flatMap((g) => g.lines).filter((x) => x.label === 'Installation labour').map((x) => x.qty);
    const layout = layoutRun(run, C);
    expect(qty).toEqual([areaQty(Math.round(layout.total.roomArea), 'ft2'), areaQty(Math.round(layout.band!.total.roomArea), 'ft2')]);
    expect((r.prices.items ?? []).filter((i) => i.ref === 'trim')).toHaveLength(1);
    const thinset = (x: WallRun) => parseFloat(materialLines(captureOf(x), {}, null, 'imperial')[0].need);
    const { band: _b, ...plain } = run;
    expect(Math.abs(thinset(run) - thinset(plain))).toBeLessThan(0.2);
    // What the client is sent costs the same.
    const option = { id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: '', surfaces: r.surfaces, pictures: { plan: null, walls: [] }, prices: r.prices };
    const snap = JSON.parse(JSON.stringify(buildSnapshot({ ...EMPTY_DRAFT, options: [option] }, EMPTY_BUSINESS, { projectName: 'x', system: 'imperial', geometry: 'g' })));
    for (const schema of [ProposalSnapshotSchema, SnapshotSchema]) {
      const sent = schema.parse(snap);
      expect(costOption(sent.options[0] as unknown as typeof option, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 }).total).toEqual(cost.total);
    }
  });

  it('says how high it is, from the ledger too, and how the course below ends', () => {
    const run = banded({ ...preset('shower', 'metric'), startHeight: 302 }, 'metric');
    const l = layoutRun(run, C);
    expect(bandText(l, 'metric')).toBe(`Bottom edge 1200 mm up, 898 mm above the ledger; top edge 1275 mm. The course below it is cut to ${Math.round(l.band!.below!.height)} mm.`);
    const on = layoutRun({ ...run, band: { ...run.band!, bottom: l.band!.lineUp! } }, C);
    expect(bandText(on, 'metric')).toMatch(/The course below it is full\.$/);
  });

  it('a hole drilled in a band tile is a hole in the band wherever holes are listed', () => {
    const plain = banded(preset('shower', 'metric'), 'metric');
    // The middle of a whole band tile on wall 1: a hole across a joint is not a drilled one.
    const whole = layoutRun(plain, C).band!.panels[0].result.tiles.find((t) => t.isFull)!;
    const xs = whole.clipped.vertices.map((v) => v.x);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2 - 15;
    const run = onPanel(plain, 0, (p) => ({ ...p, features: [{ id: 'v', kind: 'valve', x, y: 1222, width: 30, height: 30, round: true }] }));
    const layout = layoutRun(run, C);
    expect(layout.holes.map((h) => h.band)).toEqual([true]);
    const hole = runJob(run, layout, 'metric', {}, 10).rows.find((r) => r.kind === 'hole')!;
    expect(hole.walls).toBe('Wall 1, in the band');
    const ys = hole.pieces[0].poly.vertices.map((v) => 2400 - v.y);
    expect([Math.min(...ys), Math.max(...ys)].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1200, 1275]);
  });
});

describe('the store', () => {
  const initial = store.getState();
  beforeEach(() => store.setState(initial, true));
  const run = () => store.getState().wallRuns[0];

  it('a new band on a new shower leaves no sliver in the corners', () => {
    store.getState().addRun('shower');
    store.getState().setRunLayout(run().id, layoutRun(run(), C));
    store.getState().setBand(run().id, { on: true });
    expect(run().alignment).not.toBe('optimize');
    // An area: no piece of the 3 in band under 1 in wide.
    expect(layoutRun(run(), C).band!.total.smallestCutPiece).toBeGreaterThan(IN * 3 * IN);
  });

  it.each(['shower', 'tub', 'backsplash', 'single'] as const)('a new band on a %s: one row on a joint, its own colour, one undo step', (id) => {
    store.getState().addRun(id);
    store.getState().setRunLayout(run().id, layoutRun(run(), C));
    const past = store.getState().shapePast.length;
    store.getState().setBand(run().id, { on: true });
    const b = run().band!;
    expect(b).toMatchObject({ on: true, rows: 1, tile: { width: 12 * IN, pattern: 'grid', grout: run().tileConfig.grout } });
    expect(b.tile.height).toBeCloseTo(3 * IN, 9);
    const l = layoutRun(run(), C);
    expect(l.issues).toEqual([]);
    expect(l.band!.panels).toHaveLength(run().panels.length);
    expect(l.band!.below!.height).toBeCloseTo(l.band!.below!.whole, 6);
    const key = finishKey(b.tile, 'wall');
    expect(store.getState().finishes.tiles[key].color).toBe(BAND_COLOUR);
    expect(nicheLooks(l, store.getState().finishes).get(key)!.light.color).toBe(BAND_COLOUR);
    expect(store.getState().shapePast).toHaveLength(past + 1);
    store.getState().undoShape();
    expect(run().band).toBeUndefined();
    expect(store.getState().finishes.tiles[key]).toBeUndefined();
  });

  it('keeps a colour the tile has, and its settings while it is off; a size or height that is none is refused', () => {
    store.getState().addRun('shower');
    const key = finishKey({ width: 12 * IN, height: 3 * IN, pattern: 'grid' }, 'wall');
    store.getState().setFinish(key, { color: '#AA0000' });
    store.getState().setBand(run().id, { on: true });
    expect(store.getState().finishes.tiles[key].color).toBe('#AA0000');
    const b = run().band!;
    store.getState().setBand(run().id, { bottom: NaN });
    store.getState().setBand(run().id, { tile: { ...b.tile, width: 0 } });
    store.getState().setBand(run().id, { rows: 99 });
    expect(run().band).toEqual({ ...b, rows: 12 });
    store.getState().setBand(run().id, { on: false });
    store.getState().setBand(run().id, { on: true });
    expect(run().band).toEqual({ ...b, rows: 12 });
  });
});
