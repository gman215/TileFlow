/**
 * Cut list and set-out for a wall run (014 AC-6.2, AC-6.3).
 *
 * The floor's own readers, per panel: `cutPieces` for each panel's layout,
 * tagged with the panel, then grouped across the run — the same size on two
 * walls is one cut made twice, which is how an installer batches them at the
 * saw. Drilled holes are a different job (a hole saw, not a wet saw) and are
 * listed apart.
 */

import type { RunHole, RunLayout, TileConfig, WallRun } from '../types';
import { groupCuts, type CutGroup, type CutPiece } from '../cuts';
import { wallCutPieces } from './slant';
import { nicheCuts, type NicheCutList } from './niche';
import { benchCuts, type BenchCutList } from './bench';
import { capCuts } from './cap';
import { runSurfaces, type RunSurfaces } from './surface';

export type RunCutPiece = CutPiece & { panelId: string };

export interface RunHoleRow extends RunHole {
  /** "Hole 1", "Hole 2", … in panel order — not H1, which reads as cut letter H */
  label: string;
}

/** 038 — a cut in the band, with the wall it is on. */
export type BandCutGroup = Omit<CutGroup, 'pieces'> & { pieces: RunCutPiece[] };

export interface RunCutList {
  pieces: RunCutPiece[];
  groups: (Omit<CutGroup, 'pieces'> & { pieces: RunCutPiece[] })[];
  holes: RunHoleRow[];
  /** 032 — each niche's inside, lettered on from one another ("nA", "nB" …); empty without any */
  niches: NicheCutList[];
  /** 038 — the band's cuts, "b1", "b2" …; empty without a band */
  band: BandCutGroup[];
  /** 039 — the benches' cuts, "s1", "s2" …, a list for each tile they are in; empty without a bench */
  bench: BenchCutList[];
  /** 043 — the caps' cuts, "t1", "t2" …, likewise; absent without a cap */
  caps?: BenchCutList[];
}

/** Every cut piece in the run, grouped to `stepMM`, and the drilled holes. */
export function runCutList(layout: RunLayout, tile: TileConfig, stepMM: number): RunCutList {
  const pieces: RunCutPiece[] = layout.panels.flatMap((p) =>
    wallCutPieces(p.result, tile, p.slopes).map((piece) => ({ ...piece, panelId: p.panelId }))
  );
  const groups = groupCuts(pieces, stepMM) as RunCutList['groups'];
  const order = new Map(layout.panels.map((p, i) => [p.panelId, i]));
  const holes = [...layout.holes]
    .sort((a, b) => (order.get(a.panelId) ?? 0) - (order.get(b.panelId) ?? 0))
    .map((h, i) => ({ ...h, label: `Hole ${i + 1}` }));
  return { pieces, groups, holes, niches: nicheCuts(layout, stepMM), band: bandCuts(layout, stepMM), bench: benchCuts(layout, stepMM), ...(layout.caps ? { caps: capCuts(layout, stepMM) } : {}) };
}

/** The band's cuts over all the walls: a size is one cut however many walls want it. */
export function bandCuts(layout: Pick<RunLayout, 'band' | 'panels'>, stepMM: number): BandCutGroup[] {
  const b = layout.band;
  if (!b) return [];
  const pieces: RunCutPiece[] = b.panels.flatMap((p) => wallCutPieces(p.result, b.tileConfig, layout.panels.find((q) => q.panelId === p.panelId)?.slopes).map((piece) => ({ ...piece, panelId: p.panelId })));
  return (groupCuts(pieces, stepMM) as BandCutGroup[]).map((g, i) => ({ ...g, label: `b${i + 1}` }));
}

export interface PlumbLine {
  panelId: string;
  /** Along the unfolded run, mm */
  x: number;
  /** From the panel's left and right edges, mm */
  fromLeft: number;
  fromRight: number;
  /** True on the centre of a real vertical joint; false for herringbone and hexagon (a point line) */
  onJoint: boolean;
}

export interface RunSetOut {
  /** The ledger height, when the run has one */
  ledger?: number;
  plumbs: PlumbLine[];
}

/** Patterns with no straight joint: the plumb goes through the set-out point instead. */
const NO_JOINTS = new Set(['herringbone', 'hexagon', 'chevron']);

/**
 * One plumb line per panel, on the vertical joint nearest the panel's centre
 * that no tile crosses (else the nearest joint) — 012's start-line rule, but
 * only among joints *inside* the wall. 012's floor picker also weighs joints
 * past the outline, where no tile crosses anything; on a narrow wall in an
 * offset bond (no joint unbroken) that put the line off the wall.
 */
export function runSetOut(run: WallRun, layout: RunLayout, surfaces: RunSurfaces = runSurfaces(run)): RunSetOut {
  const g = run.tileConfig.grout;
  const plumbs: PlumbLine[] = [];
  for (const entry of layout.panels) {
    const s = surfaces.panels.find((p) => p.panelId === entry.panelId);
    if (!s) continue;
    const mid = s.width / 2;
    const tiles = entry.result.tiles.filter((t) => !t.isOutside);
    let x = mid;
    let onJoint = false;
    if (!NO_JOINTS.has(run.tileConfig.pattern) && tiles.length) {
      // Joint centres from the tiles' upright edges (a 45° diagonal has none and keeps the centre).
      const cand = new Set<number>();
      for (const t of tiles) {
        const v = t.original.vertices;
        v.forEach((a, i) => {
          const b = v[(i + 1) % v.length];
          if (Math.abs(a.x - b.x) > 1e-6) return;
          const right = a.x > v.reduce((sum, q) => sum + q.x, 0) / v.length;
          const c = a.x + (right ? g / 2 : -g / 2);
          // Inside the wall, clear of its edges by a grout width.
          if (c > g && c < s.width - g) cand.add(Math.round(c * 1000) / 1000);
        });
      }
      const crosses = (c: number) =>
        tiles.some((t) => {
          const xs = t.original.vertices.map((q) => q.x);
          return Math.min(...xs) < c - 0.5 && Math.max(...xs) > c + 0.5;
        });
      const byNear = [...cand].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
      const pick = byNear.find((c) => !crosses(c)) ?? byNear[0];
      if (pick !== undefined) {
        x = pick;
        onJoint = true;
      }
    }
    plumbs.push({ panelId: entry.panelId, x: s.x0 + x, fromLeft: x, fromRight: s.width - x, onJoint });
  }
  return { ...(layout.ledger ? { ledger: layout.ledger.height } : {}), plumbs };
}
