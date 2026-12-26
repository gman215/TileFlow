/**
 * 032 — a niche tiled inside: its back, sides, top, sill and shelves.
 *
 * Unfolded as a cross round the back. In the run's tile the back is the wall's
 * own lattice carried through the opening, so its joints meet the wall's; the
 * returns are straight strips on the back's joints with a tile edge at the
 * front. Why, and the sources: `.claude/specs/032-niche-interiors/design.md`.
 */

import type { BenchLayout, CapLayout, LayoutResult, NicheFace, NicheFaceKind, NicheLayout, OptimizationWeights, PatternType, RunLayout, TileConfig, Vec2, WallFeature, WallRun } from '../types';
import { tileFaceArea } from '../types';
import { cutLabel, cutPieces, groupCuts, type CutGroup, type CutPiece } from '../cuts';
import { DEFAULT_KERF_MM } from '../cuts/reuse';
import { computeAlignmentOffset, type PatternFrame } from '../patterns';
import { layoutGroup } from '../plan/group';
import type { PanelSurface } from './surface';

/** A 2×4 stud's depth, and what 020 drew before a niche had one, mm */
export const DEFAULT_NICHE_DEPTH = 89;
export const DEFAULT_SHELF_THICKNESS = 20;
export const MAX_SHELVES = 3;
/** Least clear height above, below and between shelves, mm */
const MIN_GAP = 10;

/** Laid in rows: its joints can be carried onto the returns. */
export const ROWS = new Set<PatternType>(['grid', 'checkerboard', 'offset-1/2', 'offset-1/3', 'offset-1/4', 'random-plank']);
/** Not one plain rectangle: no straight strip to rip, so the pattern itself goes round. */
const SHAPED = new Set<PatternType>(['hexagon', 'chevron', 'windmill', 'versailles']);

/** `n` shelves sharing the niche's height evenly: their undersides, up from its bottom. */
export function shelfHeights(n: number, height: number, thickness = DEFAULT_SHELF_THICKNESS): number[] {
  const gap = (height - n * thickness) / (n + 1);
  return Array.from({ length: n }, (_, i) => gap * (i + 1) + thickness * i);
}

/** A point on a face in panel coordinates (y down), and how deep in from the wall's face. */
export function nichePoint(face: Pick<NicheFace, 'kind' | 'at'>, depth: number, x: number, y: number): { x: number; y: number; depth: number } {
  const { at } = face;
  switch (face.kind) {
    case 'back':
      return { x: at.x + x, y: at.y + y, depth };
    case 'shelf-front':
      return { x: at.x + x, y: at.y + y, depth: 0 };
    case 'left':
      return { x: at.x, y: at.y + y, depth: x };
    case 'right':
      return { x: at.x, y: at.y + y, depth: depth - x };
    case 'sill':
    case 'shelf-top':
      return { x: at.x + x, y: at.y, depth: depth - y };
    default:
      return { x: at.x + x, y: at.y, depth: y };
  }
}

/**
 * Rectangles on whole W × H tiles, none turned: rows across the tile, pieces
 * side by side in a row — cuts a wet saw makes straight through. Tried both
 * ways round; the fewer tiles wins. A packing that works, so never short.
 */
export function packStrips(pieces: { width: number; height: number }[], W: number, H: number, kerf = DEFAULT_KERF_MM): { tile: number; x: number; y: number }[] {
  const pack = (size: (p: { width: number; height: number }) => [number, number], w: number, h: number) => {
    const order = pieces.map((p, i) => ({ i, a: Math.min(size(p)[0], w), b: Math.min(size(p)[1], h) })).sort((p, q) => q.b - p.b || q.a - p.a || p.i - q.i);
    const rows: { tile: number; at: number; used: number; h: number }[] = [];
    const filled: number[] = [];
    const out: { tile: number; along: number; up: number }[] = [];
    for (const p of order) {
      let row = rows.find((r) => r.used + p.a <= w + 1e-6 && p.b <= r.h + 1e-6);
      if (!row) {
        let tile = filled.findIndex((f) => f + p.b <= h + 1e-6);
        if (tile < 0) tile = filled.push(0) - 1;
        row = { tile, at: filled[tile], used: 0, h: p.b };
        filled[tile] += p.b + kerf;
        rows.push(row);
      }
      out[p.i] = { tile: row.tile, along: row.used, up: row.at };
      row.used += p.a + kerf;
    }
    return { tiles: filled.length, out };
  };
  const a = pack((p) => [p.width, p.height], W, H);
  const b = pack((p) => [p.height, p.width], H, W);
  return a.tiles <= b.tiles ? a.out.map((p) => ({ tile: p.tile, x: p.along, y: p.up })) : b.out.map((p) => ({ tile: p.tile, x: p.up, y: p.along }));
}

const countOf = (r: LayoutResult) => r.fullTileCount + r.cutTileCount;
export const sameTile = (a: TileConfig, b: TileConfig) =>
  a.width === b.width && a.height === b.height && a.grout === b.grout && a.pattern === b.pattern && a.angle === b.angle && a.seed === b.seed;

type Tally = { full: number; cut: number };
const addTally = <T extends Tally[]>(a: T | undefined, b: T | undefined): T | undefined =>
  !b ? a : !a ? (b.map((c) => ({ ...c })) as T) : (b.map((c, i) => ({ full: c.full + (a[i]?.full ?? 0), cut: c.cut + (a[i]?.cut ?? 0) })) as T);

/** Counts and areas added up; `tiles` stays empty. */
export function addUp(parts: LayoutResult[], tile: TileConfig): LayoutResult {
  const sum = (f: (r: LayoutResult) => number) => parts.reduce((a, r) => a + f(r), 0);
  const full = sum((r) => r.fullTileCount);
  const cut = sum((r) => r.cutTileCount);
  const laid = sum((r) => r.totalTileArea);
  const cuts = parts.filter((r) => r.cutTileCount > 0).map((r) => r.smallestCutPiece);
  let variants: LayoutResult['variantCounts'];
  let byPart: LayoutResult['partCounts'];
  for (const r of parts) {
    variants = addTally(variants, r.variantCounts);
    byPart = addTally(byPart, r.partCounts);
  }
  // Windmill and Versailles tiles are of several sizes: weigh the parts' own waste by what they laid.
  const used = byPart
    ? sum((r) => (r.wastePercentage < 100 ? r.totalTileArea / (1 - r.wastePercentage / 100) : 0))
    : (full + cut) * tileFaceArea(tile);
  return {
    tiles: [],
    fullTileCount: full,
    cutTileCount: cut,
    totalTileArea: laid,
    roomArea: sum((r) => r.roomArea),
    wastePercentage: cut > 0 && used > 0 ? Math.max(0, 1 - laid / used) * 100 : 0,
    smallestCutPiece: cuts.length ? Math.min(...cuts) : 0,
    optimizationScore: 0,
    offsetX: 0,
    offsetY: 0,
    ...(variants ? { variantCounts: variants } : {}),
    ...(byPart ? { partCounts: byPart } : {}),
  };
}

/** Of a tile or a joint on the middle of `length`, where the tile starts for the wider cut at the ends. */
export function centred(length: number, size: number, g: number): number {
  const pitch = size + g;
  const end = (start: number) => {
    const p = ((start % pitch) + pitch) % pitch;
    return p - g > 0.5 ? p - g : size;
  };
  const onTile = (length - size) / 2;
  const onJoint = (length + g) / 2;
  return end(onJoint) > end(onTile) + 1e-6 ? onJoint : onTile;
}

/** Whether straight strips can be ripped from the tile; else the pattern itself goes round. */
export const ripped = (tile: Pick<TileConfig, 'pattern'>): boolean => !SHAPED.has(tile.pattern);

/**
 * A narrow face as straight strips. `deep`: which way it runs away from the
 * edge that shows; `front`: which end that edge is. `joints` is where a tile
 * starts along the edge, or null for centred.
 */
export function strip(width: number, height: number, deep: 'x' | 'y', front: 'start' | 'end', joints: number | null, tile: TileConfig, weights: OptimizationWeights): LayoutResult {
  const reach = deep === 'x' ? width : height;
  const along = deep === 'x' ? height : width;
  const [into, other] = deep === 'x' ? [tile.width, tile.height] : [tile.height, tile.width];
  // One piece deep when either side of the tile reaches the back.
  const turn = into < reach && other >= reach;
  const t: TileConfig = {
    width: turn ? tile.height : tile.width,
    height: turn ? tile.width : tile.height,
    grout: tile.grout,
    pattern: tile.pattern === 'checkerboard' ? 'checkerboard' : 'grid',
  };
  const depthSide = turn ? other : into;
  const a = joints !== null && !turn ? joints : centred(along, turn ? into : other, tile.grout);
  const d = front === 'start' ? 0 : reach - depthSide;
  return layoutGroup([{ room: { width, height }, origin: { x: 0, y: 0 } }], t, weights, { origin: { x: 0, y: 0 }, angle: 0 }, deep === 'x' ? { x: d, y: a } : { x: a, y: d })[0];
}

/** Take off `total` the tiles saved by cutting these strips several from one. */
export function shareTiles(total: LayoutResult, strips: CutPiece[], tile: TileConfig): void {
  const saved = (list: CutPiece[]) => list.length - (list.length ? Math.max(...packStrips(list, tile.width, tile.height).map((p) => p.tile)) + 1 : 0);
  let less = 0;
  if (total.variantCounts) {
    total.variantCounts.forEach((c, v) => {
      const n = saved(strips.filter((p) => p.variant === v));
      c.cut -= n;
      less += n;
    });
  } else less = saved(strips);
  total.cutTileCount -= less;
  const used = countOf(total) * tileFaceArea(tile);
  total.wastePercentage = total.cutTileCount > 0 && used > 0 ? Math.max(0, 1 - total.totalTileArea / used) * 100 : 0;
}

/**
 * Lay a niche's inside, or null when it is not tiled. `lattice` is the wall's
 * final set-out as this panel sees it (panel coordinates, y down).
 */
export function layoutNiche(
  f: WallFeature,
  panel: Pick<PanelSurface, 'panelId' | 'height'>,
  runTile: TileConfig,
  weights: OptimizationWeights,
  lattice: { frame: PatternFrame; offset: Vec2 }
): NicheLayout | null {
  const inside = f.interior;
  if (f.kind !== 'niche' || f.round || !inside?.tiled || !(inside.depth > 0)) return null;
  const D = inside.depth;
  const { width: W, height: H } = f;
  const own = inside.tile && !sameTile(inside.tile, runTile) ? inside.tile : null;
  const tile = own ?? runTile;
  const box = { x: f.x, y: panel.height - f.y - H, width: W, height: H };
  const issues: string[] = [];

  // ── Shelves that fit, from the bottom ──
  const thickness = inside.shelfThickness ?? DEFAULT_SHELF_THICKNESS;
  const under: number[] = [];
  let clear = 0;
  [...(inside.shelves ?? [])].sort((a, b) => a - b).forEach((s, i) => {
    if (under.length >= MAX_SHELVES || !(thickness > 0) || s < clear + MIN_GAP - 1e-6 || s + thickness > H - MIN_GAP + 1e-6) {
      issues.push(`Shelf ${i + 1} does not fit in the niche, so it is left out`);
      return;
    }
    under.push(s);
    clear = s + thickness;
  });
  const shelves = under.map((s) => ({ y: box.y + H - s - thickness, thickness }));
  /** The spaces between them, from the bottom, panel coordinates */
  const spaces = Array.from({ length: shelves.length + 1 }, (_, i) => {
    const top = i < shelves.length ? shelves[i].y + thickness : box.y;
    const bottom = i === 0 ? box.y + H : shelves[i - 1].y;
    return { top, bottom };
  });

  // ── The back ──
  const backs = spaces.map((s) => ({ room: { width: W, height: s.bottom - s.top }, origin: { x: box.x, y: s.top } }));
  let frame = lattice.frame;
  let offset = lattice.offset;
  let laid: LayoutResult[];
  if (own) {
    frame = { origin: { x: box.x + W / 2, y: box.y + H / 2 }, angle: 0 };
    const tries = (['center-tile', 'center-grout'] as const).map((mode) => {
      const o = computeAlignmentOffset({ width: 0, height: 0 }, tile, mode);
      const at = { x: o.offsetX, y: o.offsetY };
      const results = layoutGroup(backs, tile, weights, frame, at);
      const t = addUp(results, tile);
      return { at, results, cut: t.cutTileCount ? t.smallestCutPiece : Infinity, tiles: countOf(t) };
    });
    const best = tries[1].cut > tries[0].cut + 1e-6 || (Math.abs(tries[1].cut - tries[0].cut) <= 1e-6 && tries[1].tiles < tries[0].tiles) ? tries[1] : tries[0];
    offset = best.at;
    laid = best.results;
  } else {
    laid = layoutGroup(backs, tile, weights, frame, offset);
  }
  const faces: NicheFace[] = laid.map((result, i) => ({ id: `back-${i}`, kind: 'back', index: i, at: backs[i].origin, width: W, height: backs[i].room.height, result }));

  // ── The returns ──
  const straight = !SHAPED.has(tile.pattern);
  /** Where a tile of the back starts, along the edge at panel height `y` (x), or anywhere (y) */
  const start = (space: number, axis: 'x' | 'y', y: number): number | null => {
    if (!ROWS.has(tile.pattern)) return null;
    let best: { d: number; v: number } | null = null;
    for (const t of laid[space].tiles) {
      const xs = t.original.vertices.map((p) => p.x);
      const ys = t.original.vertices.map((p) => p.y);
      const top = Math.min(...ys) + spaces[space].top;
      const d = Math.max(0, top - y, y - (Math.max(...ys) + spaces[space].top));
      if (!best || d < best.d - 1e-6) best = { d, v: axis === 'x' ? Math.min(...xs) : top - spaces[space].top };
    }
    return best?.v ?? null;
  };
  /**
   * `deep`: which way the face runs into the wall, and which end is the front.
   * `joints` is where a tile starts along the edge, in the face's coordinates.
   */
  const add = (kind: NicheFaceKind, index: number, at: Vec2, width: number, height: number, deep: 'x' | 'y', front: 'start' | 'end', joints: number | null) => {
    let result: LayoutResult;
    if (straight) result = strip(width, height, deep, front, joints, tile, weights);
    else {
      // Folded out flat beside the back, in the same lattice.
      const origin = kind === 'left' ? { x: at.x - D, y: at.y } : kind === 'top' || kind === 'shelf-under' ? { x: at.x, y: at.y - D } : at;
      result = layoutGroup([{ room: { width, height }, origin }], tile, weights, frame, offset)[0];
    }
    faces.push({ id: `${kind}-${index}`, kind, index, at, width, height, result });
  };
  spaces.forEach((s, i) => {
    const h = s.bottom - s.top;
    const rows = start(i, 'y', (s.top + s.bottom) / 2);
    add('left', i, { x: box.x, y: s.top }, D, h, 'x', 'start', rows);
    add('right', i, { x: box.x + W, y: s.top }, D, h, 'x', 'end', rows);
    const low = start(i, 'x', s.bottom);
    const high = start(i, 'x', s.top);
    if (i === 0) add('sill', 0, { x: box.x, y: s.bottom }, W, D, 'y', 'end', low);
    else {
      add('shelf-top', i - 1, { x: box.x, y: s.bottom }, W, D, 'y', 'end', low);
      add('shelf-front', i - 1, { x: box.x, y: s.bottom }, W, thickness, 'y', 'start', low);
    }
    if (i === spaces.length - 1) add('top', 0, { x: box.x, y: s.top }, W, D, 'y', 'start', high);
    else add('shelf-under', i, { x: box.x, y: s.top }, W, D, 'y', 'start', high);
  });

  // ── Tiles used: strips share them ──
  const total = addUp(faces.map((x) => x.result), tile);
  const pieces = total.cutTileCount;
  if (straight) shareTiles(total, faces.filter((x) => x.kind !== 'back').flatMap((x) => cutPieces(x.result, tile)), tile);
  return { panelId: panel.panelId, featureId: f.id, box, depth: D, tileConfig: tile, ownTile: own !== null, shelves, faces, total, pieces, issues };
}

/** One tile product of a run: what is laid in it, on the walls and inside the niches. */
export interface RunProduct {
  /** 'wall': the run's tile, with the insides laid in it. 'niche': another tile, inside niches only. 'band': 038's. 'bench': another tile, on benches only (039); a bench in a niche's or the band's tile is in that one. */
  kind: 'wall' | 'niche' | 'band' | 'bench' | 'cap';
  tileConfig: TileConfig;
  /** Counts and areas, insides included; `tiles` is empty. The run's tile keeps the walls' waste. */
  result: LayoutResult;
  /** The insides in it, with each one's area, mm² */
  niches: { panelId: string; featureId: string; area: number }[];
  /** 039 — the benches in it, likewise; absent without */
  benches?: { panelId: string; area: number }[];
  /** 043 — the caps in it, likewise */
  caps?: { panelId: string; area: number }[];
}

/** Benches by the tile they are in, the run's own first. */
export function benchesByTile<T extends { tileConfig: TileConfig; ownTile: boolean }>(benches: T[] = []): T[][] {
  const out: T[][] = [];
  for (const b of [...benches].sort((p, q) => Number(p.ownTile) - Number(q.ownTile))) {
    const g = out.find((o) => sameTile(o[0].tileConfig, b.tileConfig));
    if (g) g.push(b);
    else out.push([b]);
  }
  return out;
}

/** A run's tile products (032): each is ordered once, however many niches it is in. */
export function runProducts(run: Pick<WallRun, 'tileConfig'>, layout: Pick<RunLayout, 'total' | 'interiors' | 'band' | 'benches' | 'caps'>): RunProduct[] {
  const inside = layout.interiors ?? [];
  const refs = (list: NicheLayout[]) => list.map((n) => ({ panelId: n.panelId, featureId: n.featureId, area: n.total.roomArea }));
  const mine = inside.filter((n) => !n.ownTile);
  const seats = (layout.benches ?? []).filter((b) => !b.ownTile);
  const benchRefs = (list: BenchLayout[]) => (list.length ? { benches: list.map((b) => ({ panelId: b.panelId, area: b.total.roomArea })) } : {});
  const tops = (layout.caps ?? []).filter((c) => !c.ownTile);
  const capRefs = (list: CapLayout[]) => (list.length ? { caps: list.map((c) => ({ panelId: c.panelId, area: c.total.roomArea })) } : {});
  let result = layout.total;
  if (mine.length || seats.length || tops.length) {
    const all = addUp([layout.total, ...mine.map((n) => n.total), ...seats.map((b) => b.total), ...tops.map((c) => c.total)], run.tileConfig);
    // A run's total has no counts by part (014), and half a count would order short.
    const { partCounts: _p, ...sum } = all;
    result = {
      ...sum,
      ...(layout.total.partCounts ? { partCounts: all.partCounts } : {}),
      wastePercentage: layout.total.wastePercentage,
      smallestCutPiece: layout.total.smallestCutPiece,
      optimizationScore: layout.total.optimizationScore,
      offsetX: layout.total.offsetX,
      offsetY: layout.total.offsetY,
    };
  }
  const out: RunProduct[] = [{ kind: 'wall', tileConfig: run.tileConfig, result, niches: refs(mine), ...benchRefs(seats), ...capRefs(tops) }];
  const others: NicheLayout[][] = [];
  for (const n of inside.filter((x) => x.ownTile)) {
    const g = others.find((o) => sameTile(o[0].tileConfig, n.tileConfig));
    if (g) g.push(n);
    else others.push([n]);
  }
  for (const g of others) out.push({ kind: 'niche', tileConfig: g[0].tileConfig, result: addUp(g.map((n) => n.total), g[0].tileConfig), niches: refs(g) });
  // Last, so the niches' own lines stay where they were.
  if (layout.band) out.push({ kind: 'band', tileConfig: layout.band.tileConfig, result: layout.band.total, niches: [] });
  for (const g of benchesByTile(layout.benches?.filter((b) => b.ownTile))) {
    // In a niche's or the band's tile it is more of that product, rounded up with it once.
    const same = out.find((p, i) => i > 0 && sameTile(p.tileConfig, g[0].tileConfig));
    if (same) Object.assign(same, { result: addUp([same.result, ...g.map((b) => b.total)], same.tileConfig), ...benchRefs(g) });
    else out.push({ kind: 'bench', tileConfig: g[0].tileConfig, result: addUp(g.map((b) => b.total), g[0].tileConfig), niches: [], ...benchRefs(g) });
  }
  for (const g of benchesByTile(layout.caps?.filter((c) => c.ownTile))) {
    const same = out.find((p, i) => i > 0 && sameTile(p.tileConfig, g[0].tileConfig));
    if (same) Object.assign(same, { result: addUp([same.result, ...g.map((c) => c.total)], same.tileConfig), ...capRefs(g) });
    else out.push({ kind: 'cap', tileConfig: g[0].tileConfig, result: addUp(g.map((c) => c.total), g[0].tileConfig), niches: [], ...capRefs(g) });
  }
  return out;
}

export type NicheCutPiece = CutPiece & { featureId: string; faceId: string; face: NicheFaceKind };
export type NicheCutGroup = Omit<CutGroup, 'pieces' | 'tiles'> & { pieces: NicheCutPiece[] };

export interface NicheCutList {
  panelId: string;
  featureId: string;
  tileConfig: TileConfig;
  ownTile: boolean;
  groups: NicheCutGroup[];
}

/** The cuts inside each niche, lettered "nA", "nB" … on through the run so no letter is used twice. */
export function nicheCuts(layout: Pick<RunLayout, 'interiors'>, stepMM: number): NicheCutList[] {
  let next = 0;
  return (layout.interiors ?? []).map((n) => {
    const pieces: NicheCutPiece[] = n.faces.flatMap((x) => cutPieces(x.result, n.tileConfig).map((p) => ({ ...p, featureId: n.featureId, faceId: x.id, face: x.kind })));
    const groups = groupCuts(pieces, stepMM).map(({ tiles: _t, ...g }) => ({ ...g, label: `n${cutLabel(next++)}` })) as NicheCutGroup[];
    return { panelId: n.panelId, featureId: n.featureId, tileConfig: n.tileConfig, ownTile: n.ownTile, groups };
  });
}
