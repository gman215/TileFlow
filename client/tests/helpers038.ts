import { DEFAULT_OPTIMIZATION_CONFIG as C, layoutRun, runJointMarks, runMeshData, foldRun, runQuality, runSetOut, runSurfaces, type AlignmentMode, type RunLayout, type TileConfig, type WallBand, type WallPanel, type WallRun } from '@tileflow/geometry';
import { buildRunCutList } from '../src/components/Controls/RunStatsPanel';
import { runJob } from '../src/components/Job/useJobData';
import { cutListSignature } from '../src/components/Job/ticks';
import { captureSurfaces, canonicalJson, fingerprint, fnv64, geometrySig, type CaptureState } from '../src/components/Proposal/capture';
import { EMPTY_DRAFT, type OptionSurface } from '../src/components/Proposal/types';
import { EMPTY_ORDER } from '../src/store/orderStore';
import { buildRun, defaultFeature, RUN_PRESETS } from '../src/store/wallRuns';
import { EMPTY_FINISHES } from '../src/utils/finish';

export type System = 'imperial' | 'metric';
export const IN = 25.4;
export const weights = { alpha: 0.7, beta: 0.3 };
export const mosaicOf = (s: System): TileConfig => (s === 'imperial' ? { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' } : { width: 50, height: 50, grout: 3, pattern: 'grid' });

/** A preset with fixed ids; `edit` may change it. */
export function preset(id: (typeof RUN_PRESETS)[number]['id'], system: System, edit: (r: WallRun) => WallRun = (r) => r): WallRun {
  const r = buildRun(id, system, weights, 'Walls');
  return edit({ ...r, id: 'run-1', panels: r.panels.map((p, i) => ({ ...p, id: `p${i + 1}` })) });
}
export const onPanel = (r: WallRun, i: number, fn: (p: WallPanel) => WallPanel): WallRun => ({ ...r, panels: r.panels.map((p, k) => (k === i ? fn(p) : p)) });
/** The shower with its niche (tiled inside, or in a tile of its own) and a valve. */
export const fitted = (system: System, own = false): WallRun =>
  preset('shower', system, (r) => {
    const niche = { ...defaultFeature('niche', r.panels[1], system), id: 'n1' };
    if (own) niche.interior = { ...niche.interior!, tile: mosaicOf(system) };
    return onPanel(onPanel(r, 1, (p) => ({ ...p, features: [niche] })), 2, (p) => ({ ...p, features: [{ ...defaultFeature('valve', p, system), id: 'v1' }] }));
  });

export const captureOf = (run: WallRun, layout: RunLayout = layoutRun(run, C)) => {
  const state: CaptureState = { plan: null, derived: null, layout: null, tileConfig: run.tileConfig, roomLayouts: {}, wallRuns: [run], runLayouts: { [run.id]: layout }, boxSizes: { '50.8x50.8': 100 }, finishes: EMPTY_FINISHES, floorOff: true };
  return captureSurfaces(state, EMPTY_ORDER).surfaces;
};
export function printOf(surfaces: OptionSurface[]) {
  const sig = geometrySig(surfaces);
  return { sig, fingerprint: fingerprint({ ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] }, sig) };
}

const hash = (v: unknown) => fnv64(canonicalJson(JSON.parse(JSON.stringify(v))));

/** Every figure a run has anywhere in the app; the long ones as hashes. */
export function everything(run: WallRun, system: System) {
  const layout = layoutRun(run, C);
  const surfaces = runSurfaces(run);
  const cuts = buildRunCutList(layout, run, system);
  const setOut = runSetOut(run, layout, surfaces);
  const captured = captureOf(run, layout);
  const job = runJob(run, layout, system, {}, 10);
  const mesh = runMeshData(run, layout, surfaces, foldRun(run, surfaces));
  return {
    counts: [layout.total.fullTileCount, layout.total.cutTileCount, layout.holes.length],
    layout: hash(layout),
    cuts: hash([cuts.pieces, cuts.groups, cuts.holes, cuts.niches]),
    ticks: cutListSignature(job.rows),
    job: hash([job.rows, job.regions, job.order, job.drawing]),
    marks: hash([setOut, runJointMarks(run, layout, setOut, surfaces)]),
    quality: hash(runQuality(run, layout, surfaces)),
    mesh: hash([mesh.tiles.length, Array.from(mesh.faces.cut.positions), Array.from(mesh.backing.positions), mesh.niches.length]),
    captured,
    ...printOf(captured),
  };
}

/** Runs of every kind there was before 038. */
export function cases(system: System): [string, WallRun][] {
  const out: [string, WallRun][] = [];
  for (const p of RUN_PRESETS) for (const alignment of ['center-tile', 'optimize'] as AlignmentMode[]) out.push([`${p.id} ${alignment}`, preset(p.id, system, (r) => ({ ...r, alignment }))]);
  out.push(['fitted', fitted(system)], ['fitted, own tile, ledger', { ...fitted(system, true), startHeight: 250 }]);
  out.push(['restart, unequal heights', preset('shower', system, (r) => onPanel({ ...onPanel(r, 0, (p) => ({ ...p, continuity: 'restart' })), alignment: 'center-grout' }, 2, (p) => ({ ...p, height: 1300 })))]);
  for (const pattern of ['checkerboard', 'herringbone', 'basketweave'] as const) out.push([pattern, preset('backsplash', system, (r) => ({ ...r, tileConfig: { ...r.tileConfig, pattern } }))]);
  return out;
}

/** 038 — the preset's run with a 3 × 12 in band in it. */
export const banded = (run: WallRun, system: System, more: Partial<WallBand> = {}): WallRun => ({
  ...run,
  band: { on: true, bottom: system === 'imperial' ? 48 * IN : 1200, rows: 1, tile: system === 'imperial' ? { width: 12 * IN, height: 3 * IN, grout: IN / 16, pattern: 'grid' } : { width: 300, height: 75, grout: 2, pattern: 'grid' }, ...more },
});
