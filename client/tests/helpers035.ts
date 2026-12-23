import type { TileConfig } from '@tileflow/geometry';
import { computeLayout, DEFAULT_OPTIMIZATION_CONFIG as C, layoutRun, resolveRun } from '@tileflow/geometry';
import { captureSurfaces, fingerprint, geometrySig, type CaptureState } from '../src/components/Proposal/capture';
import { costOption } from '../src/components/Proposal/math';
import { orderCsv, orderText, supplierOrder } from '../src/components/Proposal/supplier';
import { EMPTY_DRAFT, type OptionSurface } from '../src/components/Proposal/types';
import type { OrderSettings } from '../src/store/orderStore';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { EMPTY_FINISHES } from '../src/utils/finish';

export const IN = 25.4;
export const MOSAIC = '50.8x50.8';
export const mosaic: TileConfig = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' };

/** The shower example, laid out for real; with `niche`, its niche tiled inside in the floor's mosaic. Ids are fixed. */
export function showerJob(niche = false): CaptureState {
  store.getState().setSystem('imperial');
  store.getState().loadTemplate('shower');
  const s = store.getState();
  const runs = s.wallRuns.map((r, i) => ({
    ...r,
    id: `run${i + 1}`,
    panels: r.panels.map((p) => ({ ...p, features: p.features.map((f) => (niche && f.kind === 'niche' ? { ...f, interior: { tiled: true, depth: 3.5 * IN, tile: mosaic } } : f)) })),
  }));
  return {
    plan: null, derived: null, layout: computeLayout(s.room, s.tileConfig, 0, 0, C.weights), tileConfig: s.tileConfig, roomLayouts: {},
    wallRuns: runs, runLayouts: Object.fromEntries(runs.map((r) => [r.id, layoutRun(resolveRun(r, null, null).run, C)])), boxSizes: { [MOSAIC]: 100 }, finishes: EMPTY_FINISHES,
  };
}

const prices = { tile: { [MOSAIC]: { amount: 0.55, per: 'tile' as const }, '304.8x609.6': { amount: 6.25, per: 'area' as const } }, labour: 12 };

/** Everything the order and an option rest on, for a design under some order settings. */
export function report(job: CaptureState, order: OrderSettings, boxSizes = job.boxSizes) {
  const { surfaces } = captureSurfaces(job, order);
  return reportOf(surfaces, order, boxSizes);
}
export function reportOf(surfaces: OptionSurface[], order: OrderSettings, boxSizes: Record<string, number>) {
  const sup = supplierOrder(surfaces, { list: null, attic: order.attic, boxSizes, unit: 'ft2', sizeName: (x) => x.product });
  const cost = costOption({ surfaces, prices }, [], { areaUnit: 'ft2', taxPct: 8, depositPct: 0 });
  const sig = geometrySig(surfaces);
  const option = { id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces, pictures: { plan: null, walls: [] }, prices };
  return { surfaces, sig, text: orderText(sup, 'Order'), csv: orderCsv(sup), total: cost.total, lines: cost.groups.map((g) => g.lines[0]), fingerprint: fingerprint({ ...EMPTY_DRAFT, options: [option] }, sig) };
}
