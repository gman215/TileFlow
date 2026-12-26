/**
 * Advice on a laid run that never blocks it (014 AC-2.4, AC-3.3): a niche
 * that misses the joints by a little, and a sliver under the ledger. Each
 * comes with the one-click fix the panel offers. Numbers stay numbers; the
 * client words them in the user's units.
 */

import type { RunLayout, TileConfig, WallFeature, WallRun } from '../types';
import { basketweaveBlock } from '../patterns';
import { nicheAbove } from './band';
import { coursesOf } from './layout';
import { runSurfaces, type RunSurfaces } from './surface';
import { underTop } from './top';
import { rectToPolygon } from '../utils/math';

/** A niche edge this close to a joint (as a fraction of the pitch) is "almost on it" */
const NEAR = 0.25;
/** Closer than this is on the joint already, mm */
const ON = 0.5;

export type RunWarning =
  | {
      kind: 'niche-off-joint';
      panelId: string;
      featureId: string;
      /** Where the niche goes to sit on the joints, panel elevation coordinates */
      to: Pick<WallFeature, 'x' | 'y' | 'width' | 'height'>;
      /** Set when its width had to change to land both sides */
      widthChanged?: { from: number; to: number };
    }
  | {
      kind: 'bottom-sliver';
      panelId: string;
      /** Cut height of the course under the ledger, mm */
      bottomCourse: number;
      /** The nearest start height whose bottom course is half a tile or more */
      suggested: number;
    };

/**
 * Vertical joints run unbroken up the wall only in grid, checkerboard and
 * basketweave (at its blocks); an offset bond staggers them every course, so a
 * niche's sides can only meet joints on some rows — not offered.
 */
function columnPitch(tile: TileConfig): number | null {
  if (tile.pattern === 'grid' || tile.pattern === 'checkerboard') return tile.width + tile.grout;
  if (tile.pattern === 'basketweave') return basketweaveBlock(tile).B;
  return null;
}

/** The lattice value nearest v: phase + k·pitch */
const nearest = (v: number, phase: number, pitch: number) => phase + pitch * Math.round((v - phase) / pitch);
const off = (v: number, phase: number, pitch: number) => Math.abs(v - nearest(v, phase, pitch));

/**
 * Where a niche should move so its left side and bottom sit on joint centre
 * lines, or null when it is on them already, too far off to be a near miss,
 * or the pattern has no joints to meet. The width is kept unless the right
 * side would then miss by more than a quarter tile, when it becomes a whole
 * number of tiles (joint to joint).
 */
export function nicheSnap(
  run: WallRun,
  layout: RunLayout,
  featureId: string,
  surfaces: RunSurfaces = runSurfaces(run)
): Extract<RunWarning, { kind: 'niche-off-joint' }> | null {
  const tile = run.tileConfig;
  const courses = coursesOf(tile);
  if ('reason' in courses) return null;
  const index = run.panels.findIndex((p) => p.features.some((f) => f.id === featureId));
  if (index < 0) return null;
  const panel = run.panels[index];
  const f = panel.features.find((q) => q.id === featureId)!;
  if (f.kind !== 'niche') return null;
  const entry = layout.panels.find((p) => p.panelId === panel.id);
  const surface = surfaces.panels.find((p) => p.panelId === panel.id);
  if (!entry || !surface || !surface.features.some((q) => q.id === featureId)) return null;

  const g = tile.grout;
  const H = surfaces.height;
  // Joint centre lines in panel elevation coordinates. In run engine space a
  // course's bottom edge is at F.y + offY + bottom (+ k·pitch), its joint g/2
  // below that; elevation y = H − engine y, and the panel's left is at x0.
  // Above the band (038) the courses start again.
  const offsetY = (entry.above && layout.band && nicheAbove(layout.band, f) ? entry.above : entry.offset).y;
  const rowPhase = H - (entry.setOut.y + offsetY + courses.bottom + g / 2);
  const colP = columnPitch(tile);
  // The lattice-origin tile's left edge is F.x + offX; its joint is g/2 left.
  const colPhase = colP === null ? 0 : entry.setOut.x + entry.offset.x - g / 2 - entry.x0;

  const dBottom = off(f.y, rowPhase, courses.pitch);
  const dLeft = colP === null ? 0 : off(f.x, colPhase, colP);
  const dRight = colP === null ? 0 : off(f.x + f.width, colPhase, colP);
  const near = (d: number, pitch: number) => d > ON && d < NEAR * pitch;
  const nearAny = near(dBottom, courses.pitch) || (colP !== null && (near(dLeft, colP) || near(dRight, colP)));
  if (!nearAny) return null;

  const y = nearest(f.y, rowPhase, courses.pitch);
  let x = f.x;
  let width = f.width;
  let widthChanged: { from: number; to: number } | undefined;
  if (colP !== null) {
    x = nearest(f.x, colPhase, colP);
    if (off(x + width, colPhase, colP) > NEAR * colP) {
      width = Math.max(colP, colP * Math.round(width / colP));
      widthChanged = { from: f.width, to: width };
    }
  }
  // 043 — not through a sloped top.
  if (!underTop(surface, rectToPolygon(x, y, width, f.height))) return null;
  return { kind: 'niche-off-joint', panelId: panel.id, featureId, to: { x, y, width, height: f.height }, ...(widthChanged ? { widthChanged } : {}) };
}

/**
 * The start height nearest `s` whose bottom course is half a tile or more:
 * either lower the ledger until the bottom course is a full tile (or the
 * ledger reaches the floor), or raise it until the sliver grows to half.
 */
function betterStart(s: number, sliver: number, bottom: number): number {
  const down = s - sliver;
  const up = s + (bottom / 2 - sliver);
  return s - down <= up - s ? down : up;
}

/** Every warning for a laid run, in panel order. */
export function runWarnings(run: WallRun, layout: RunLayout, surfaces: RunSurfaces = runSurfaces(run)): RunWarning[] {
  const out: RunWarning[] = [];
  const courses = coursesOf(run.tileConfig);
  if (layout.ledger && !('reason' in courses)) {
    const bc = layout.ledger.bottomCourse;
    if (bc > 0 && bc < courses.bottom / 3) {
      out.push({
        kind: 'bottom-sliver',
        panelId: run.panels[0].id,
        bottomCourse: bc,
        suggested: betterStart(layout.ledger.height, bc, courses.bottom),
      });
    }
  }
  for (const p of run.panels) {
    for (const f of p.features) {
      const w = nicheSnap(run, layout, f.id, surfaces);
      if (w) out.push(w);
    }
  }
  return out;
}
