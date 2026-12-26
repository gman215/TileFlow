/**
 * Hybrid optimization engine.
 *
 * Phase 1: Coarse scan — samples offsets at large increments
 *          (e.g., 1/2 tile steps) across one full tile period.
 * Phase 2: Fine refine — zooms into the neighbourhood of the
 *          best coarse candidate and re-samples at finer steps.
 *
 * Score function:
 *   score = (α × normalizedMinCutArea) − (β × wastePercentage)
 *
 * Where:
 *   normalizedMinCutArea = smallestCutPiece / tileArea  (0..1)
 *   wastePercentage = waste / roomArea                  (0..1)
 */

import {
  Room,
  TileConfig,
  OptimizationConfig,
  LayoutResult,
  PlacedTile,
  OptimizationWeights,
  tileFaceArea,
  type TilePolygon,
} from '../types';
import { generateTiles, getPatternUnit, type PatternFrame } from '../patterns';
import { patternFrameFor } from '../shape';
import { patternParts } from '../patterns/p017';
import { prepareClipShape, clipTileToShape, type ClipShape } from '../clipping';
import { polygonArea } from '../utils/math';
import { isSlopePiece } from '../walls/slope-edges';

// ─── Layout Computation ───────────────────────────────────────────────────────

/**
 * Compute the full layout for a given room, tile config, and offset.
 */
export function computeLayout(
  room: Room,
  tileConfig: TileConfig,
  offsetX: number,
  offsetY: number,
  weights: OptimizationWeights,
  /** Pre-processed floor; pass it in to clip many offsets against one shape */
  prepared?: ClipShape,
  /**
   * Set the pattern out from this frame instead of the room's own reference
   * wall or centre. Rooms in a pattern group all pass the same plan-space
   * frame (shifted into their own coordinates), which is what puts their
   * tiles on one lattice.
   */
  frame?: PatternFrame
): LayoutResult {
  const clipShape = prepared ?? prepareClipShape(room, tileConfig.grout);

  const tilePolygons = generateTiles({
    tileConfig,
    areaWidth: clipShape.width,
    areaHeight: clipShape.height,
    offsetX,
    offsetY,
    frame: frame ?? patternFrameFor(room),
  });

  return layoutFromTiles(tilePolygons, clipShape, tileConfig, weights, offsetX, offsetY);
}

/**
 * Clip generated tiles to a prepared floor and count them — the second half of
 * `computeLayout`, shared with 017's border and rug, which make their own tiles.
 */
export function layoutFromTiles(
  tilePolygons: TilePolygon[],
  clipShape: ClipShape,
  tileConfig: TileConfig,
  weights: OptimizationWeights,
  offsetX: number,
  offsetY: number
): LayoutResult {
  const roomArea = clipShape.area;
  const tiles: PlacedTile[] = [];
  let fullTileCount = 0;
  let cutTileCount = 0;
  let totalTileArea = 0;
  let smallestCutPiece = Infinity;
  let variantCounts: LayoutResult['variantCounts'];
  // 017 — per size or hand, and the laid tiles' own area where sizes differ.
  const parts = patternParts(tileConfig);
  let partCounts: LayoutResult['partCounts'] = parts ? parts.map(() => ({ full: 0, cut: 0 })) : undefined;
  const mixedSizes = tileConfig.pattern === 'windmill' || tileConfig.pattern === 'versailles';
  let laidArea = 0;

  for (let i = 0; i < tilePolygons.length; i++) {
    const original = tilePolygons[i];
    const { pieces, clipped, area, smallestPieceArea, isOutside, isFull } = clipTileToShape(
      original,
      clipShape
    );

    if (isOutside) continue;

    const originalArea = polygonArea(original);
    const clippedArea = area;
    const coverageRatio = originalArea > 0 ? clippedArea / originalArea : 0;

    // Skip slivers that are too small to be useful (< 1% of tile)
    if (!isFull && coverageRatio < 0.01 && !isSlopePiece(pieces, clippedArea, clipShape.slopes)) continue;

    const tile: PlacedTile = {
      id: tiles.length,
      original,
      clipped,
      pieces,
      clippedArea,
      originalArea,
      isFull,
      isOutside: false,
      coverageRatio,
    };
    if (original.variant !== undefined) {
      tile.variant = original.variant;
      const c = (variantCounts ??= [{ full: 0, cut: 0 }, { full: 0, cut: 0 }])[original.variant];
      if (isFull) c.full++;
      else c.cut++;
    }
    if (original.part !== undefined) {
      tile.part = original.part;
      partCounts ??= [];
      while (partCounts.length <= original.part) partCounts.push({ full: 0, cut: 0 });
      if (isFull) partCounts[original.part].full++;
      else partCounts[original.part].cut++;
    }
    laidArea += originalArea;

    tiles.push(tile);

    if (isFull) {
      fullTileCount++;
    } else {
      cutTileCount++;
      smallestCutPiece = Math.min(smallestCutPiece, smallestPieceArea);
    }

    totalTileArea += clippedArea;
  }

  // Reported as 0 when nothing was cut — there is no cut piece to measure.
  if (smallestCutPiece === Infinity) smallestCutPiece = 0;

  const tileArea = tileFaceArea(tileConfig);
  // A layout that needs no cuts at all is the ideal, so the min-cut term has to
  // sit at its maximum. Scoring the `smallestCutPiece = 0` sentinel directly
  // would rank a perfect fit alongside an infinitely thin sliver — the worst
  // case — and make the search walk away from a zero-waste layout.
  const normalizedMinCut =
    cutTileCount === 0 ? 1 : tileArea > 0 ? smallestCutPiece / tileArea : 0;
  const wasteRatio = cutTileCount > 0
    ? 1 - totalTileArea / (mixedSizes ? laidArea : (fullTileCount + cutTileCount) * tileArea)
    : 0;

  const score =
    weights.alpha * normalizedMinCut - weights.beta * Math.abs(wasteRatio);

  return {
    tiles,
    fullTileCount,
    cutTileCount,
    totalTileArea,
    roomArea,
    wastePercentage: Math.abs(wasteRatio) * 100,
    smallestCutPiece,
    optimizationScore: score,
    offsetX,
    offsetY,
    ...(variantCounts ? { variantCounts } : {}),
    ...(partCounts ? { partCounts } : {}),
  };
}

// ─── Hybrid Optimizer ─────────────────────────────────────────────────────────

/**
 * The values a `for (v = from; v < to (or ≤); v += step)` loop visits, by the
 * same accumulation — so a search written with it tries exactly the offsets
 * the loop did, bit for bit.
 */
export function steps(from: number, to: number, step: number, inclusive: boolean): number[] {
  const out: number[] = [];
  for (let v = from; inclusive ? v <= to : v < to; v += step) out.push(v);
  return out;
}

export interface OptimizationResult {
  bestLayout: LayoutResult;
  candidatesEvaluated: number;
  /** True when the search was thinned to keep the canvas responsive */
  reduced?: boolean;
}

/**
 * How many candidate offsets we can afford.
 *
 * Cost per candidate scales with the tile count, and on a drawn floor each
 * tile near a wall costs a boolean clip on top. Rather than let a busy room
 * stall the canvas for seconds while someone drags a corner, spend a fixed
 * budget of tile-clips and thin the search to fit — the offsets that survive
 * still span the whole period, just more coarsely.
 */
export const CANDIDATE_BUDGET_TILE_CLIPS = 120_000;
const MIN_CANDIDATES_PER_AXIS = 3;

export function candidateStep(
  requestedStep: number,
  tilesPerCandidate: number
): { step: number; reduced: boolean } {
  const requestedPerAxis = Math.max(1, Math.ceil(1 / Math.max(requestedStep, 1e-6)));
  const affordable = Math.sqrt(
    CANDIDATE_BUDGET_TILE_CLIPS / Math.max(tilesPerCandidate, 1)
  );
  const perAxis = Math.max(
    MIN_CANDIDATES_PER_AXIS,
    Math.min(requestedPerAxis, Math.floor(affordable))
  );

  return { step: 1 / perAxis, reduced: perAxis < requestedPerAxis };
}

/**
 * Run the two-phase hybrid optimization.
 */
export function optimize(
  room: Room,
  tileConfig: TileConfig,
  config: OptimizationConfig
): OptimizationResult {
  const { unitX, unitY } = getPatternUnit(tileConfig);
  const { coarseStep, fineStep, refineRadius, weights, lockOffsetY } = config;
  const locked = lockOffsetY !== undefined;

  // One pre-pass over the floor, reused by every candidate offset.
  const prepared = prepareClipShape(room, tileConfig.grout);

  let bestScore = -Infinity;
  let bestLayout: LayoutResult | null = null;
  let candidatesEvaluated = 0;

  // Price one candidate, then size the search to the budget.
  const probe = computeLayout(room, tileConfig, 0, locked ? lockOffsetY : 0, weights, prepared);
  const { step: scaledCoarse, reduced: coarseReduced } = candidateStep(
    coarseStep,
    probe.tiles.length
  );
  const { step: scaledFine, reduced: fineReduced } = candidateStep(
    fineStep,
    probe.tiles.length
  );
  const reduced = coarseReduced || fineReduced;

  bestScore = probe.optimizationScore;
  bestLayout = probe;
  candidatesEvaluated++;

  // ─── Phase 1: Coarse Scan ───────────────────────────────────────────
  const coarseDx = unitX * scaledCoarse;
  const coarseDy = unitY * scaledCoarse;

  // Scan one full tile period in each direction
  const coarseYs = locked ? [lockOffsetY] : steps(0, unitY, coarseDy, false);
  for (const oy of coarseYs) {
    for (let ox = 0; ox < unitX; ox += coarseDx) {
      const layout = computeLayout(room, tileConfig, ox, oy, weights, prepared);
      candidatesEvaluated++;

      if (layout.optimizationScore > bestScore) {
        bestScore = layout.optimizationScore;
        bestLayout = layout;
      }
    }
  }

  // ─── Phase 2: Fine Refinement ───────────────────────────────────────
  const bestOx = bestLayout.offsetX;
  const bestOy = bestLayout.offsetY;
  // Refining no finer than the coarse step would just re-test the same offsets.
  const radiusX = unitX * Math.min(refineRadius, scaledCoarse);
  const radiusY = unitY * Math.min(refineRadius, scaledCoarse);
  const fineDx = unitX * scaledFine;
  const fineDy = unitY * scaledFine;

  const fineYs = locked ? [lockOffsetY] : steps(bestOy - radiusY, bestOy + radiusY, fineDy, true);
  for (const oy of fineYs) {
    for (let ox = bestOx - radiusX; ox <= bestOx + radiusX; ox += fineDx) {
      const layout = computeLayout(room, tileConfig, ox, oy, weights, prepared);
      candidatesEvaluated++;

      if (layout.optimizationScore > bestScore) {
        bestScore = layout.optimizationScore;
        bestLayout = layout;
      }
    }
  }

  return {
    bestLayout: bestLayout!,
    candidatesEvaluated,
    reduced,
  };
}
