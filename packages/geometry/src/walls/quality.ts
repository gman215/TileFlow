/**
 * 025 — is this wall run's layout good, and why does it waste what it does?
 *
 * The floor's check (023, `cuts/quality.ts`) read for a run: each panel's
 * layout against its own surface, with places named the way a tiler names
 * them on a wall — the top or bottom row, a corner between two walls, an end
 * of the run, round the niche. Every figure comes from the laid run
 * (Constitution I); the client only words it.
 */

import type { LayoutResult, Polygon, RunLayout, WallFeatureKind, WallRun } from '../types';
import { tileFaceArea } from '../types';
import { cutPieces } from '../cuts';
import { measureCut, SLIVER_FRACTION } from '../cuts/quality';
import { coursesOf } from './layout';
import { runSurfaces, type PanelSurface, type RunSurfaces } from './surface';
import { runWarnings, type RunWarning } from './warnings';

/** Within half a millimetre is the full side — the cut list's tolerance (012). */
const LEN_TOL = 0.5;
/** A piece this close to a wall edge or a feature outline is cut there, mm. */
const EDGE = 1;

/** Where a cut falls on a run. `panel` is the wall's index in the run (0-based). */
export type RunSpot =
  | { kind: 'top' | 'bottom'; panel: number }
  /** At the corner between wall `corner` and wall `corner + 1`, on wall `panel` */
  | { kind: 'corner'; panel: number; corner: number; type: 'inside' | 'outside' }
  /** At the open left end of the first wall or right end of the last */
  | { kind: 'end'; panel: number; side: 'left' | 'right' }
  | { kind: 'feature'; panel: number; featureId: string; feature: WallFeatureKind }
  /** Inside the wall, not at an edge (a pattern's own cut) */
  | { kind: 'field'; panel: number };

/** The cut row at the top or bottom of the walls: its height and the wall it is narrowest on. */
export interface RunRow {
  mm: number;
  panel: number;
  thin: boolean;
}

export interface RunCorner {
  /** Between wall `index` and wall `index + 1` */
  index: number;
  type: 'inside' | 'outside';
  continuity: 'wrap' | 'restart';
  /** Narrowest cut on each side of the corner, mm; null where only full tiles meet it */
  left: number | null;
  right: number | null;
  thin: boolean;
}

/** Why the waste is what it is: the biggest cause of lost tile, with the numbers behind it. */
export type WasteCause =
  | {
      kind: 'sides';
      /** Share of the lost tile area, 0–1 */
      share: number;
      /** The walls whose ends lose most: width and how many tiles span it */
      walls: { panel: number; width: number; tilesAcross: number }[];
      /** The tile's width along the wall, mm */
      tileWidth: number;
      /** Some corner restarts the pattern */
      restart: boolean;
    }
  | {
      kind: 'rows';
      share: number;
      /** Narrowest cut row at the top and the bottom, mm; null = full tiles */
      top: number | null;
      bottom: number | null;
      /** The tallest wall, mm */
      wallHeight: number;
      /** The tile's height up the wall (a row's pitch less the joint), mm */
      tileHeight: number;
      /** The run has a ledger (start height) */
      ledger: boolean;
    }
  | {
      kind: 'features';
      share: number;
      features: { id: string; kind: WallFeatureKind; panel: number }[];
    };

export interface RunQuality {
  wastePct: number;
  fullCount: number;
  cutCount: number;
  smallestCut: { mm: number; at: RunSpot } | null;
  thin: { count: number; smallestMm: number; at: RunSpot[] };
  /** Null for patterns with no level rows (herringbone, 45° diagonal, hexagon) */
  rows: { top: RunRow | null; bottom: RunRow | null; tileHeight: number } | null;
  corners: RunCorner[];
  /** 014's advice: a niche just off the joints, a sliver under the ledger */
  warnings: RunWarning[];
  waste: {
    /** Lost tile area, mm² — Σ (tile face − laid area) over cut tiles */
    lost: number;
    parts: { sides: number; rows: number; features: number; other: number };
    /** The biggest cause, and the second when it is at least a fifth of the loss */
    causes: WasteCause[];
  };
}

type Box = { minX: number; maxX: number; minY: number; maxY: number };

function bbox(polys: Polygon[]): Box {
  let b: Box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const p of polys) {
    for (const v of p.vertices) {
      b = { minX: Math.min(b.minX, v.x), maxX: Math.max(b.maxX, v.x), minY: Math.min(b.minY, v.y), maxY: Math.max(b.maxY, v.y) };
    }
  }
  return b;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** The first feature whose outline a piece touches (a vertex within `EDGE` of it). */
function touchedFeature(polys: Polygon[], features: { id: string; polygon: Polygon }[]): string | null {
  for (const f of features) {
    const fv = f.polygon.vertices;
    for (const poly of polys) {
      for (const p of poly.vertices) {
        for (let i = 0; i < fv.length; i++) {
          const a = fv[i];
          const b = fv[(i + 1) % fv.length];
          if (segDist(p.x, p.y, a.x, a.y, b.x, b.y) <= EDGE) return f.id;
        }
      }
    }
  }
  return null;
}

/** Which edges of its wall a piece was cut at, read off its box against the uncut tile's. */
function cutEdges(pb: Box, ob: Box, s: PanelSurface) {
  return {
    left: pb.minX > ob.minX + LEN_TOL && pb.minX <= EDGE,
    right: pb.maxX < ob.maxX - LEN_TOL && pb.maxX >= s.width - EDGE,
    top: pb.minY > ob.minY + LEN_TOL && pb.minY <= EDGE,
    bottom: pb.maxY < ob.maxY - LEN_TOL && pb.maxY >= s.height - EDGE,
  };
}

interface Ctx {
  run: WallRun;
  surfaces: RunSurfaces;
  /** Features cut round on each panel (drilled ones are left in the tile) */
  cutFeatures: Map<number, { id: string; polygon: Polygon }[]>;
}

function sideSpot(ctx: Ctx, panel: number, side: 'left' | 'right'): RunSpot {
  const n = ctx.surfaces.panels.length;
  const corner = side === 'left' ? panel - 1 : panel;
  if (corner < 0 || corner >= n - 1) return { kind: 'end', panel, side };
  const p = ctx.run.panels[ctx.surfaces.panels[corner].index];
  return { kind: 'corner', panel, corner, type: p?.corner ?? 'inside' };
}

function featureSpot(ctx: Ctx, panel: number, id: string): RunSpot {
  const stored = ctx.run.panels[ctx.surfaces.panels[panel].index];
  const f = stored?.features.find((q) => q.id === id);
  return { kind: 'feature', panel, featureId: id, feature: f?.kind ?? 'cut-out' };
}

/** Where one cut piece falls: the edge its narrowest cut is at, else a feature it is cut round. */
function spotOf(ctx: Ctx, panel: number, poly: Polygon, original: Polygon): RunSpot {
  const s = ctx.surfaces.panels[panel];
  const pb = bbox([poly]);
  const ob = bbox([original]);
  const e = cutEdges(pb, ob, s);
  const wRatio = (pb.maxX - pb.minX) / Math.max(1e-9, ob.maxX - ob.minX);
  const hRatio = (pb.maxY - pb.minY) / Math.max(1e-9, ob.maxY - ob.minY);
  const across: RunSpot | null = e.left ? sideSpot(ctx, panel, 'left') : e.right ? sideSpot(ctx, panel, 'right') : null;
  const up: RunSpot | null = e.top ? { kind: 'top', panel } : e.bottom ? { kind: 'bottom', panel } : null;
  if (across && up) return wRatio <= hRatio ? across : up;
  if (across || up) return (across ?? up)!;
  const f = touchedFeature([poly], ctx.cutFeatures.get(panel) ?? []);
  return f ? featureSpot(ctx, panel, f) : { kind: 'field', panel };
}

const spotKey = (s: RunSpot) =>
  s.kind === 'corner' ? `c${s.corner}:${s.panel}` : s.kind === 'feature' ? `f${s.featureId}` : s.kind === 'end' ? `e${s.side}` : `${s.kind}${s.panel}`;

/** Axis-aligned tile: every edge runs along x or y. */
function square(poly: Polygon): boolean {
  const v = poly.vertices;
  return v.every((p, i) => {
    const q = v[(i + 1) % v.length];
    return Math.abs(q.x - p.x) <= 1e-6 || Math.abs(q.y - p.y) <= 1e-6;
  });
}

/**
 * Read a laid run. `surfaces` must be the run's own (`runSurfaces(run)`); the
 * run is the resolved one the layout was made from.
 */
export function runQuality(run: WallRun, layout: RunLayout, surfaces: RunSurfaces = runSurfaces(run)): RunQuality {
  const tile = run.tileConfig;
  const A = tileFaceArea(tile);
  const drilled = new Set(layout.holes.map((h) => h.featureId));
  const ctx: Ctx = { run, surfaces, cutFeatures: new Map() };
  surfaces.panels.forEach((s, i) => ctx.cutFeatures.set(i, s.features.filter((f) => !drilled.has(f.id))));
  const courses = coursesOf(tile);
  const rowTile = 'reason' in courses ? 0 : courses.bottom;

  let smallestCut: RunQuality['smallestCut'] = null;
  const thinSpots: { mm: number; at: RunSpot }[] = [];
  let thinCount = 0;
  let top: RunRow | null = null;
  let bottom: RunRow | null = null;
  const n = surfaces.panels.length;
  /** Narrowest cut at each panel's left and right edges */
  const edgeCut: { left: number | null; right: number | null }[] = surfaces.panels.map(() => ({ left: null, right: null }));
  // Lost area by cause
  const sideLoss = surfaces.panels.map(() => 0);
  let rowLoss = 0;
  let otherLoss = 0;
  const featureLoss = new Map<string, { panel: number; mm2: number }>();
  let lost = 0;

  const min = (a: number | null, b: number) => (a === null ? b : Math.min(a, b));

  layout.panels.forEach((entry) => {
    const panel = surfaces.panels.findIndex((s) => s.panelId === entry.panelId);
    if (panel < 0) return;
    const s = surfaces.panels[panel];
    const result: LayoutResult = entry.result;
    const tiles = new Map(result.tiles.map((t) => [t.id, t]));

    // ── Cuts: the narrowest, the thin ones and where ──
    for (const piece of cutPieces(result, tile)) {
      const cut = measureCut(piece, tile);
      if (!cut) continue;
      const t = tiles.get(piece.tileId);
      if (!t) continue;
      const poly = t.pieces?.[piece.piece] ?? t.clipped;
      const at = spotOf(ctx, panel, poly, t.original);
      if (!smallestCut || cut.mm < smallestCut.mm) smallestCut = { mm: cut.mm, at };
      if (cut.thin) {
        thinCount++;
        const seen = thinSpots.find((q) => spotKey(q.at) === spotKey(at));
        if (seen) seen.mm = Math.min(seen.mm, cut.mm);
        else thinSpots.push({ mm: cut.mm, at });
      }
    }

    // ── Rows, corners and the lost area, tile by tile ──
    for (const t of result.tiles) {
      if (t.isFull || t.isOutside) continue;
      const polys = t.pieces?.length ? t.pieces : [t.clipped];
      if (polys.every((p) => p.vertices.length < 3)) continue;
      const ob = bbox([t.original]);
      const cb = bbox(polys.filter((p) => p.vertices.length >= 3));
      const e = cutEdges(cb, ob, s);
      const W = ob.maxX - ob.minX;
      const H = ob.maxY - ob.minY;
      const w = cb.maxX - cb.minX;
      const h = cb.maxY - cb.minY;
      if (rowTile > 0 && square(t.original)) {
        if (e.top && (!top || h < top.mm)) top = { mm: h, panel, thin: false };
        if (e.bottom && (!bottom || h < bottom.mm)) bottom = { mm: h, panel, thin: false };
      }
      if (e.left) edgeCut[panel].left = min(edgeCut[panel].left, w);
      if (e.right) edgeCut[panel].right = min(edgeCut[panel].right, w);

      const loss = Math.max(0, A - t.clippedArea);
      lost += loss;
      const feature = touchedFeature(polys, ctx.cutFeatures.get(panel) ?? []);
      const toFeature = (mm2: number) => {
        if (!feature) {
          otherLoss += mm2;
          return;
        }
        const cur = featureLoss.get(feature) ?? { panel, mm2: 0 };
        cur.mm2 += mm2;
        featureLoss.set(feature, cur);
      };
      if (square(t.original)) {
        // The clipped box inside the tile splits the loss exactly: up the
        // wall, along it, and what a notch takes out of the box.
        const up = Math.max(0, (H - h) * W);
        const along = Math.max(0, (W - w) * h);
        const inner = Math.max(0, loss - up - along);
        if (e.top || e.bottom) rowLoss += up;
        else toFeature(up);
        if (e.left || e.right) sideLoss[panel] += along;
        else toFeature(along);
        toFeature(inner);
      } else {
        // A turned tile (diagonal, herringbone): by the edges it was cut at.
        const cats = [e.top || e.bottom, e.left || e.right].filter(Boolean).length;
        if (cats === 0) toFeature(loss);
        else {
          if (e.top || e.bottom) rowLoss += loss / cats;
          if (e.left || e.right) sideLoss[panel] += loss / cats;
        }
      }
    }
  });
  thinSpots.sort((a, b) => a.mm - b.mm);

  if (top) (top as RunRow).thin = (top as RunRow).mm < SLIVER_FRACTION * rowTile;
  if (bottom) (bottom as RunRow).thin = (bottom as RunRow).mm < SLIVER_FRACTION * rowTile;

  const corners: RunCorner[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p = run.panels[surfaces.panels[i].index];
    const left = edgeCut[i].right;
    const right = edgeCut[i + 1].left;
    const limit = SLIVER_FRACTION * tile.width;
    corners.push({
      index: i,
      type: p?.corner ?? 'inside',
      continuity: p?.continuity ?? 'wrap',
      left,
      right,
      thin: (left !== null && left < limit) || (right !== null && right < limit),
    });
  }

  // ── Why the waste ──
  const sides = sideLoss.reduce((a, b) => a + b, 0);
  const features = [...featureLoss.values()].reduce((a, b) => a + b.mm2, 0);
  const causes: WasteCause[] = [];
  if (lost > 1) {
    const g = tile.grout;
    const H = Math.max(...surfaces.panels.map((p) => p.height));
    const ranked: WasteCause[] = [];
    if (sides > 0) {
      const maxSide = Math.max(...sideLoss);
      const walls = sideLoss
        .map((mm2, panel) => ({ panel, mm2 }))
        .filter((w) => w.mm2 >= 0.5 * maxSide && w.mm2 > 0)
        .sort((a, b) => b.mm2 - a.mm2 || a.panel - b.panel)
        .slice(0, 3)
        .sort((a, b) => a.panel - b.panel)
        .map((w) => {
          const width = surfaces.panels[w.panel].width;
          return { panel: w.panel, width, tilesAcross: (width + g) / (tile.width + g) };
        });
      ranked.push({
        kind: 'sides',
        share: sides / lost,
        walls,
        tileWidth: tile.width,
        restart: run.panels.some((p, i) => i < run.panels.length - 1 && p.continuity === 'restart'),
      });
    }
    if (rowLoss > 0) {
      ranked.push({
        kind: 'rows',
        share: rowLoss / lost,
        top: (top as RunRow | null)?.mm ?? null,
        bottom: (bottom as RunRow | null)?.mm ?? null,
        wallHeight: H,
        tileHeight: rowTile || tile.height,
        ledger: Boolean(layout.ledger),
      });
    }
    if (features > 0) {
      ranked.push({
        kind: 'features',
        share: features / lost,
        features: [...featureLoss.entries()]
          .sort((a, b) => b[1].mm2 - a[1].mm2)
          .map(([id, v]) => {
            const spot = featureSpot(ctx, v.panel, id) as Extract<RunSpot, { kind: 'feature' }>;
            return { id, kind: spot.feature, panel: v.panel };
          }),
      });
    }
    ranked.sort((a, b) => b.share - a.share);
    if (ranked[0]) causes.push(ranked[0]);
    if (ranked[1] && ranked[1].share >= 0.2) causes.push(ranked[1]);
  }

  return {
    wastePct: layout.total.wastePercentage,
    fullCount: layout.total.fullTileCount,
    cutCount: layout.total.cutTileCount,
    smallestCut,
    thin: { count: thinCount, smallestMm: thinSpots[0]?.mm ?? 0, at: thinSpots.map((q) => q.at) },
    rows: rowTile > 0 ? { top, bottom, tileHeight: rowTile } : null,
    corners,
    warnings: runWarnings(run, layout, surfaces),
    waste: { lost, parts: { sides, rows: rowLoss, features, other: otherLoss }, causes },
  };
}
