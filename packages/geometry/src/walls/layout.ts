/**
 * Lay a wall run (014 R3, R4).
 *
 * The run is a pattern group whose rooms are its panels: one frame in the
 * run's engine space, shifted into each panel's own coordinates, so a joint
 * at one height is at that height on every panel and vertical joints carry
 * on round the corners. A tile that crosses a corner is clipped by each panel
 * separately — one piece per wall, which is what wrapping a corner means.
 *
 * Where a corner is set to restart, the panels after it form a new segment
 * with its own horizontal set-out; the vertical one is never recomputed.
 */

import type {
  LayoutResult,
  OptimizationConfig,
  OptimizationWeights,
  PatternType,
  Polygon,
  RunHole,
  RunIssue,
  RunLayout,
  TileConfig,
  Vec2,
  WallRun,
} from '../types';
import { tileFaceArea } from '../types';
import { computeAlignmentOffset, basketweaveBlock, type PatternFrame } from '../patterns';
import { optimizeGroup, layoutGroup, localFrame } from '../plan/group';
import type { LayoutRoom } from '../plan/adapter';
import { boundingBox, pointInPolygon, polygonCentroid } from '../utils/math';
import { bandLayer, describeBand, nicheAbove, offsetAbove, partAt, planBand, tilesIn } from './band';
import { layoutBench } from './bench';
import { layoutCaps } from './cap';
import { lowestOver, slopes } from './top';
import { smallestOffSlope } from './slant';
import { layoutNiche } from './niche';
import { runSurfaces, toElevation, type PanelSurface, type RunSurfaces } from './surface';

/** Patterns with no horizontal joint running the length of the wall. */
const NO_COURSES: Partial<Record<PatternType, string>> = {
  herringbone: 'Herringbone has no level joint to set a ledger on.',
  'diagonal-45': 'A 45° diagonal has no level joint to set a ledger on.',
  hexagon: 'Hexagons have no level joint to set a ledger on.',
};

/**
 * Courses of a pattern with unbroken horizontal joints: every `pitch`, the
 * bottom edge of a course sits `bottom` below the lattice-origin tile's top.
 * Grid and the offset bonds course every tile; basketweave only at its block
 * boundaries (inside a block the turned tiles break the joint).
 */
export function coursesOf(tile: TileConfig): { pitch: number; bottom: number } | { reason: string } {
  const reason = NO_COURSES[tile.pattern];
  if (reason) return { reason };
  if (tile.pattern === 'basketweave') {
    const { B, g } = basketweaveBlock(tile);
    return { pitch: B, bottom: B - g };
  }
  return { pitch: tile.height + tile.grout, bottom: tile.height };
}

/** `v` moved by whole multiples of `period` into (−period/2, period/2]. */
function reduce(v: number, period: number): number {
  return v - period * Math.round(v / period);
}

/** One wrap segment: consecutive panels set out together. */
interface Segment {
  panels: PanelSurface[];
}

function segmentsOf(run: WallRun, s: RunSurfaces): Segment[] {
  const out: Segment[] = [];
  let current: PanelSurface[] = [];
  s.panels.forEach((p, i) => {
    current.push(p);
    const restart = run.panels[i].continuity === 'restart' && i < s.panels.length - 1;
    if (restart) {
      out.push({ panels: current });
      current = [];
    }
  });
  if (current.length) out.push({ panels: current });
  return out;
}

/**
 * Where the anchor is in the run's engine space (y down), or undefined when it
 * names something that is not there — the caller says so and uses the centre.
 * Edge anchors also report which way the edge runs.
 */
function anchorPoint(
  run: WallRun,
  s: RunSurfaces
): { at: Vec2; edge?: 'vertical' | 'horizontal'; fullTiles?: boolean } | undefined {
  const a = run.anchor ?? { kind: 'run-centre' as const };
  if (a.kind === 'run-centre') return { at: { x: s.width / 2, y: s.height / 2 } };
  if (a.kind === 'point') return { at: toElevation(a.at, s.height) };
  if (a.kind === 'panel-centre') {
    const p = s.panels.find((q) => q.panelId === a.panelId);
    return p && { at: { x: p.origin.x + p.width / 2, y: p.origin.y + p.height / 2 } };
  }
  for (const p of s.panels) {
    const f = p.features.find((q) => q.id === a.featureId);
    if (!f) continue;
    if (a.kind === 'feature-centre') {
      const c = polygonCentroid(f.polygon);
      return { at: { x: c.x + p.origin.x, y: c.y + p.origin.y } };
    }
    // Room coordinates are y down: an elevation's bottom edge is the box's maxY.
    const b = boundingBox(f.polygon);
    const midX = (b.minX + b.maxX) / 2;
    const midY = (b.minY + b.maxY) / 2;
    const local =
      a.edge === 'left' ? { x: b.minX, y: midY } :
      a.edge === 'right' ? { x: b.maxX, y: midY } :
      a.edge === 'bottom' ? { x: midX, y: b.maxY } :
      { x: midX, y: b.minY };
    return {
      at: { x: local.x + p.origin.x, y: local.y + p.origin.y },
      edge: a.edge === 'left' || a.edge === 'right' ? 'vertical' : 'horizontal',
      fullTiles: a.fullTilesFromEdge,
    };
  }
  return undefined;
}

/** Whether the anchor sits on one of a segment's panels (a restart re-centres otherwise). */
function anchorInSegment(run: WallRun, seg: Segment, at: Vec2): boolean {
  const a = run.anchor;
  if (!a || a.kind === 'run-centre') return false;
  if (a.kind === 'panel-centre') return seg.panels.some((p) => p.panelId === a.panelId);
  if (a.kind === 'point') {
    const first = seg.panels[0];
    const last = seg.panels[seg.panels.length - 1];
    return at.x >= first.x0 && at.x <= last.x0 + last.width;
  }
  return seg.panels.some((p) => p.features.some((f) => f.id === a.featureId));
}

/** Distance from p to segment ab */
function segDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Every vertex of `inner` inside the tile and at least 0.5 mm from its edges. */
function insideFace(inner: Polygon, tile: Polygon): boolean {
  const v = tile.vertices;
  return inner.vertices.every(
    (p) => pointInPolygon(p, tile) && v.every((a, i) => segDist(p, a, v[(i + 1) % v.length]) >= HOLE_MARGIN)
  );
}
/** How far inside a tile's face a drilled feature must stay, mm */
const HOLE_MARGIN = 0.5;

const members = (seg: Segment): LayoutRoom[] => seg.panels.map((p) => ({ room: p.room, origin: p.origin }));

/** Run totals by the same formulas `computeLayout` uses for one room. */
function totalOf(results: LayoutResult[], tile: TileConfig, weights: OptimizationWeights, offset: { x: number; y: number }): LayoutResult {
  let full = 0;
  let cut = 0;
  let covered = 0;
  let area = 0;
  let smallest = Infinity;
  let variants: LayoutResult['variantCounts'];
  for (const r of results) {
    full += r.fullTileCount;
    cut += r.cutTileCount;
    covered += r.totalTileArea;
    area += r.roomArea;
    if (r.cutTileCount > 0) smallest = Math.min(smallest, r.smallestCutPiece);
    if (r.variantCounts) {
      variants ??= [{ full: 0, cut: 0 }, { full: 0, cut: 0 }];
      for (const k of [0, 1] as const) {
        variants[k].full += r.variantCounts[k].full;
        variants[k].cut += r.variantCounts[k].cut;
      }
    }
  }
  const tileArea = tileFaceArea(tile);
  const normalizedMinCut = cut === 0 ? 1 : tileArea > 0 ? smallest / tileArea : 0;
  const waste = cut > 0 ? 1 - covered / ((full + cut) * tileArea) : 0;
  return {
    tiles: [],
    fullTileCount: full,
    cutTileCount: cut,
    totalTileArea: covered,
    roomArea: area,
    wastePercentage: Math.abs(waste) * 100,
    smallestCutPiece: smallest === Infinity ? 0 : smallest,
    optimizationScore: weights.alpha * normalizedMinCut - weights.beta * Math.abs(waste),
    offsetX: offset.x,
    offsetY: offset.y,
    ...(variants ? { variantCounts: variants } : {}),
  };
}

/**
 * The height of the bottom piece under the ledger (elevation, mm). Courses
 * below the ledger have their tops at s − g, s − g − pitch, …; the lowest one
 * with its top above the floor is the bottom course, cut to what is left. 0
 * when the ledger is at the floor (no course below); `bottom` when the
 * courses land so that the bottom course is a full tile.
 */
export function bottomCourse(startHeight: number, pitch: number, bottom: number): number {
  const g = pitch - bottom;
  const top = startHeight - g;
  if (top <= 1e-6) return 0;
  const rem = top % pitch;
  return Math.min(rem < 1e-6 || pitch - rem < 1e-6 ? pitch : rem, bottom);
}

/** 043 — how the search measures the smallest cut where a top slopes; as it always has where none does. */
const smallest = (panels: PanelSurface[]) => {
  if (!panels.some((p) => p.top)) return undefined;
  const on = panels.map(slopes);
  return (l: LayoutResult, i: number) => (on[i].length ? smallestOffSlope(l, on[i]) : l.cutTileCount > 0 ? l.smallestCutPiece : Infinity);
};

export function layoutRun(
  run: WallRun,
  config: OptimizationConfig,
  surfaces: RunSurfaces = runSurfaces(run)
): RunLayout {
  const tile = run.tileConfig;
  const weights = run.weights;
  const issues: RunIssue[] = [...surfaces.issues];
  const H = surfaces.height;
  const empty: RunLayout = {
    runId: run.id,
    panels: [],
    holes: [],
    total: totalOf([], tile, weights, { x: 0, y: 0 }),
    issues,
  };
  if (surfaces.panels.length === 0 || H <= 0) return empty;

  // ── Where the pattern is set out from ──
  let anchor = anchorPoint(run, surfaces);
  if (!anchor) {
    issues.push({ panelId: surfaces.panels[0].panelId, message: 'The set-out point no longer exists — set out from the run centre.' });
    anchor = { at: { x: surfaces.width / 2, y: H / 2 } };
  }
  const frame: PatternFrame = { origin: anchor.at, angle: 0 };

  // ── Vertical: the ledger, or the alignment mode ──
  let lockY: number | undefined;
  let ledger: RunLayout['ledger'];
  if (run.startHeight !== undefined) {
    const courses = coursesOf(tile);
    if ('reason' in courses) {
      issues.push({ panelId: surfaces.panels[0].panelId, message: courses.reason });
    } else {
      // A course's bottom edge on the ledger: in engine space the tile's top
      // is at F.y + offsetY, its bottom `bottom` lower, and the ledger at H − s.
      // Reduced by whole double-periods so offset bonds keep their stagger.
      lockY = reduce(H - run.startHeight - courses.bottom - frame.origin.y, 2 * courses.pitch);
      ledger = { height: run.startHeight, bottomCourse: bottomCourse(run.startHeight, courses.pitch, courses.bottom) };
    }
  }

  // Alignment offsets, with "full tiles from this edge" for an edge anchor:
  // the axis across the edge takes a joint, the other keeps the mode (011).
  const aligned = (mode: 'center-tile' | 'center-grout', fullTiles: typeof anchor): { x: number; y: number } => {
    const { offsetX, offsetY } = computeAlignmentOffset({ width: 0, height: 0 }, tile, mode);
    let x = offsetX;
    let y = offsetY;
    if (fullTiles.fullTiles && fullTiles.edge === 'horizontal') y = tile.grout / 2;
    if (fullTiles.fullTiles && fullTiles.edge === 'vertical') x = tile.grout / 2;
    return { x, y: lockY ?? y };
  };

  // ── Segment 0 (and the whole run, when every corner wraps) ──
  const segs = segmentsOf(run, surfaces);
  const results = new Map<string, LayoutResult>();
  /** Each panel's frame and offset — what a re-lay and the joint lattice need */
  const placed = new Map<string, { frame: PatternFrame; offset: { x: number; y: number } }>();
  let firstOffset = { x: 0, y: 0 };

  // The vertical set-out comes from the whole run, so restarts cannot move it.
  // With one segment that search is also the answer.
  let y0: number;
  if (run.alignment === 'optimize') {
    const search = optimizeGroup(members({ panels: surfaces.panels }), tile, { ...config, weights, lockOffsetY: lockY }, 'optimize', frame, smallest(surfaces.panels));
    y0 = search.offset.y;
    firstOffset = search.offset;
    if (segs.length === 1) {
      segs[0].panels.forEach((p, i) => {
        results.set(p.panelId, search.layouts[i]);
        placed.set(p.panelId, { frame, offset: search.offset });
      });
    }
  } else {
    firstOffset = aligned(run.alignment, anchor);
    y0 = firstOffset.y;
  }

  segs.forEach((seg, k) => {
    if (seg.panels.every((p) => results.has(p.panelId))) return;
    // A restarted segment is set out about its own centre unless the anchor is on it.
    const own = k > 0 && !anchorInSegment(run, seg, anchor!.at);
    const first = seg.panels[0];
    const last = seg.panels[seg.panels.length - 1];
    const segFrame: PatternFrame = own
      ? { origin: { x: (first.x0 + last.x0 + last.width) / 2, y: frame.origin.y }, angle: 0 }
      : frame;
    let offset: { x: number; y: number };
    let layouts: LayoutResult[];
    if (run.alignment === 'optimize') {
      const search = optimizeGroup(members(seg), tile, { ...config, weights, lockOffsetY: y0 }, 'optimize', segFrame, smallest(seg.panels));
      offset = search.offset;
      layouts = search.layouts;
    } else {
      offset = own ? { x: aligned(run.alignment, { at: segFrame.origin }).x, y: y0 } : { x: firstOffset.x, y: y0 };
      layouts = layoutGroup(members(seg), tile, weights, segFrame, offset);
    }
    if (k === 0) firstOffset = offset;
    seg.panels.forEach((p, i) => {
      results.set(p.panelId, layouts[i]);
      placed.set(p.panelId, { frame: segFrame, offset });
    });
  });

  // ── The accent band (038): set out on the field as found above, which it does not move ──
  const { band: plan, issues: bandIssues } = planBand(run, surfaces);
  issues.push(...bandIssues);
  const band = plan && bandLayer(plan, run, weights, H);
  /** The band's tiles on each wall, and where a tile of it starts from the set-out line */
  const strips = new Map<string, LayoutResult>();
  const bandX = new Map<string, number>();
  const strip = (h: number) => ({ top: h - plan!.bottom - plan!.height, bottom: h - plan!.bottom });
  const layBand = (list: PanelSurface[]) => {
    let next = 0;
    for (const p of list) {
      if (!bandX.has(p.panelId)) continue;
      const r = band!.strips(p, placed.get(p.panelId)!.frame, bandX.get(p.panelId)!, next);
      next += r.tiles.length;
      strips.set(p.panelId, r);
    }
  };
  if (band) {
    segs.forEach((seg, k) => {
      const at = placed.get(seg.panels[0].panelId)!;
      const fromEdge = run.alignment !== 'optimize' && Boolean(anchor!.fullTiles) && anchor!.edge === 'vertical' && (k === 0 || anchorInSegment(run, seg, anchor!.at));
      const x = band.along({ panels: seg.panels, ...at, fromEdge });
      for (const p of seg.panels) {
        if (!plan.on.has(p.panelId)) continue;
        bandX.set(p.panelId, x);
        results.set(p.panelId, band.field(p, at.frame, at.offset));
      }
    });
    layBand(surfaces.panels);
  }
  /** The tiles a feature may be drilled in. With a band, only those of the part it is wholly in: a tile's outline runs on behind it. */
  const drillable = (p: PanelSurface, poly: Polygon): { tiles: LayoutResult['tiles']; band: boolean } => {
    const tiles = results.get(p.panelId)!.tiles;
    const mine = strips.get(p.panelId);
    if (!mine) return { tiles, band: false };
    const part = partAt(strip(p.height), plan!.gap, poly, HOLE_MARGIN);
    if (part === null) return { tiles: [], band: false };
    return part === 'band' ? { tiles: mine.tiles, band: true } : { tiles: tilesIn(tiles, strip(p.height), part), band: false };
  };

  // ── Drilled holes (AC-2.3) ──
  // A feature that sits inside one tile's face is drilled, not cut round: lay
  // that panel again with the feature left in the tile, at the same set-out.
  // The search above saw it as a cut — a small bias toward offsets that clear
  // valves, which is no bad thing.
  const drilled = new Set<string>();
  for (const p of surfaces.panels) {
    for (const f of p.features) {
      if (drillable(p, f.polygon).tiles.some((t) => insideFace(f.polygon, t.original))) drilled.add(f.id);
    }
  }
  let final = surfaces;
  if (drilled.size > 0) {
    final = runSurfaces(run, { drilled });
    for (const p of final.panels) {
      if (!p.drilled.length) continue;
      const { frame: f, offset } = placed.get(p.panelId)!;
      results.set(p.panelId, strips.has(p.panelId) ? band!.field(p, f, offset) : layoutGroup([{ room: p.room, origin: p.origin }], tile, weights, f, offset)[0]);
    }
    if (band) layBand(final.panels);
  }
  const holes: RunHole[] = [];
  for (const p of final.panels) {
    for (const id of p.drilled) {
      const poly = p.features.find((f) => f.id === id)!.polygon;
      const from = drillable(p, poly);
      const t = from.tiles.find((tt) => insideFace(poly, tt.original));
      if (!t) continue;
      const fb = boundingBox(poly);
      const tb = boundingBox(t.original);
      const source = run.panels[p.index].features.find((f) => f.id === id)!;
      holes.push({
        panelId: p.panelId,
        featureId: id,
        tileId: t.id,
        width: fb.maxX - fb.minX,
        height: fb.maxY - fb.minY,
        round: Boolean(source.round),
        // Room coordinates run y down: a tile's bottom edge is its maxY.
        fromLeft: (fb.minX + fb.maxX) / 2 - tb.minX,
        fromBottom: tb.maxY - (fb.minY + fb.maxY) / 2,
        ...(from.band ? { band: true as const } : {}),
      });
    }
  }

  const panels = final.panels.map((p) => {
    const { frame: f, offset } = placed.get(p.panelId)!;
    const above = strips.has(p.panelId) ? { above: offsetAbove(plan!, tile, H, f, offset) } : {};
    return { panelId: p.panelId, x0: p.x0, setOut: f.origin, offset, ...above, ...(p.top ? { slopes: slopes(p) } : {}), result: results.get(p.panelId)! };
  });
  // 032 — the insides of the niches that are laid, on the wall's final set-out.
  const interiors = final.panels.flatMap((p) =>
    p.features.flatMap(({ id }) => {
      const f = run.panels[p.index].features.find((q) => q.id === id)!;
      const { frame: fr } = placed.get(p.panelId)!;
      const own = panels[p.index];
      const offset = own.above && nicheAbove(plan!, f) ? own.above : own.offset;
      const n = layoutNiche(f, p, tile, weights, { frame: localFrame(fr, p.origin), offset });
      return n ? [n] : [];
    })
  );
  // 039 — the benches, on the courses their wall starts with.
  const benches = (surfaces.benches ?? []).map((b) => {
    const p = surfaces.panels.find((q) => q.panelId === b.panelId)!;
    const own = panels[p.index];
    return layoutBench(b, run.panels[p.index].bench!, p.height, tile, weights, { frame: localFrame(placed.get(b.panelId)!.frame, p.origin), offset: own.offset }, lowestOver(p, b.box.x, b.box.x + b.box.width));
  });
  // 043 — the caps of half walls. The course at the top is the band's field above it, where there is one.
  const caps = layoutCaps({ ...run, panels: run.panels.map((p, i) => ({ ...p, width: surfaces.panels[i].width })) }, panels, weights);
  const laid = final.panels.flatMap((p) => (strips.has(p.panelId) ? [{ panelId: p.panelId, result: strips.get(p.panelId)! }] : []));
  return {
    runId: run.id,
    panels,
    holes,
    ...(interiors.length ? { interiors } : {}),
    ...(plan ? { band: describeBand(plan, run, surfaces, laid, placed.get(surfaces.panels[0].panelId)!) } : {}),
    ...(benches.length ? { benches } : {}),
    ...(caps.length ? { caps } : {}),
    total: totalOf(panels.map((p) => p.result), tile, weights, firstOffset),
    ...(ledger ? { ledger } : {}),
    issues,
  };
}
