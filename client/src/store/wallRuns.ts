import type { BenchLayout, NicheInterior, OptimizationWeights, RunLayout, TileConfig, WallBand, WallBench, WallFeature, WallFeatureKind, WallPanel, WallRun } from '@tileflow/geometry';
import { lowestOver, spanAbove, bandHeight, bandHeights, bandStart, DEFAULT_NICHE_DEPTH, MAX_BAND_ROWS, MM_PER_INCH, newId } from '@tileflow/geometry';

/**
 * Wall runs (014): presets and pure edits. The store calls these and owns
 * history; nothing here touches state.
 */

export type RunPresetId = 'shower' | 'tub' | 'backsplash' | 'single';

export const RUN_PRESETS: { id: RunPresetId; name: string; blurb: string }[] = [
  { id: 'shower', name: 'Shower', blurb: '3 walls to the ceiling' },
  { id: 'tub', name: 'Tub surround', blurb: '3 walls above the tub' },
  { id: 'backsplash', name: 'Backsplash', blurb: '1 wall, counter to cabinets' },
  { id: 'single', name: 'Single wall', blurb: 'One full-height wall' },
];

/** Most runs a project holds (AC-1.4); the server enforces the same. */
export const MAX_RUNS = 20;
export const MAX_PANELS = 8;

type System = 'imperial' | 'metric';
const IN = MM_PER_INCH;
/** Lengths as [inches, mm], so both systems open on round numbers (as 010's examples do). */
const L = (system: System, inches: number, mm: number) => (system === 'metric' ? mm : inches * IN);

function panel(width: number, height: number, corner?: WallPanel['corner']): WallPanel {
  return { id: newId('p'), width, height, features: [], ...(corner ? { corner } : {}) };
}

export function buildRun(
  preset: RunPresetId,
  system: System,
  weights: OptimizationWeights,
  name: string
): WallRun {
  const m = (inches: number, mm: number) => L(system, inches, mm);
  // Wall tile defaults: 12 × 24 in ⅓ offset (the 33 % rule, 013) for wet
  // walls; 3 × 6 in subway in ½ offset for a backsplash.
  const big: TileConfig = { width: m(24, 600), height: m(12, 300), grout: m(1 / 16, 2), pattern: 'offset-1/3' };
  const subway: TileConfig = { width: m(6, 150), height: m(3, 75), grout: m(1 / 16, 2), pattern: 'offset-1/2' };
  const base = { id: newId('run'), name, alignment: 'center-tile' as const, weights: { ...weights } };
  switch (preset) {
    case 'shower':
      return {
        ...base,
        tileConfig: big,
        panels: [panel(m(36, 900), m(96, 2400), 'inside'), panel(m(60, 1500), m(96, 2400), 'inside'), panel(m(36, 900), m(96, 2400))],
      };
    case 'tub':
      return {
        ...base,
        tileConfig: big,
        panels: [panel(m(30, 750), m(72, 1800), 'inside'), panel(m(60, 1500), m(72, 1800), 'inside'), panel(m(30, 750), m(72, 1800))],
      };
    case 'backsplash':
      return { ...base, tileConfig: subway, panels: [panel(m(96, 2400), m(18, 450))] };
    case 'single':
      return { ...base, tileConfig: big, panels: [panel(m(96, 2400), m(96, 2400))] };
  }
}

/** "Shower", then "Shower 2", … — the next free name for a preset. */
export function nextRunName(runs: WallRun[], base: string): string {
  const names = new Set(runs.map((r) => r.name));
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
}

/**
 * A new feature of a typical size (AC-2.1), centred across the panel at a
 * typical height, lowered if the panel is short. It may still not fit; the
 * layout then flags it rather than refusing to add it, so the user sees it.
 */
export function defaultFeature(kind: WallFeatureKind, p: WallPanel, system: System): WallFeature {
  const m = (inches: number, mm: number) => L(system, inches, mm);
  const size: Record<WallFeatureKind, { w: number; h: number; y: number; round?: boolean }> = {
    valve: { w: m(7, 180), h: m(7, 180), y: m(44.5, 1130), round: true },
    outlet: { w: m(2, 50), h: m(4, 100), y: m(6, 150) },
    niche: { w: m(12, 300), h: m(24, 600), y: m(48, 1200) },
    window: { w: m(24, 600), h: m(36, 900), y: m(48, 1200) },
    'cut-out': { w: m(12, 300), h: m(12, 300), y: m(12, 300) },
  };
  const s = size[kind];
  // 043 — under a slope, where the wall is lowest over it.
  const x = Math.max(0, (p.width - s.w) / 2);
  const y = Math.max(0, Math.min(s.y, lowestOver(p, x, x + s.w) - s.h - m(2, 50)));
  return {
    id: newId('f'),
    kind,
    x,
    y,
    width: s.w,
    height: s.h,
    ...(s.round ? { round: true } : {}),
    // 032 — a new niche is tiled inside, a 2×4 stud deep.
    ...(kind === 'niche' ? { interior: { tiled: true, depth: m(3.5, 90) } } : {}),
  };
}

/** 032 — a niche's inside with a change made to it; one saved before 032 starts out not tiled. */
export function withInterior(f: WallFeature, patch: Partial<NicheInterior>): NicheInterior {
  const next: NicheInterior = { ...(f.interior ?? { tiled: false, depth: DEFAULT_NICHE_DEPTH }), ...patch };
  if (!(next.depth > 0)) next.depth = f.interior?.depth ?? DEFAULT_NICHE_DEPTH;
  // Absent, not undefined: what is saved is what is compared and laid.
  if (!next.tile) delete next.tile;
  if (!next.shelves?.length) delete next.shelves;
  if (next.shelfThickness === undefined) delete next.shelfThickness;
  return next;
}

/** 038 — a new band's colour, for a tile that has none yet: off-white on an off-white wall would not show. */
export const BAND_COLOUR = '#5B6B73';

/** 038 — a run's first band: one 3 × 12 in row on the joint nearest 48 in up (half way up a low wall), clear of niches where it can be. */
export function newBand(run: WallRun, layout: RunLayout | undefined, system: System): WallBand {
  const tile: TileConfig = { width: L(system, 12, 300), height: L(system, 3, 75), grout: run.tileConfig.grout, pattern: 'grid' };
  const spec = { rows: 1, tile };
  const H = Math.max(...run.panels.map((p) => p.height));
  const want = H < L(system, 60, 1500) ? (H - bandHeight(spec)) / 2 : L(system, 48, 1200);
  return { on: true, bottom: bandStart(run, layout, spec, want), ...spec };
}

/** 038 — a run's band with a change made to it; a size or height that is not one is left as it was. */
export function withBand(b: WallBand, patch: Partial<WallBand>): WallBand {
  const next = { ...b, ...patch };
  next.bottom = next.bottom >= 0 ? Math.min(next.bottom, 20_000) : b.bottom;
  next.rows = Math.max(1, Math.min(MAX_BAND_ROWS, Math.round(next.rows) || b.rows));
  if (!(next.tile.width > 0) || !(next.tile.height > 0)) next.tile = b.tile;
  return next;
}

/**
 * 039 — a wall's first bench: all of it, 18 × 15 in, no deeper than the walls it
 * meets. Alone in its run, it stands between two others. Its top goes to a joint
 * of the wall within an inch, so no thin strip is left along it.
 */
export function newBench(run: WallRun, p: WallPanel, system: System, layout?: RunLayout): WallBench {
  const i = run.panels.indexOf(p);
  const beside = [run.panels[i - 1]?.corner !== 'outside' ? run.panels[i - 1] : undefined, p.corner !== 'outside' ? run.panels[i + 1] : undefined];
  const depth = Math.min(L(system, 15, 380), ...beside.flatMap((q) => (q ? [q.width] : [])));
  const low = lowestOver(p);
  // 043 — where a slope comes down low, on the stretch that is high enough to sit under.
  const sit = p.top && low <= L(system, 30, 750) ? spanAbove(p, L(system, 30, 750)) : null;
  if (sit && sit.x1 - sit.x0 >= L(system, 12, 300)) {
    const step = L(system, 1, 10);
    const offset = Math.ceil(sit.x0 / step - 1e-6) * step;
    return { on: true, side: 'left', offset, width: Math.floor((sit.x1 - offset) / step + 1e-6) * step, height: L(system, 18, 450), depth, ...(run.panels.length === 1 ? { against: { left: true, right: true } } : {}) };
  }
  const want = low > L(system, 30, 750) ? L(system, 18, 450) : low / 2;
  const near = (layout ? bandHeights(run, layout, 0) : []).filter((h) => Math.abs(h - want) <= IN && h < low).sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
  const height = near[0] ?? want;
  return { on: true, side: 'left', offset: 0, height, depth, ...(run.panels.length === 1 ? { against: { left: true, right: true } } : {}) };
}

/** 039 — how high a strip a bench leaves along its top edge, on its front or on the wall above, when it is thin (under a third of a tile); else null, mm. */
export function benchStrip(b: Pick<BenchLayout, 'box' | 'slab' | 'lineUp' | 'ownTile'>, tile: Pick<TileConfig, 'height' | 'grout'>): number | null {
  if (b.lineUp === undefined) return null;
  const above = b.lineUp - b.box.height - tile.grout;
  const strip = b.lineUp > b.box.height ? above : b.ownTile ? 0 : b.box.height - (b.slab ?? 0) - b.lineUp;
  return strip > 0.5 && strip < tile.height / 3 ? strip : null;
}

/** 039 — a new slab top's thickness. */
export const slabThickness = (system: System): number => L(system, 0.75, 20);
/** 039 — a bench's width when it stops being its wall's: half of it. */
export const partWidth = (p: Pick<WallPanel, 'width'>, system: System): number => Math.max(L(system, 1, 25), Math.round(p.width / 2 / L(system, 1, 10)) * L(system, 1, 10));

/** 039 — a bench with a change made to it; a size that is not one is left as it was. */
export function withBench(b: WallBench, patch: Partial<WallBench>): WallBench {
  const next = { ...b, ...patch };
  if (!(next.height > 0)) next.height = b.height;
  if (!(next.depth > 0)) next.depth = b.depth;
  if (!(next.offset >= 0)) next.offset = b.offset;
  if (next.width !== undefined && !(next.width > 0)) next.width = b.width;
  if (next.slab !== undefined && !(next.slab >= 1 && next.slab <= 200)) next.slab = b.slab;
  // Absent, not undefined: what is saved is what is compared and laid.
  if (next.width === undefined) delete next.width;
  if (next.slab === undefined) delete next.slab;
  if (!next.tile) delete next.tile;
  if (next.against) {
    const { left, right } = next.against;
    if (left || right) next.against = { ...(left ? { left } : {}), ...(right ? { right } : {}) };
    else delete next.against;
  } else delete next.against;
  return next;
}

export const mapRun = (runs: WallRun[], id: string, fn: (r: WallRun) => WallRun): WallRun[] =>
  runs.map((r) => (r.id === id ? fn(r) : r));

export const mapPanel = (run: WallRun, panelId: string, fn: (p: WallPanel) => WallPanel): WallRun => ({
  ...run,
  panels: run.panels.map((p) => (p.id === panelId ? fn(p) : p)),
});

/** The panel holding a feature, or undefined. */
export const panelOfFeature = (run: WallRun, featureId: string): WallPanel | undefined =>
  run.panels.find((p) => p.features.some((f) => f.id === featureId));

/**
 * Drop an anchor that names something no longer in the run, so a deleted
 * niche does not leave the layout set out from nowhere.
 */
export function pruneAnchor(run: WallRun): WallRun {
  const a = run.anchor;
  if (!a) return run;
  const gone =
    (a.kind === 'panel-centre' && !run.panels.some((p) => p.id === a.panelId)) ||
    ((a.kind === 'feature-centre' || a.kind === 'feature-edge') && !a.featureId.startsWith('plan:') && !panelOfFeature(run, a.featureId));
  if (!gone) return run;
  const { anchor: _drop, ...rest } = run;
  return rest;
}

/** The last panel never has a corner after it. */
export function tidyCorners(run: WallRun): WallRun {
  const n = run.panels.length;
  return {
    ...run,
    panels: run.panels.map((p, i) => {
      if (i < n - 1) return p.corner ? p : { ...p, corner: 'inside' };
      const { corner: _c, continuity: _k, ...rest } = p;
      return rest;
    }),
  };
}
