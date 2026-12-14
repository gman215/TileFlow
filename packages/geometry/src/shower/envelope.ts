/**
 * 016 R3 — the tiles on a sloped shower floor: does a tile follow the slope,
 * or must it be cut where the planes meet; and the layout with those cuts and
 * the drain cut-out made (design.md D3, D4).
 *
 * `computeLayout` is never asked to do this. The split layout is a reading of
 * it for the cut list, the canvas, the sheet and 3D; its counts — and so the
 * order — are the layout's own (one tile cut in two is still one tile bought).
 */
import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Ring } from 'polygon-clipping';
import type { LayoutResult, PatternType, PlacedTile, Polygon, TileConfig, Vec2 } from '../types';
import { boundingBox, polygonArea } from '../utils/math';
import { clipPolygon } from '../clipping';
import type { ShowerSlope } from './slope';
import { LARGE_FORMAT_SIDE, LIPPAGE_LIMIT } from './rules';

export type TileFit = 'planar' | 'mosaic' | 'cut' | 'large';

export interface TileSuitability {
  /**
   * - `planar` — a linear drain: one or two flat planes, no envelope lines
   * - `mosaic` — the tile follows the four-way slope; no cuts on the lines
   * - `cut` — cut every tile on the envelope lines
   * - `large` — large format on a four-way slope: cut, and better not
   */
  fit: TileFit;
  /** How proud an uncut tile's corners stand across the worst line, mm */
  step: number;
  /** The allowable lippage it is held to, mm */
  limit: number;
  /** Any side ≥ 15 in */
  largeFormat: boolean;
  /** Cut the tiles on the envelope lines */
  cutOnLines: boolean;
  /**
   * The largest square tile (side, mm) that still follows this slope uncut:
   * 4 · limit ÷ (|Δg| · k) on the worst line, k the tile's extent across it per
   * unit side. Infinity with no envelope lines.
   */
  maxFollowing: number;
}

/** The directions a pattern lays the tile's width side in, relative to the frame. */
function orientations(pattern: PatternType): number[] {
  switch (pattern) {
    case 'diagonal-45':
      return [Math.PI / 4];
    case 'herringbone':
      return [Math.PI / 4, -Math.PI / 4];
    case 'basketweave':
      return [0, Math.PI / 2];
    default:
      return [0];
  }
}

/**
 * How far a flat tile laid across an envelope line stands proud at its
 * corners: |Δ gradient| × (its extent across the line) ÷ 4 — the "V" either
 * side of the best-fit plane. The worst line and orientation.
 */
export function foldStep(slope: ShowerSlope, tile: Pick<TileConfig, 'width' | 'height' | 'pattern'>, frameAngle = 0): number {
  if (slope.lines.length === 0) return 0;
  const w = tile.width;
  const h = tile.pattern === 'hexagon' ? (2 * tile.width) / Math.sqrt(3) : tile.height;
  return foldStepOf(slope, w, h, orientations(tile.pattern), frameAngle);
}

function foldStepOf(slope: ShowerSlope, w: number, h: number, turns: number[], frameAngle: number): number {
  let worst = 0;
  for (const line of slope.lines) {
    const [fa, fb] = line.facets.map((i) => slope.facets[i]);
    if (!fa || !fb) continue;
    const dg = Math.hypot(fa.grad.x - fb.grad.x, fa.grad.y - fb.grad.y);
    const len = Math.hypot(line.to.x - line.from.x, line.to.y - line.from.y) || 1;
    const m = { x: -(line.to.y - line.from.y) / len, y: (line.to.x - line.from.x) / len };
    for (const o of turns) {
      const a = frameAngle + o;
      const uw = { x: Math.cos(a), y: Math.sin(a) };
      const uh = { x: -Math.sin(a), y: Math.cos(a) };
      const extent = Math.abs(m.x * uw.x + m.y * uw.y) * w + Math.abs(m.x * uh.x + m.y * uh.y) * h;
      worst = Math.max(worst, (dg * extent) / 4);
    }
  }
  return worst;
}

/** Whether this tile suits this slope (AC-3.1). */
export function tileSuitability(slope: ShowerSlope, tile: Pick<TileConfig, 'width' | 'height' | 'pattern'>, frameAngle = 0): TileSuitability {
  const largeFormat = Math.max(tile.width, tile.height) >= LARGE_FORMAT_SIDE - 1e-6;
  if (slope.lines.length === 0) return { fit: 'planar', step: 0, limit: LIPPAGE_LIMIT, largeFormat, cutOnLines: false, maxFollowing: Infinity };
  const step = foldStep(slope, tile, frameAngle);
  const follows = step <= LIPPAGE_LIMIT + 1e-9;
  // The step is linear in the tile's size: a unit square's step gives the largest that follows.
  const unit = foldStepOf(slope, 1, 1, [0, Math.PI / 4], frameAngle);
  return {
    fit: largeFormat ? 'large' : follows ? 'mosaic' : 'cut',
    step,
    limit: LIPPAGE_LIMIT,
    largeFormat,
    cutOnLines: !follows,
    maxFollowing: unit > 0 ? LIPPAGE_LIMIT / unit : Infinity,
  };
}

export interface ShowerSplit {
  /** The layout with fold and drain cuts made; counts as the input's */
  layout: LayoutResult;
  /** Tiles cut along an envelope line */
  foldTiles: number[];
  /** Tiles cut round the drain */
  drainTiles: number[];
}

const MIN_PIECE = 1; // mm²

const toRing = (p: Polygon): Ring => p.vertices.map((v) => [v.x, v.y] as [number, number]);
const fromMulti = (mp: MultiPolygon): { outer: Polygon; holes: number }[] =>
  mp.map((poly) => ({ outer: { vertices: poly[0].slice(0, -1).map(([x, y]) => ({ x, y })) }, holes: poly.length - 1 }));

/** Does segment a–b come within the box? (Liang–Barsky.) */
function segmentMeetsBox(a: Vec2, b: Vec2, box: { minX: number; minY: number; maxX: number; maxY: number }): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const checks: [number, number][] = [
    [-dx, a.x - box.minX],
    [dx, box.maxX - a.x],
    [-dy, a.y - box.minY],
    [dy, box.maxY - a.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

const boxesMeet = (a: ReturnType<typeof boundingBox>, b: ReturnType<typeof boundingBox>) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;

/** A piece with the drain footprint taken out; a piece holed by it is cut in two through the hole first. */
function minusDrain(piece: Polygon, footprint: Polygon): Polygon[] | null {
  const diff = fromMulti(polygonClipping.difference([toRing(piece)], [toRing(footprint)]));
  const before = polygonArea(piece);
  const after = diff.reduce((s, d) => s + polygonArea(d.outer), 0);
  if (diff.length === 1 && diff[0].holes === 0 && Math.abs(after - before) < MIN_PIECE) return null;
  if (diff.some((d) => d.holes > 0)) {
    // The grate sits inside the tile: cut it in two through the grate's centre,
    // then notch each half — how a tile is fitted round a drain body.
    const fb = boundingBox(footprint);
    const cx = (fb.minX + fb.maxX) / 2;
    const pb = boundingBox(piece);
    const left: Polygon = { vertices: [{ x: pb.minX - 1, y: pb.minY - 1 }, { x: cx, y: pb.minY - 1 }, { x: cx, y: pb.maxY + 1 }, { x: pb.minX - 1, y: pb.maxY + 1 }] };
    const right: Polygon = { vertices: [{ x: cx, y: pb.minY - 1 }, { x: pb.maxX + 1, y: pb.minY - 1 }, { x: pb.maxX + 1, y: pb.maxY + 1 }, { x: cx, y: pb.maxY + 1 }] };
    const out: Polygon[] = [];
    for (const half of [left, right]) {
      for (const part of fromMulti(polygonClipping.intersection([toRing(piece)], [toRing(half)]))) {
        for (const d of fromMulti(polygonClipping.difference([toRing(part.outer)], [toRing(footprint)]))) {
          if (polygonArea(d.outer) > MIN_PIECE) out.push(d.outer);
        }
      }
    }
    return out;
  }
  return diff.map((d) => d.outer).filter((p) => polygonArea(p) > MIN_PIECE);
}

/**
 * The layout with every piece that crosses an envelope line cut into one piece
 * per plane (when `cutOnLines`), and the drain footprint cut out (always).
 */
export function splitShowerLayout(layout: LayoutResult, slope: ShowerSlope, cutOnLines: boolean): ShowerSplit {
  const foldTiles: number[] = [];
  const drainTiles: number[] = [];
  const fp = slope.footprint.vertices.length >= 3 ? slope.footprint : null;
  const fpBox = fp ? boundingBox(fp) : null;
  const folds = cutOnLines && slope.ok ? slope.lines : [];

  const tiles = layout.tiles.map((t): PlacedTile => {
    if (t.isOutside) return t;
    const before = t.pieces?.length ? t.pieces : [t.clipped];
    let pieces = before;
    let folded = false;
    let drained = false;

    if (folds.length) {
      const next: Polygon[] = [];
      for (const p of pieces) {
        const box = boundingBox(p);
        if (!folds.some((l) => segmentMeetsBox(l.from, l.to, box))) {
          next.push(p);
          continue;
        }
        const parts = slope.facets.map((f) => clipPolygon(p, f.region)).filter((q) => q.vertices.length >= 3 && polygonArea(q) > MIN_PIECE);
        if (parts.length > 1) {
          folded = true;
          next.push(...parts);
        } else next.push(p);
      }
      pieces = next;
    }

    if (fp && fpBox) {
      const next: Polygon[] = [];
      for (const p of pieces) {
        if (!boxesMeet(boundingBox(p), fpBox)) {
          next.push(p);
          continue;
        }
        const cut = minusDrain(p, fp);
        if (cut === null) next.push(p);
        else {
          drained = true;
          next.push(...cut);
        }
      }
      pieces = next;
    }

    if (!folded && !drained) return t;
    if (folded) foldTiles.push(t.id);
    if (drained) drainTiles.push(t.id);
    const areas = pieces.map(polygonArea);
    const largest = areas.indexOf(Math.max(...areas));
    const clippedArea = areas.reduce((s, a) => s + a, 0);
    return {
      ...t,
      pieces,
      // Wholly under the grate: nothing of it is laid.
      clipped: pieces[largest] ?? { vertices: [] },
      clippedArea,
      isFull: false,
      coverageRatio: t.originalArea > 0 ? clippedArea / t.originalArea : 0,
    };
  });

  return { layout: { ...layout, tiles }, foldTiles, drainTiles };
}
