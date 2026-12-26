import { cameraPresets, foldRun, layoutRun, runPlace, runSurfaces, settingNeeds, upperWall, DEFAULT_OPTIMIZATION_CONFIG as C, type JobSetting, type SettingSurface, type WallRun } from '@tileflow/geometry';
import { canonicalJson, fnv64, runEdges } from '../src/components/Proposal/capture';
import { trimText } from '../src/components/Controls/RunStatsPanel';
import { bandRuns } from './helpers039';
import { banded, captureOf, cases, everything, fitted, onPanel, preset, type System } from './helpers038';

/** 043 — every kind of wall run there was before sloped tops, and every figure it has. */
const hash = (v: unknown) => fnv64(canonicalJson(JSON.parse(JSON.stringify(v))));
const setting = (id: string): JobSetting => ({
  board: { places: [id], sheet: 'small' },
  membrane: { places: [id], kind: 'sheet' },
  primer: { places: [id] },
  spacers: {},
  clips: {},
  sealant: { places: [id] },
  trim: { stock: 'short' },
});

export function needsOf(run: WallRun, system: System, more: Partial<JobSetting> = {}) {
  const layout = layoutRun(run, C);
  const surfaces = captureOf(run, layout).map((s): SettingSurface => ({ id: s.id, kind: s.kind, name: s.name, areaMm2: s.areaMm2, tile: s.tile as SettingSurface['tile'], placed: s.placed, onSheets: false, trimMm: s.trimMm ?? 0 }));
  return settingNeeds(surfaces, [runPlace(run, layout, null, null)], { ...setting(run.id), ...more }, system);
}

export function wallFigures(run: WallRun, system: System) {
  const layout = layoutRun(run, C);
  const frames = foldRun(run, runSurfaces(run));
  return {
    ...everything(run, system),
    edges: runEdges(run),
    trim: trimText(run, layout, system),
    place: runPlace(run, layout, null, null),
    needs: needsOf(run, system).map((n) => [n.item, n.on ?? '', n.qty, n.need, n.length ?? 0]),
    camera: hash(cameraPresets(frames)),
    upper: hash(Array.from(upperWall(frames).positions)),
  };
}

const bench = (r: WallRun, i: number, system: System): WallRun =>
  onPanel(r, i, (p) => ({ ...p, bench: { on: true, side: 'left', offset: 0, height: system === 'metric' ? 450 : 18 * 25.4, depth: system === 'metric' ? 300 : 12 * 25.4 } }));

export const wallCases = (system: System): [string, WallRun][] => [
  ...cases(system),
  ...bandRuns(system),
  ['bench', bench(preset('shower', system), 1, system)],
  ['bench, band and niche', bench(banded(fitted(system), system), 0, system)],
  ['outside corner, unequal heights', preset('shower', system, (r) => onPanel(onPanel(r, 0, (p) => ({ ...p, corner: 'outside' })), 1, (p) => ({ ...p, height: 1300 })))],
];
