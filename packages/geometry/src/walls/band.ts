/**
 * 038 — one level accent band round a wall run: where it fits, what it leaves
 * of the field, and its own tiles. The field above it starts again on a full
 * course; the reasons are in `.claude/specs/038-wall-accent-band/design.md`.
 */

import polygonClipping from 'polygon-clipping';
import type { MultiPolygon } from 'polygon-clipping';
import type { BandLayout, LayoutResult, OptimizationWeights, PatternType, PlacedTile, Polygon, Room, RunIssue, RunLayout, TileConfig, Vec2, WallBand, WallRun } from '../types';
import { clipPolygon, prepareClipRegion, type ClipShape } from '../clipping';
import { roomGeom } from '../mix/geometry';
import { basketweaveBlock, computeAlignmentOffset, type PatternFrame } from '../patterns';
import { layoutGroup } from '../plan/group';
import { boundingBox } from '../utils/math';
import { addUp } from './niche';
import { lowestOver, panelOutline } from './top';
import type { PanelSurface, RunSurfaces } from './surface';

export const MAX_BAND_ROWS = 12;
/** Patterns that make whole rows; the engine lays anything else as a grid. */
export const BAND_PATTERNS = ['grid', 'offset-1/2', 'checkerboard'] as const satisfies readonly PatternType[];

/** Heights closer than this are one height, mm */
const ON = 0.05;
/** How much farther from the height asked for a new band goes to miss a valve, mm */
const VALVE_STEP = 200;
/** A course with less than this under the band is not there, mm */
const NOTHING = 0.5;

const COURSES = new Set<PatternType>(['grid', 'checkerboard', 'offset-1/2', 'offset-1/3', 'offset-1/4', 'random-plank']);

/** The field's level courses, or null for a pattern that has none: it runs on behind the band. */
export function levelCourses(tile: TileConfig): { pitch: number; bottom: number } | null {
  if (COURSES.has(tile.pattern)) return { pitch: tile.height + tile.grout, bottom: tile.height };
  if (tile.pattern === 'basketweave') {
    const { B, g } = basketweaveBlock(tile);
    return { pitch: B, bottom: B - g };
  }
  return null;
}

const rowsOf = (b: Pick<WallBand, 'rows'>) => Math.max(1, Math.min(MAX_BAND_ROWS, Math.round(b.rows) || 1));
/** The band's own height: its rows and the joints between them, mm */
export const bandHeight = (b: Pick<WallBand, 'rows' | 'tile'>): number => rowsOf(b) * b.tile.height + (rowsOf(b) - 1) * b.tile.grout;

export interface PlannedBand {
  tile: TileConfig;
  rows: number;
  bottom: number;
  height: number;
  gap: number;
  /** The walls it is on */
  on: Set<string>;
}

/** Where the band goes: on every wall that reaches its top, and why not on the rest. */
export function planBand(run: WallRun, surfaces: RunSurfaces): { band: PlannedBand | null; issues: RunIssue[] } {
  const b = run.band;
  if (!b?.on || surfaces.panels.length === 0) return { band: null, issues: [] };
  const height = bandHeight(b);
  const none = (message: string) => ({ band: null, issues: [{ panelId: surfaces.panels[0].panelId, message }] });
  if (!(b.tile.width > 0) || !(b.tile.height > 0) || !(b.bottom >= 0)) return none('The band has no size or height, so it is left out.');
  const fits = (p: PanelSurface) => b.bottom + height <= p.height + NOTHING;
  const on = surfaces.panels.filter(fits);
  if (on.length === 0) return none('The band does not fit under the top of any wall, so it is left out.');
  const pattern = (BAND_PATTERNS as readonly PatternType[]).includes(b.tile.pattern) ? b.tile.pattern : 'grid';
  return {
    band: { tile: { width: b.tile.width, height: b.tile.height, grout: b.tile.grout, pattern }, rows: rowsOf(b), bottom: b.bottom, height, gap: run.tileConfig.grout, on: new Set(on.map((p) => p.panelId)) },
    issues: surfaces.panels.filter((p) => !fits(p)).map((p) => ({ panelId: p.panelId, message: `Wall ${p.index + 1} ends below the top of the band, so the band is left off it.` })),
  };
}

/** A panel's strip in its own coordinates (y down). */
const strip = (b: Pick<PlannedBand, 'bottom' | 'height'>, p: { height: number }) => ({ top: p.height - b.bottom - b.height, bottom: p.height - b.bottom });

interface Parts {
  above: ClipShape | null;
  below: ClipShape | null;
  band: ClipShape | null;
  /** The panel less its openings, mm² */
  area: number;
}

/** What each part is clipped to. A door can cut one in two, so these are regions, not rooms. */
function partsOf(b: PlannedBand, p: PanelSurface): Parts {
  const geom = roomGeom(p.room);
  const box = { minX: 0, minY: 0, maxX: p.width, maxY: p.height };
  const { top, bottom } = strip(b, p);
  const between = (y0: number, y1: number): ClipShape | null => {
    if (y1 - y0 < 1e-6) return null;
    const cut: MultiPolygon = polygonClipping.intersection(geom, [[[-1, y0], [p.width + 1, y0], [p.width + 1, y1], [-1, y1], [-1, y0]]]);
    if (!cut.length) return null;
    const cs = prepareClipRegion(cut, box);
    if (p.room.slopes) cs.slopes = p.room.slopes;
    return cs;
  };
  return { above: between(-1, top - b.gap), below: between(bottom + b.gap, p.height + 1), band: between(top, bottom), area: prepareClipRegion(geom, box).area };
}

/** Parts of one tile as one layout, ids renumbered from `first`. */
function join(parts: LayoutResult[], tile: TileConfig, first = 0): LayoutResult {
  return { ...addUp(parts, tile), tiles: parts.flatMap((r) => r.tiles).map((t, i) => ({ ...t, id: first + i })) };
}

/** The course bottoms of a lattice, as heights: `s0 + k · pitch`. */
const coursesFrom = (H: number, frame: PatternFrame, offsetY: number, bottom: number) => H - (frame.origin.y + offsetY + bottom);

/** How the field above the band is set out: the next course in turn, its bottom edge a joint above the band. */
export function offsetAbove(b: PlannedBand, tile: TileConfig, H: number, frame: PatternFrame, offset: Vec2): Vec2 {
  const c = levelCourses(tile);
  if (!c) return offset;
  const s0 = coursesFrom(H, frame, offset.y, c.bottom);
  // The first course with nothing of it under the band.
  const k = Math.ceil((b.bottom - b.gap - NOTHING - s0) / c.pitch);
  const up = b.bottom + b.height + b.gap - (s0 + k * c.pitch);
  return { x: offset.x, y: offset.y - up };
}

/** The bottom edges that leave the course below the band whole, lowest first. */
export function bandHeights(run: Pick<WallRun, 'tileConfig' | 'panels' | 'band'>, layout: Pick<RunLayout, 'panels'>, height = run.band ? bandHeight(run.band) : 0): number[] {
  const c = levelCourses(run.tileConfig);
  const at = layout.panels[0];
  if (!c || !at) return [];
  const H = Math.max(...run.panels.map((p) => p.height));
  return heightsOn(c.pitch, coursesFrom(H, { origin: at.setOut, angle: 0 }, at.offset.y, c.bottom), height, H);
}
function heightsOn(pitch: number, s0: number, height: number, H: number): number[] {
  const out: number[] = [];
  // From the second course up: the one below must be all there.
  for (let k = Math.ceil((pitch - ON - s0) / pitch); s0 + k * pitch + height <= H + ON; k++) out.push(s0 + k * pitch);
  return out;
}
const nearest = (list: number[], to: number): number | undefined => (list.length ? list.reduce((a, v) => (Math.abs(v - to) < Math.abs(a - to) ? v : a)) : undefined);

/**
 * Where a new band starts (AC-1.2): the height nearest `want` that leaves the
 * course below whole, on as many walls and clear of as many windows and
 * niches as can be; then of valves and other fittings, if a course near by is. `want` itself where the pattern has no level joints.
 */
export function bandStart(run: WallRun, layout: RunLayout | undefined, band: Pick<WallBand, 'rows' | 'tile'>, want: number): number {
  const W = bandHeight(band);
  const H = Math.max(...run.panels.map((p) => p.height));
  const list = layout ? bandHeights(run, layout, W) : [];
  if (!list.length) return Math.max(0, Math.min(want, H - W));
  const crossed = (b: number, square: boolean) =>
    run.panels.reduce(
      (n, p) => n + p.features.filter((f) => (f.kind === 'niche' || f.kind === 'window') === square && f.y < b + W && f.y + (f.round ? f.width : f.height) > b).length,
      0
    );
  const against = (b: number) => run.panels.filter((p) => b + W > p.height).length + crossed(b, true);
  const byNear = [...list].sort((a, b) => against(a) - against(b) || Math.abs(a - want) - Math.abs(b - want));
  const best = byNear[0];
  // A course of small tile is worth moving for a valve; a course of large tile would leave the band far too low or high.
  const near = byNear.filter((b) => against(b) === against(best) && Math.abs(b - want) <= Math.abs(best - want) + VALVE_STEP);
  return near.reduce((a, b) => (crossed(b, false) < crossed(a, false) ? b : a), best);
}

/** Where square openings (windows, niches) cross a band on its wall: a drawing keeps these clear. Panel-local, as `b` is. */
export function bandOpenings(s: Pick<PanelSurface, 'features' | 'drilled'>, b: { top: number; bottom: number }): { x: number; y: number; width: number; height: number }[] {
  return s.features
    .filter((f) => f.polygon.vertices.length === 4 && !s.drilled.includes(f.id))
    .map((f) => boundingBox(f.polygon))
    .filter((r) => r.minY < b.bottom && r.maxY > b.top)
    .map((r) => ({ x: r.minX, y: Math.max(r.minY, b.top), width: r.maxX - r.minX, height: Math.min(r.maxY, b.bottom) - Math.max(r.minY, b.top) }));
}

/** 043 — the band's strip on a wall as drawn: a sloped top cuts its end. Panel coordinates (y down); more than one outline never. */
export function bandOutline(s: Pick<PanelSurface, 'width' | 'height' | 'top'>, b: { top: number; bottom: number }): Polygon {
  const strip: Polygon = { vertices: [{ x: 0, y: b.top }, { x: s.width, y: b.top }, { x: s.width, y: b.bottom }, { x: 0, y: b.bottom }] };
  return s.top ? clipPolygon(strip, panelOutline(s)) : strip;
}

/** Which part of a banded panel something is wholly in, or null when it runs across an edge. */
export function partAt(b: { top: number; bottom: number }, gap: number, poly: Polygon, clear = 0): 'above' | 'below' | 'band' | null {
  const { minY, maxY } = boundingBox(poly);
  if (minY >= b.top + clear && maxY <= b.bottom - clear) return 'band';
  if (maxY <= b.top - gap - clear) return 'above';
  if (minY >= b.bottom + gap + clear) return 'below';
  return null;
}

/** The field's tiles above or below the band: told by where they lie, not by their uncut outline, which runs on behind it. */
export const tilesIn = (tiles: PlacedTile[], b: { top: number; bottom: number }, part: 'above' | 'below'): PlacedTile[] =>
  tiles.filter((t) => {
    const { minY, maxY } = boundingBox(t.clipped);
    return (minY + maxY) / 2 < (b.top + b.bottom) / 2 === (part === 'above');
  });

/** One stretch of walls set out together, as `layoutRun` placed the field on it. */
export interface BandSegment {
  panels: PanelSurface[];
  frame: PatternFrame;
  offset: Vec2;
  /** Tile from this side of the set-out point (full tiles from an edge) */
  fromEdge: boolean;
}

/** Lays the banded walls; again, for a wall whose drilled features changed. */
export function bandLayer(b: PlannedBand, run: WallRun, weights: OptimizationWeights, H: number) {
  const tile = run.tileConfig;
  const parts = new Map<PanelSurface, Parts>();
  const of = (p: PanelSurface) => {
    let x = parts.get(p);
    if (!x) parts.set(p, (x = partsOf(b, p)));
    return x;
  };
  const lay = (p: PanelSurface, clip: ClipShape | null, t: TileConfig, frame: PatternFrame, offset: Vec2): LayoutResult[] => {
    const room: Room = p.room;
    return clip ? layoutGroup([{ room, origin: p.origin }], t, weights, frame, offset, [clip]) : [];
  };
  const field = (p: PanelSurface, frame: PatternFrame, offset: Vec2): LayoutResult => {
    const x = of(p);
    const above = offsetAbove(b, tile, H, frame, offset);
    const r = join([...lay(p, x.below, tile, frame, offset), ...lay(p, x.above, tile, frame, above)], tile);
    // The joints beside the band are the field's, so field and band are the wall.
    return { ...r, roomArea: x.area - (x.band?.area ?? 0), offsetX: offset.x, offsetY: offset.y };
  };
  const strips = (p: PanelSurface, frame: PatternFrame, x: number, first = 0): LayoutResult =>
    join(lay(p, of(p).band, b.tile, { origin: { x: frame.origin.x, y: H - b.bottom - b.height }, angle: 0 }, { x, y: 0 }), b.tile, first);

  /** Where a stretch's band tile starts from its set-out line (design, 5). */
  const along = (s: BandSegment): number => {
    const g = b.tile.grout;
    if (Math.abs(b.tile.width + g - tile.width - tile.grout) < 0.01) return s.offset.x + (g - tile.grout) / 2;
    if (s.fromEdge) return g / 2;
    const mode = (m: 'center-tile' | 'center-grout') => computeAlignmentOffset({ width: 0, height: 0 }, b.tile, m).offsetX;
    const [onTile, onJoint] = (['center-tile', 'center-grout'] as const).map((m) => {
      const t = addUp(s.panels.filter((p) => b.on.has(p.panelId)).map((p) => strips(p, s.frame, mode(m))), b.tile);
      return { x: mode(m), cut: t.cutTileCount ? t.smallestCutPiece : Infinity, tiles: t.fullTileCount + t.cutTileCount };
    });
    return onJoint.cut > onTile.cut + 1e-6 || (Math.abs(onJoint.cut - onTile.cut) <= 1e-6 && onJoint.tiles < onTile.tiles) ? onJoint.x : onTile.x;
  };
  return { field, strips, along };
}

/** The laid band with what is said about it. `lattice` is the field's below it. */
export function describeBand(
  b: PlannedBand,
  run: WallRun,
  surfaces: RunSurfaces,
  laid: { panelId: string; result: LayoutResult }[],
  lattice: { frame: PatternFrame; offset: Vec2 }
): BandLayout {
  const H = surfaces.height;
  const panels = laid.map((l) => ({ panelId: l.panelId, ...strip(b, surfaces.panels.find((p) => p.panelId === l.panelId)!), result: l.result }));
  const out: BandLayout = { tileConfig: b.tile, rows: b.rows, bottom: b.bottom, height: b.height, gap: b.gap, panels, total: addUp(laid.map((l) => l.result), b.tile), notes: [] };
  const c = levelCourses(run.tileConfig);
  if (c) {
    const s0 = coursesFrom(H, lattice.frame, lattice.offset.y, c.bottom);
    const top = b.bottom - b.gap;
    if (top > NOTHING) {
      const s = s0 + (Math.ceil((top - NOTHING - s0) / c.pitch) - 1) * c.pitch;
      const height = Math.min(c.bottom, top - Math.max(0, s));
      out.below = { height, whole: c.bottom };
    }
    if (!out.below || out.below.height < c.bottom - ON) {
      const to = nearest(heightsOn(c.pitch, s0, b.height, H), b.bottom);
      if (to !== undefined) out.lineUp = to;
    }
  }
  for (const p of surfaces.panels.filter((q) => b.on.has(q.panelId))) {
    if (lowestOver(p) < b.bottom + b.height - NOTHING) out.notes.push(`The sloped top of wall ${p.index + 1} cuts the band.`);
    for (const f of run.panels[p.index].features) {
      if (f.kind !== 'niche' || !p.features.some((q) => q.id === f.id)) continue;
      const high = f.round ? f.width : f.height;
      if (f.y >= b.bottom + b.height || f.y + high <= b.bottom) continue;
      const own = !f.interior?.tiled || f.interior.tile !== undefined;
      out.notes.push(
        f.y <= b.bottom && f.y + high >= b.bottom + b.height
          ? `The band stops at the niche on wall ${p.index + 1}.${own ? '' : ` Inside it, the joints follow the courses ${nicheAbove(b, f) ? 'above' : 'below'} the band.`}`
          : `The edge of the niche on wall ${p.index + 1} runs through the band: move one of them clear of the other.`
      );
    }
  }
  if (run.startHeight !== undefined && run.startHeight > b.bottom + ON && c) out.notes.push('The ledger is above the bottom of the band, so only the courses under the band follow it.');
  return out;
}

/** Whether a niche's joints are those above the band: the side its middle is on. */
export const nicheAbove = (b: { bottom: number; height: number }, f: { y: number; height: number }): boolean => f.y + f.height / 2 > b.bottom + b.height / 2;
