/**
 * 025 — is this wall run's layout good, and why does it waste what it does?
 *
 * The floor's check (023, `cuts/quality.ts`) read for a run: each panel's
 * layout against its own surface, with places named the way a tiler names
 * them on a wall — the top or bottom row, a corner between two walls, an end
 * of the run, round the niche. Every figure comes from the laid run
 * (Constitution I); the client only words it.
 */

import type { Slope, PlacedTile, AlignmentMode, LayoutResult, OptimizationConfig, Polygon, RunAnchor, RunLayout, TileConfig, WallFeatureKind, WallRun } from '../types';
import { tileFaceArea } from '../types';
import { cutPieces, type CutPiece } from '../cuts';
import { levelHeight } from './top';
import { slantEdges } from './slant';
import { measureCut, SLIVER_FRACTION, PREVIEW_TILE_CAP } from '../cuts/quality';
import { rectToPolygon } from '../utils/math';
import { coursesOf, layoutRun } from './layout';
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
  /** 039 — a bench is cut round like a feature; its id is `bench:` and the panel it is on */
  | { kind: 'feature'; panel: number; featureId: string; feature: WallFeatureKind | 'bench' }
  /** 038 — along the accent band */
  | { kind: 'band'; panel: number }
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
      features: { id: string; kind: WallFeatureKind | 'bench'; panel: number }[];
    }
  | {
      /** 038 — the courses cut to meet the accent band */
      kind: 'band';
      share: number;
      /** The nearest height for it that leaves the course below whole, mm */
      lineUp?: number;
    }
  /** 043 — cut to a sloped top: no set-out saves it */
  | { kind: 'slope'; share: number };

export interface RunQuality {
  wastePct: number;
  fullCount: number;
  cutCount: number;
  smallestCut: { mm: number; at: RunSpot } | null;
  thin: { count: number; smallestMm: number; at: RunSpot[] };
  /** Null for patterns with no level rows (herringbone, 45° diagonal, hexagon) */
  rows: { top: RunRow | null; bottom: RunRow | null; tileHeight: number; /** 043 — no wall has a level stretch of top, so there is no top row */ noTop?: true } | null;
  /** 043 — pieces cut along sloped tops; absent when all are level. Their points are no fault of the set-out: `thin` and `smallestCut` measure them only where a side, the bottom or the band cuts them too. */
  slope?: { count: number };
  corners: RunCorner[];
  /** 014's advice: a niche just off the joints, a sliver under the ledger */
  warnings: RunWarning[];
  waste: {
    /** Lost tile area, mm² — Σ (tile face − laid area) over cut tiles */
    lost: number;
    parts: { sides: number; rows: number; features: number; other: number; /** 038 */ band?: number; /** 043 */ slope?: number };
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
  /** 038 — where the field stops for the band on each panel it is on: the two edges, y down */
  bandEdges: Map<number, { above: number; below: number }>;
}

/** Whether a piece was cut to meet the band: from below, or from above by a pattern that runs on behind it. */
function atBand(ctx: Ctx, panel: number, pb: Box, ob: Box): boolean {
  const e = ctx.bandEdges.get(panel);
  if (!e) return false;
  return (pb.minY > ob.minY + LEN_TOL && Math.abs(pb.minY - e.below) <= EDGE) || (pb.maxY < ob.maxY - LEN_TOL && Math.abs(pb.maxY - e.above) <= EDGE);
}

/**
 * 043 — a tile cut by a sloped top, as if the wall were level there: its box
 * where only a side, the bottom and the band have cut it. What is thin about
 * it is thin all along that side.
 */
function levelBox(ctx: Ctx, panel: number, pb: Box, ob: Box): Box {
  const s = ctx.surfaces.panels[panel];
  const e = cutEdges(pb, ob, s);
  const b = ctx.bandEdges.get(panel);
  const out = { ...ob };
  if (e.left) out.minX = pb.minX;
  if (e.right) out.maxX = pb.maxX;
  if (e.bottom || (b && pb.maxY < ob.maxY - LEN_TOL && Math.abs(pb.maxY - b.above) <= EDGE)) out.maxY = pb.maxY;
  return out;
}

/** A piece's cut as `measureCut` has it; one on a slope by its level box, or null when only the slope cuts it. */
function measureOnWall(ctx: Ctx, panel: number, piece: CutPiece, t: PlacedTile, slopes: Slope[] | undefined, tile: TileConfig): { mm: number; thin: boolean; box?: Polygon } | null {
  const poly = t.pieces?.[piece.piece] ?? t.clipped;
  if (!slantEdges(t, poly, slopes).length) return measureCut(piece, tile);
  if (!square(t.original)) return null;
  const ob = bbox([t.original]);
  const b = levelBox(ctx, panel, bbox([poly]), ob);
  const cuts = [[b.maxX - b.minX, ob.maxX - ob.minX], [b.maxY - b.minY, ob.maxY - ob.minY]].filter(([mm, full]) => mm < full - LEN_TOL);
  if (!cuts.length) return null;
  return { mm: Math.min(...cuts.map((c) => c[0])), thin: cuts.some(([mm, full]) => mm / full < SLIVER_FRACTION), box: rectToPolygon(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY) };
}

function sideSpot(ctx: Ctx, panel: number, side: 'left' | 'right'): RunSpot {
  const n = ctx.surfaces.panels.length;
  const corner = side === 'left' ? panel - 1 : panel;
  if (corner < 0 || corner >= n - 1) return { kind: 'end', panel, side };
  const p = ctx.run.panels[ctx.surfaces.panels[corner].index];
  return { kind: 'corner', panel, corner, type: p?.corner ?? 'inside' };
}

const BENCH = 'bench:';

function featureSpot(ctx: Ctx, panel: number, id: string): RunSpot {
  if (id.startsWith(BENCH)) return { kind: 'feature', panel, featureId: id, feature: 'bench' };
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
  const up: RunSpot | null = e.top ? { kind: 'top', panel } : e.bottom ? { kind: 'bottom', panel } : atBand(ctx, panel, pb, ob) ? { kind: 'band', panel } : null;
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

function contextOf(run: WallRun, layout: RunLayout, surfaces: RunSurfaces): Ctx {
  const drilled = new Set(layout.holes.map((h) => h.featureId));
  const ctx: Ctx = { run, surfaces, cutFeatures: new Map(), bandEdges: new Map() };
  for (const b of layout.band?.panels ?? []) ctx.bandEdges.set(surfaces.panels.findIndex((s) => s.panelId === b.panelId), { above: b.top - layout.band!.gap, below: b.bottom + layout.band!.gap });
  surfaces.panels.forEach((s, i) => ctx.cutFeatures.set(i, [
    ...s.features.filter((f) => !drilled.has(f.id)),
    ...(s.covered ?? []).map((r) => ({ id: `${BENCH}${r.bench}`, polygon: rectToPolygon(r.x, r.y, r.width, r.height) })),
  ]));
  return ctx;
}

/**
 * Read a laid run. `surfaces` must be the run's own (`runSurfaces(run)`); the
 * run is the resolved one the layout was made from.
 */
export function runQuality(run: WallRun, layout: RunLayout, surfaces: RunSurfaces = runSurfaces(run)): RunQuality {
  const tile = run.tileConfig;
  const A = tileFaceArea(tile);
  const ctx = contextOf(run, layout, surfaces);
  const sloped = surfaces.panels.some((p) => p.top);
  let onSlope = 0;
  let slopeLoss = 0;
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
  let bandLoss = 0;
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
      const t = tiles.get(piece.tileId);
      if (!t) continue;
      const poly = t.pieces?.[piece.piece] ?? t.clipped;
      if (entry.slopes && slantEdges(t, poly, entry.slopes).length) onSlope++;
      const cut = measureOnWall(ctx, panel, piece, t, entry.slopes, tile);
      if (!cut) continue;
      const at = spotOf(ctx, panel, cut.box ?? poly, t.original);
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
      const slant = entry.slopes !== undefined && polys.some((p) => p.vertices.length >= 3 && slantEdges(t, p, entry.slopes).length > 0);
      const laid = bbox(polys.filter((p) => p.vertices.length >= 3));
      const cb = slant ? levelBox(ctx, panel, laid, ob) : laid;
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
        if (slant) {
          slopeLoss += mm2;
          return;
        }
        if (!feature) {
          otherLoss += mm2;
          return;
        }
        const cur = featureLoss.get(feature) ?? { panel, mm2: 0 };
        cur.mm2 += mm2;
        featureLoss.set(feature, cur);
      };
      if (slant && !square(t.original)) slopeLoss += loss;
      else if (square(t.original)) {
        // The clipped box inside the tile splits the loss exactly: up the
        // wall, along it, and what a notch takes out of the box.
        const up = Math.max(0, (H - h) * W);
        const along = Math.max(0, (W - w) * h);
        const inner = Math.max(0, loss - up - along);
        if (e.top || e.bottom) rowLoss += up;
        else if (atBand(ctx, panel, cb, ob)) bandLoss += up;
        else toFeature(up);
        if (e.left || e.right) sideLoss[panel] += along;
        else toFeature(along);
        toFeature(inner);
      } else {
        // A turned tile (diagonal, herringbone): by the edges it was cut at.
        const cats = [e.top || e.bottom, e.left || e.right].filter(Boolean).length;
        if (cats === 0 && atBand(ctx, panel, cb, ob)) bandLoss += loss;
        else if (cats === 0) toFeature(loss);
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
    if (slopeLoss > 0) ranked.push({ kind: 'slope', share: slopeLoss / lost });
    if (bandLoss > 0) ranked.push({ kind: 'band', share: bandLoss / lost, ...(layout.band?.lineUp !== undefined ? { lineUp: layout.band.lineUp } : {}) });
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
    rows: rowTile > 0 ? { top, bottom, tileHeight: rowTile, ...(levelHeight(surfaces.panels) === null ? { noTop: true as const } : {}) } : null,
    ...(sloped ? { slope: { count: onSlope } } : {}),
    corners,
    warnings: runWarnings(run, layout, surfaces),
    waste: { lost, parts: { sides, rows: rowLoss, features, other: otherLoss, ...(layout.band ? { band: bandLoss } : {}), ...(sloped ? { slope: slopeLoss } : {}) }, causes },
  };
}

// ─── 025 R2 — changes, their layouts and the fixes worth offering ─────────────

/**
 * One change to a run's set-out or tile. A field left out is kept; `null`
 * removes it (`anchor: null` sets out from the run centre, `startHeight: null`
 * drops the ledger). `continuity` applies to every corner.
 */
export interface RunChange {
  alignment?: AlignmentMode;
  anchor?: RunAnchor | null;
  startHeight?: number | null;
  continuity?: 'wrap' | 'restart';
  tile?: Partial<Pick<TileConfig, 'width' | 'height' | 'grout'>>;
}

export type RunVariantKind =
  | 'centre-tile'
  | 'centre-joint'
  | 'best'
  | 'best-each'
  | 'feature'
  | 'rows-auto'
  | 'ledger-floor'
  | 'ledger-top'
  | 'ledger-even'
  | 'continuity'
  | 'turn'
  | 'grout';

/**
 * A card or a fix: `along` cards set the run out along the walls, `up` cards
 * place the rows; `fix` variants are offered only as fixes.
 */
export interface RunVariant {
  id: string;
  kind: RunVariantKind;
  group: 'along' | 'up' | 'fix';
  change: RunChange;
  /** Feature cards: which feature, of what kind, on which wall (0-based) */
  feature?: { id: string; kind: WallFeatureKind; panel: number };
}

/** Feature cards per run, the ones a tiler lines up on first. */
export const MAX_FEATURE_CARDS = 2;
const FEATURE_ORDER: WallFeatureKind[] = ['niche', 'valve', 'window', 'cut-out', 'outlet'];

/** The ledger height that puts a full row at the top of the tallest wall, or null (no rows, or it is the floor). */
export function topRowLedger(run: WallRun): number | null {
  const courses = coursesOf(run.tileConfig);
  // 043 — a slope has no top row: the highest level stretch of top, if there is one.
  const H = levelHeight(run.panels);
  if ('reason' in courses || H === null) return null;
  const s = (((H - courses.bottom) % courses.pitch) + courses.pitch) % courses.pitch;
  if (s < 1 || courses.pitch - s < 1) return null;
  return s;
}

/**
 * The ledger height that cuts the top and bottom rows of the tallest wall to
 * the same height, as big as fits (a row up to a whole tile); null without rows.
 * Bottom row 0 → s − g; full rows s … s + m·pitch − g; top row H − s − m·pitch.
 */
export function evenRowsLedger(run: WallRun): number | null {
  const courses = coursesOf(run.tileConfig);
  // 043 — a slope has no top row: the highest level stretch of top, if there is one.
  const H = levelHeight(run.panels);
  if ('reason' in courses || H === null) return null;
  const g = courses.pitch - courses.bottom;
  if (H <= courses.bottom + g) return null;
  const r = (((H - g) % courses.pitch) + courses.pitch) % courses.pitch;
  const big = (r + courses.pitch) / 2;
  const c = big <= courses.bottom + 1e-6 ? big : r / 2;
  if (c < 1) return null;
  return c + g;
}

/**
 * Every variant worth laying for this run. `grouts`: the usual joint widths in
 * the user's units (the engine does not pick units); the current one is skipped.
 */
export function runVariants(run: WallRun, opts: { grouts?: number[] } = {}): RunVariant[] {
  const multi = run.panels.length > 1;
  const wrap = multi ? { continuity: 'wrap' as const } : {};
  const out: RunVariant[] = [
    { id: 'centre-tile', kind: 'centre-tile', group: 'along', change: { alignment: 'center-tile', anchor: null, ...wrap } },
    { id: 'centre-joint', kind: 'centre-joint', group: 'along', change: { alignment: 'center-grout', anchor: null, ...wrap } },
    { id: 'best', kind: 'best', group: 'along', change: { alignment: 'optimize', ...wrap } },
  ];
  if (multi) out.push({ id: 'best-each', kind: 'best-each', group: 'along', change: { alignment: 'optimize', continuity: 'restart' } });
  const features = run.panels
    .flatMap((p, panel) => p.features.map((f) => ({ id: f.id, kind: f.kind, panel })))
    .sort((a, b) => FEATURE_ORDER.indexOf(a.kind) - FEATURE_ORDER.indexOf(b.kind) || a.panel - b.panel)
    .slice(0, MAX_FEATURE_CARDS);
  for (const f of features) {
    out.push({
      id: `feature-${f.id}`,
      kind: 'feature',
      group: 'along',
      change: { alignment: 'center-tile', anchor: { kind: 'feature-centre', featureId: f.id }, ...wrap },
      feature: f,
    });
  }
  if (!('reason' in coursesOf(run.tileConfig))) {
    out.push({ id: 'rows-auto', kind: 'rows-auto', group: 'up', change: { startHeight: null } });
    out.push({ id: 'ledger-floor', kind: 'ledger-floor', group: 'up', change: { startHeight: 0 } });
    // With a band (038) the rows start again above it, so no ledger height does either of these.
    const top = run.band?.on ? null : topRowLedger(run);
    if (top !== null) out.push({ id: 'ledger-top', kind: 'ledger-top', group: 'up', change: { startHeight: top } });
    const even = run.band?.on ? null : evenRowsLedger(run);
    if (even !== null) out.push({ id: 'ledger-even', kind: 'ledger-even', group: 'up', change: { startHeight: even } });
  }
  if (multi) {
    const allWrap = run.panels.every((p, i) => i === run.panels.length - 1 || (p.continuity ?? 'wrap') === 'wrap');
    out.push({ id: 'continuity', kind: 'continuity', group: 'fix', change: { continuity: allWrap ? 'restart' : 'wrap' } });
  }
  const t = run.tileConfig;
  if (t.pattern !== 'hexagon' && Math.abs(t.width - t.height) >= 0.5) {
    out.push({ id: 'turn', kind: 'turn', group: 'fix', change: { tile: { width: t.height, height: t.width } } });
  }
  for (const g of opts.grouts ?? []) {
    if (!(g > 0) || Math.abs(g - t.grout) < 0.05) continue;
    out.push({ id: `grout-${g.toFixed(3)}`, kind: 'grout', group: 'fix', change: { tile: { grout: g } } });
  }
  return out;
}

/** The run with one change made. Pure; the store wraps it in one undo step. */
export function applyRunChange(run: WallRun, change: RunChange): WallRun {
  let next: WallRun = { ...run };
  if (change.alignment) next.alignment = change.alignment;
  if (change.anchor !== undefined) {
    if (change.anchor === null || change.anchor.kind === 'run-centre') {
      const { anchor: _a, ...rest } = next;
      next = rest;
    } else next.anchor = change.anchor;
  }
  if (change.startHeight !== undefined) {
    if (change.startHeight === null || !(change.startHeight >= 0)) {
      const { startHeight: _s, ...rest } = next;
      next = rest;
    } else next.startHeight = change.startHeight;
  }
  if (change.continuity) {
    const c = change.continuity;
    next.panels = run.panels.map((p, i) => (i < run.panels.length - 1 ? { ...p, continuity: c } : p));
  }
  if (change.tile) next.tileConfig = { ...run.tileConfig, ...change.tile };
  return next;
}

const near = (a: number, b: number, tol = 0.05) => Math.abs(a - b) < tol;

function sameRunAnchor(a: RunAnchor | undefined | null, b: RunAnchor | undefined | null): boolean {
  const ca = !a || a.kind === 'run-centre' ? null : a;
  const cb = !b || b.kind === 'run-centre' ? null : b;
  if (!ca || !cb) return !ca && !cb;
  if (ca.kind !== cb.kind) return false;
  if (ca.kind === 'panel-centre' && cb.kind === 'panel-centre') return ca.panelId === cb.panelId;
  if (ca.kind === 'feature-centre' && cb.kind === 'feature-centre') return ca.featureId === cb.featureId;
  if (ca.kind === 'feature-edge' && cb.kind === 'feature-edge')
    return ca.featureId === cb.featureId && ca.edge === cb.edge && Boolean(ca.fullTilesFromEdge) === Boolean(cb.fullTilesFromEdge);
  if (ca.kind === 'point' && cb.kind === 'point') return near(ca.at.x, cb.at.x) && near(ca.at.y, cb.at.y);
  return false;
}

/** True when the change would leave the run as it is — its card is the current one. */
export function isCurrentChange(run: WallRun, change: RunChange): boolean {
  if (change.alignment && change.alignment !== run.alignment) return false;
  if (change.anchor !== undefined && !sameRunAnchor(change.anchor, run.anchor)) return false;
  if (change.startHeight !== undefined) {
    const s = change.startHeight === null || !(change.startHeight >= 0) ? undefined : change.startHeight;
    if ((s === undefined) !== (run.startHeight === undefined)) return false;
    if (s !== undefined && !near(s, run.startHeight!)) return false;
  }
  if (change.continuity) {
    const c = change.continuity;
    if (!run.panels.every((p, i) => i === run.panels.length - 1 || (p.continuity ?? 'wrap') === c)) return false;
  }
  if (change.tile) {
    for (const k of ['width', 'height', 'grout'] as const) {
      const v = change.tile[k];
      if (v !== undefined && !near(v, run.tileConfig[k])) return false;
    }
  }
  return true;
}

/** One laid variant: its figures, its check and a light picture in run engine space (y down). */
export interface RunOption {
  id: string;
  wastePct: number;
  fullCount: number;
  cutCount: number;
  quality: RunQuality;
  /** Flat [x0, y0, x1, y1, …] polygons, 0.1 mm; null above `PREVIEW_TILE_CAP` tiles */
  preview: { full: number[][]; cut: number[][]; thin: number[][] } | null;
}

const flatAt = (p: Polygon, dx: number, dy: number) =>
  p.vertices.flatMap((v) => [Math.round((v.x + dx) * 10) / 10, Math.round((v.y + dy) * 10) / 10]);

/** Lay a run exactly as the main pipeline does and read it (worker side). */
export function evaluateRunOption(id: string, run: WallRun, config: OptimizationConfig): RunOption {
  const surfaces = runSurfaces(run);
  const layout = layoutRun(run, config, surfaces);
  const quality = runQuality(run, layout, surfaces);
  const strips = layout.band?.panels ?? [];
  const count = [...layout.panels, ...strips].reduce((n, p) => n + p.result.tiles.length, 0);
  let preview: RunOption['preview'] = null;
  if (count <= PREVIEW_TILE_CAP) {
    preview = { full: [], cut: [], thin: [] };
    for (const entry of layout.panels) {
      const s = surfaces.panels.find((q) => q.panelId === entry.panelId);
      if (!s) continue;
      const thin = new Set<string>();
      const ctx = contextOf(run, layout, surfaces);
      const tiles = new Map(entry.result.tiles.map((t) => [t.id, t]));
      for (const piece of cutPieces(entry.result, run.tileConfig)) {
        if (measureOnWall(ctx, surfaces.panels.indexOf(s), piece, tiles.get(piece.tileId)!, entry.slopes, run.tileConfig)?.thin) thin.add(`${piece.tileId}:${piece.piece}`);
      }
      for (const t of entry.result.tiles) {
        if (t.isOutside) continue;
        if (t.isFull) {
          preview.full.push(flatAt(t.original, s.origin.x, s.origin.y));
          continue;
        }
        const polys = t.pieces?.length ? t.pieces : [t.clipped];
        polys.forEach((poly, i) => {
          if (poly.vertices.length < 3) return;
          (thin.has(`${t.id}:${i}`) ? preview!.thin : preview!.cut).push(flatAt(poly, s.origin.x, s.origin.y));
        });
      }
    }
  }
  for (const b of preview ? strips : []) {
    const s = surfaces.panels.find((q) => q.panelId === b.panelId);
    if (!s) continue;
    for (const t of b.result.tiles) {
      for (const poly of t.isFull ? [t.original] : t.pieces?.length ? t.pieces : [t.clipped]) (t.isFull ? preview!.full : preview!.cut).push(flatAt(poly, s.origin.x, s.origin.y));
    }
  }
  return {
    id,
    wastePct: layout.total.wastePercentage,
    fullCount: layout.total.fullTileCount,
    cutCount: layout.total.cutTileCount,
    quality,
    preview,
  };
}

/** Waste points a fix has to save, or may cost, before it counts (as 023). */
export const RUN_WASTE_FIX_POINTS = 2;
/** A smallest cut this much bigger is bigger, mm. */
const CUT_GAIN = 1;

export interface RunFix {
  row: 'thin' | 'waste' | 'rows';
  id: string;
}

const smallest = (q: RunQuality) => q.smallestCut?.mm ?? Infinity;
const rowsThin = (q: RunQuality) => Boolean(q.rows && (q.rows.top?.thin || q.rows.bottom?.thin));

/**
 * One fix per problem, only where the engine's layout of the change is better
 * than the current one (design D6). `current` is the current settings laid in
 * the same batch as the candidates.
 */
export function chooseRunFixes(current: RunQuality, candidates: { id: string; quality: RunQuality }[]): RunFix[] {
  const cur = current;
  const fixes: RunFix[] = [];
  const byWaste = (a: { quality: RunQuality }, b: { quality: RunQuality }) =>
    a.quality.wastePct - b.quality.wastePct || smallest(b.quality) - smallest(a.quality);

  let thinFix: { id: string; quality: RunQuality } | undefined;
  if (cur.thin.count > 0) {
    thinFix = candidates
      .filter(
        (c) =>
          c.quality.thin.count < cur.thin.count &&
          smallest(c.quality) > smallest(cur) + CUT_GAIN &&
          c.quality.wastePct <= cur.wastePct + RUN_WASTE_FIX_POINTS
      )
      .sort((a, b) => a.quality.thin.count - b.quality.thin.count || byWaste(a, b))[0];
    if (thinFix) fixes.push({ row: 'thin', id: thinFix.id });
  }

  const leaner = candidates
    .filter(
      (c) =>
        c.quality.wastePct <= cur.wastePct - RUN_WASTE_FIX_POINTS &&
        c.quality.thin.count <= cur.thin.count &&
        smallest(c.quality) >= smallest(cur) - CUT_GAIN
    )
    .sort(byWaste)[0];
  const thinSaves = thinFix && cur.wastePct - thinFix.quality.wastePct >= RUN_WASTE_FIX_POINTS;
  if (leaner && !thinSaves) fixes.push({ row: 'waste', id: leaner.id });

  if (rowsThin(cur)) {
    const chosen = fixes.map((f) => candidates.find((c) => c.id === f.id)!);
    if (!chosen.some((c) => c && c.quality.rows && !rowsThin(c.quality))) {
      const rows = candidates
        .filter((c) => c.quality.rows && !rowsThin(c.quality) && c.quality.thin.count <= cur.thin.count && c.quality.wastePct <= cur.wastePct + 0.05)
        .sort(byWaste)[0];
      if (rows) fixes.push({ row: 'rows', id: rows.id });
    }
  }
  return fixes;
}
