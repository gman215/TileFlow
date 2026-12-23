import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG as C, layoutRun, shelfHeights, type NicheInterior, type TileConfig, type WallRun } from '@tileflow/geometry';
import { ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import { EMPTY_BUSINESS, SnapshotSchema } from '../src/components/Proposal/types';
import { buildSnapshot, captureSurfaces, fingerprint, geometrySig, isStale, type CaptureState } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { areaQty, costOption } from '../src/components/Proposal/math';
import { supplierOrder } from '../src/components/Proposal/supplier';
import { EMPTY_DRAFT, SurfaceSchema, type OptionSurface } from '../src/components/Proposal/types';
import type { PriceList } from '../src/components/Proposal/priceList';
import { wallTotals } from '../src/store/planHelpers';
import { bufferOf, EMPTY_ORDER, useOrderStore } from '../src/store/orderStore';
import { withInterior } from '../src/store/wallRuns';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { applyProject, projectPayload, type LoadableProject } from '../src/hooks/useProjectActions';
import { EMPTY_FINISHES } from '../src/utils/finish';
import { materialLines } from '../src/utils/materials';
import { rowOrders } from '../src/utils/order';
import { runLines } from '../src/utils/runOrder';
import { productBoxes } from '../src/utils/boxes';
import { runJob } from '../src/components/Job/useJobData';

// 032 — the inside of a niche in the order, the options and the prices.

const IN = 25.4;
const big: TileConfig = { width: 24 * IN, height: 12 * IN, grout: IN / 16, pattern: 'offset-1/3' };
const mosaic: TileConfig = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' };
const D = 3.5 * IN;
const INSIDE = 12 * 24 * IN * IN + 2 * D * 24 * IN + 2 * D * 12 * IN;

const shower = (interior?: NicheInterior): WallRun => ({
  id: 'run-1',
  name: 'Shower',
  tileConfig: big,
  alignment: 'center-tile',
  weights: { alpha: 0.7, beta: 0.3 },
  panels: [
    { id: 'p1', width: 36 * IN, height: 96 * IN, features: [], corner: 'inside' },
    { id: 'p2', width: 60 * IN, height: 96 * IN, corner: 'inside', features: [{ id: 'n1', kind: 'niche', x: 24 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN, ...(interior ? { interior } : {}) }] },
    { id: 'p3', width: 36 * IN, height: 96 * IN, features: [{ id: 'v1', kind: 'valve', x: 14.5 * IN, y: 44.5 * IN, width: 7 * IN, height: 7 * IN, round: true }] },
  ],
});
const boxSizes = { '304.8x609.6': 8, '50.8x50.8': 100 };
const state = (run: WallRun): CaptureState => ({
  plan: null, derived: null, layout: null, tileConfig: big, roomLayouts: {}, wallRuns: [run], runLayouts: { [run.id]: layoutRun(run, C) }, boxSizes, finishes: EMPTY_FINISHES, floorOff: true,
});
const capture = (run: WallRun) => captureSurfaces(state(run), EMPTY_ORDER).surfaces;
const same = shower({ tiled: true, depth: D });
const own = shower({ tiled: true, depth: D, tile: mosaic });

describe('a project from before 032', () => {
  // Captured by the code before 032 (aa0fc3d).
  const before: OptionSurface = {
    id: 'run-1', kind: 'wall', name: 'Shower', areaMm2: 7989661,
    tile: { width: 24 * IN, height: 304.79999999999995, grout: 1.5875, pattern: 'offset-1/3' },
    product: '304.8x609.6', look: { color: '#F2EFE9', grout: '#8E8C88' },
    placed: 77, orders: [85], bufferPct: 10, perBox: 8, boxes: 11, wastePct: 44.6, trimMm: 3353, niches: 1,
  };
  it('orders the same, and its captured option is not out of date', () => {
    const now = capture(shower());
    expect(now).toEqual([before]);
    expect(Object.keys(now[0]).sort()).toEqual(Object.keys(before).sort());
    expect(geometrySig(now)).toBe('w:run-1:7989661');
    expect(isStale({ geometrySig: 'w:run-1:7989661' }, geometrySig(now))).toBe(false);
    const draft = (surfaces: OptionSurface[]) => ({ ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: 'w:run-1:7989661', surfaces, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] });
    expect(fingerprint(draft(now), geometrySig(now))).toBe(fingerprint(draft([before]), 'w:run-1:7989661'));
  });
});

it('…and the same at the least-waste position (written down the same way)', () => {
  const [s, ...rest] = capture({ ...shower(), alignment: 'optimize' });
  expect(rest).toEqual([]);
  expect([s.areaMm2, s.placed, s.orders, s.boxes, s.wastePct, s.nicheMm2]).toEqual([7964992, 68, [75], 10, 37.4, undefined]);
  expect(geometrySig([s])).toBe('w:run-1:7964992');
});

describe('the order', () => {
  it('the same tile is one line; another tile a surface of its own', () => {
    const [s, ...rest] = capture(same);
    expect(rest).toEqual([]);
    expect(s.placed).toBeGreaterThan(77);
    expect(s.areaMm2).toBe(7989661 + Math.round(INSIDE));
    expect(s.nicheMm2).toBe(Math.round(INSIDE));
    const [w, n] = capture(own);
    expect([w.placed, w.areaMm2, w.nicheMm2]).toEqual([77, 7989661, undefined]);
    expect(n).toMatchObject({ id: 'run-1:niche', name: 'Shower — niche', kind: 'wall', product: '50.8x50.8', trimMm: 0, niches: 0, nicheMm2: Math.round(INSIDE), areaMm2: Math.round(INSIDE), perBox: 100 });
    for (const x of [s, w, n]) expect(SurfaceSchema.safeParse(x).success).toBe(true);
  });

  it('changing only the niche’s tile keeps an option current; tiling the inside or its depth does not', () => {
    expect(geometrySig(capture(own))).toBe(geometrySig(capture(same)));
    expect(geometrySig(capture(same))).not.toBe(geometrySig(capture(shower())));
    expect(geometrySig(capture(shower({ tiled: true, depth: 100 })))).not.toBe(geometrySig(capture(same)));
  });

  it.each([['the run’s tile', same], ['its own', own], ['its own, with shelves', shower({ tiled: true, depth: D, tile: mosaic, shelves: shelfHeights(2, 24 * IN) })]])('card, takeoff, capture, supplier and Job mode agree: %s', (_n, run) => {
    const s = state(run);
    const layout = s.runLayouts[run.id];
    const card = runLines(run, layout, 10);
    const orders = card.map((l) => l.order);
    const rows = wallTotals([run], s.runLayouts, (k, id, p) => bufferOf(EMPTY_ORDER, k, id, p));
    expect(rows.map((r) => rowOrders(r).reduce((a, b) => a + b, 0))).toEqual(orders);
    const surfaces = capture(run);
    expect(surfaces.map((x) => x.orders.reduce((a, b) => a + b, 0))).toEqual(orders);
    const supplier = supplierOrder(surfaces, { list: null, attic: {}, boxSizes, unit: 'ft2', sizeName: (x) => x.product });
    expect(supplier.tiles.map((t) => t.pieces)).toEqual(orders);
    expect(supplier.tiles.map((t) => t.boxes)).toEqual(productBoxes(rows.map((r) => ({ tileConfig: r.tileConfig, orders: rowOrders(r) })), boxSizes).map((b) => b.boxes.boxes));
    const job = runJob(run, layout, 'imperial', boxSizes, 10);
    expect(job.order.order).toBe(orders.reduce((a, b) => a + b, 0));
    expect(job.rows.filter((r) => r.id.startsWith('n')).reduce((a, r) => a + r.count, 0)).toBe(layout.interiors![0].pieces);
  });

  it('thinset and grout take the inside in', () => {
    const need = (run: WallRun) => materialLines(capture(run), {}, null, 'imperial');
    const lb = (run: WallRun) => need(run).filter((m) => m.short === 'Grout bags').reduce((a, m) => a + parseFloat(m.need), 0);
    expect(lb(own)).toBeGreaterThan(lb(shower()));
    expect(parseFloat(need(same)[0].need)).toBeGreaterThanOrEqual(parseFloat(need(shower())[0].need));
  });
});

describe('prices (027)', () => {
  const list: PriceList = { v: 1, unit: 'ft2', products: [], labour: { wall: 10, niche: 150, trim: 4 }, materials: [], supplier: { name: '', email: '' } };
  const labour = (run: WallRun, l: PriceList) => {
    const r = fillOption({ surfaces: capture(run), prices: { tile: {}, labour: null } }, l, 'ft2');
    const cost = costOption({ surfaces: r.surfaces, prices: r.prices }, [], { areaUnit: 'ft2', taxPct: 0, depositPct: 0 });
    const lines = cost.groups.flatMap((g) => g.lines);
    return { qty: lines.filter((x) => x.label === 'Installation labour').map((x) => x.qty), items: r.prices.items ?? [], notes: r.notes };
  };
  const wall = areaQty(7989661, 'ft2');

  it('a niche priced each is not charged by the area as well', () => {
    for (const run of [same, own]) {
      const r = labour(run, list);
      expect(r.qty).toEqual([wall]);
      expect(r.items.filter((i) => i.ref === 'niche').map((i) => i.qty)).toEqual([1]);
      expect(r.items.filter((i) => i.ref === 'trim')).toHaveLength(1);
      expect(r.notes.join(' ')).toContain('The niche price covers tiling inside it');
      expect(r.notes.join(' ')).not.toContain('captured before');
    }
    expect(labour(shower(), list).notes.join(' ')).not.toContain('The niche price');
  });

  it.each([['the run’s tile', same], ['its own', own]])('the client’s copy costs what the installer’s does: %s', (_n, run) => {
    const r = fillOption({ surfaces: capture(run), prices: { tile: {}, labour: null } }, list, 'ft2');
    const option = { id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: '', surfaces: r.surfaces, pictures: { plan: null, walls: [] }, prices: r.prices };
    const snap = buildSnapshot({ ...EMPTY_DRAFT, options: [option] }, EMPTY_BUSINESS, { projectName: 'x', system: 'imperial', geometry: 'g' });
    const terms = { areaUnit: 'ft2' as const, taxPct: 8, depositPct: 0 };
    const mine = costOption(option, [], terms);
    expect(mine.total).toBeGreaterThan(0);
    for (const schema of [ProposalSnapshotSchema, SnapshotSchema]) {
      const sent = schema.parse(JSON.parse(JSON.stringify(snap)));
      expect(costOption(sent.options[0] as unknown as typeof option, [], terms)).toEqual(mine);
    }
  });

  it('with no niche price, the inside is labour by the area', () => {
    const { niche: _n, ...rest } = list.labour;
    const r = labour(same, { ...list, labour: rest });
    expect(r.qty).toEqual([areaQty(7989661 + Math.round(INSIDE), 'ft2')]);
    expect(labour(own, { ...list, labour: rest }).qty).toHaveLength(2);
  });
});

describe('the store', () => {
  const initial = store.getState();
  beforeEach(() => store.setState(initial, true));
  afterEach(() => {
    store.setState(initial, true);
    useOrderStore.getState().load(EMPTY_ORDER);
  });
  const niche = () => store.getState().wallRuns[0].panels.flatMap((p) => p.features).find((f) => f.kind === 'niche')!;

  it('a new niche is tiled inside; undo and redo cover every edit', () => {
    store.getState().addRun('shower');
    const run = store.getState().wallRuns[0];
    const id = store.getState().addFeature(run.id, run.panels[1].id, 'niche')!;
    expect(niche().interior).toEqual({ tiled: true, depth: 3.5 * IN });
    const edit = (p: Partial<NicheInterior>) => store.getState().updateFeature(run.id, id, { interior: withInterior(niche(), p) });
    const steps: Partial<NicheInterior>[] = [{ depth: 100 }, { tile: mosaic }, { shelves: [200] }, { shelfThickness: 25 }, { tiled: false }];
    const seen = [niche().interior];
    for (const s of steps) {
      edit(s);
      seen.push(niche().interior);
    }
    expect(niche().interior).toEqual({ tiled: false, depth: 100, tile: mosaic, shelves: [200], shelfThickness: 25 });
    for (let i = seen.length - 2; i >= 0; i--) {
      store.getState().undoShape();
      expect(niche().interior).toEqual(seen[i]);
    }
    for (let i = 1; i < seen.length; i++) {
      store.getState().redoShape();
      expect(niche().interior).toEqual(seen[i]);
    }
    edit({ tile: undefined, shelves: [] });
    expect(Object.keys(niche().interior!).sort()).toEqual(['depth', 'shelfThickness', 'tiled']);
  });

  it('saves and opens the same, and an old niche opens as it was', () => {
    for (const run of [shower(), own]) {
      store.setState(initial, true);
      store.getState().loadWallRuns([run]);
      const saved = JSON.parse(JSON.stringify(projectPayload()));
      expect(saved.walls).toEqual(JSON.parse(JSON.stringify([run])));
      store.setState(initial, true);
      expect(applyProject({ ...saved, id: null } as LoadableProject).ok).toBe(true);
      expect(store.getState().wallRuns).toEqual(saved.walls);
    }
  });
});
