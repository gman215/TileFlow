/**
 * 042 — a straight flight of stairs, tiled. One tread and one riser are laid
 * and multiplied: every other step is the same. What each size means, and the
 * rules for offcuts and trim, are in `.claude/specs/042-stairs/design.md`.
 */
import { DEFAULT_OPTIMIZATION_CONFIG, tileFaceArea, type LayoutResult, type PlacedTile, type TileConfig } from '../types';
import { cutLabel, cutPieces, groupCuts, type CutGroup, type CutPiece } from '../cuts';
import { DEFAULT_KERF_MM } from '../cuts/reuse';
import { SLIVER_FRACTION } from '../cuts/quality';
import { computeAlignmentOffset } from '../patterns';
import { layoutGroup } from '../plan/group';
import { addUp, ROWS, sameTile } from '../walls/niche';

export const MAX_FLIGHTS = 5;
export const MAX_RISERS = 30;
/** What a size may be, mm */
export const STAIR_LIMITS = { width: [300, 6000], rise: [50, 400], run: [100, 1000], nosing: [0, 100], thickness: [0, 60] } as const;

export type StairSide = 'wall' | 'open';

/** Lengths mm, finished: tile to tile. */
export interface StairFlight {
  id: string;
  name: string;
  width: number;
  /** How many */
  risers: number;
  /** One riser: the top of a step to the top of the next */
  rise: number;
  /** The bottom one, when it is not the same */
  firstRise?: number;
  /** Nose to nose, level */
  run: number;
  /** How far a nose stands out past the riser under it */
  nosing: number;
  /** On top of a riser's tile: the tread's */
  thickness: number;
  /** The top step: the upper floor, or a tread of this flight */
  top: 'floor' | 'tread';
  /** What is tiled; one at least */
  treads: boolean;
  faces: boolean;
  tileConfig: TileConfig;
  /** The risers' own tile; absent = the same */
  riserTile?: TileConfig;
  left: StairSide;
  right: StairSide;
  /** How a nose and an open side are finished: a trim, or the tile's own edge (bullnose, mitre) */
  edge: 'trim' | 'tile';
  /** On the middle of the width; auto takes the wider side cut */
  align: 'auto' | 'tile' | 'joint';
  /** From there, to the right */
  shift?: number;
}

/** 'first' is a bottom riser of another height. */
export type StairFaceId = 'tread' | 'riser' | 'first';

export interface StairFace {
  id: StairFaceId;
  kind: 'tread' | 'riser';
  tileConfig: TileConfig;
  width: number;
  /** A tread's depth, back at the top and nose at the bottom; a riser tile's height */
  height: number;
  /** Steps that have it */
  times: number;
  result: LayoutResult;
  /** Where the tiles start, from the middle of the width */
  on: 'tile' | 'joint';
  /** Narrowest piece at the sides, and the last course's cut depth; null where the tile is whole */
  side: number | null;
  end: number | null;
  thinSide: boolean;
  thinEnd: boolean;
}

export type StairNote =
  | { id: 'uneven'; by: number }
  | { id: 'steep' | 'low' | 'short-run' | 'overhang' | 'no-riser'; mm: number };

export interface StairLayout {
  /** How many of each there are in the flight, tiled or not */
  treads: number;
  risers: number;
  /** All risers added up */
  total: number;
  treadDepth: number;
  faces: StairFace[];
  /** Counts and areas for the whole flight; null when not tiled. `tiles` is empty, and offcuts are shared. */
  tread: LayoutResult | null;
  riser: LayoutResult | null;
  /** The risers are in the treads' tile, and are bought with it */
  oneTile: boolean;
  /** The joints run on from tread to riser; null when only one of them is tiled */
  lined: boolean | null;
  /** To finish, mm: one front a riser, and the open sides */
  fronts: { count: number; length: number };
  openSides: number;
  /** Inside corners: the foot of each riser, and the sides against a wall */
  corners: number;
  notes: StairNote[];
}

export const stairTreads = (f: Pick<StairFlight, 'risers' | 'top'>): number => (f.top === 'tread' ? f.risers : f.risers - 1);
export const stairRise = (f: Pick<StairFlight, 'risers' | 'rise' | 'firstRise'>): number => (f.firstRise ?? f.rise) + (f.risers - 1) * f.rise;

const box = (t: { vertices: { x: number; y: number }[] }) => {
  const xs = t.vertices.map((v) => v.x);
  const ys = t.vertices.map((v) => v.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const LEN = 0.5;

/** The narrowest cut at the sides, and at the end away from the nose. */
function cutsOf(result: LayoutResult, width: number, endAt: number) {
  let side: number | null = null;
  let end: number | null = null;
  let thinSide = false;
  let thinEnd = false;
  for (const t of result.tiles) {
    if (t.isFull || t.isOutside) continue;
    const o = box(t.original);
    for (const p of piecesOf(t)) {
      const b = box(p);
      const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
      if (w < o.x1 - o.x0 - LEN && (b.x0 < LEN || b.x1 > width - LEN)) {
        side = Math.min(side ?? Infinity, w);
        if (w < (o.x1 - o.x0) * SLIVER_FRACTION) thinSide = true;
      }
      if (h < o.y1 - o.y0 - LEN && Math.min(Math.abs(b.y0 - endAt), Math.abs(b.y1 - endAt)) < LEN) {
        end = Math.min(end ?? Infinity, h);
        if (h < (o.y1 - o.y0) * SLIVER_FRACTION) thinEnd = true;
      }
    }
  }
  return { side, end, thinSide, thinEnd };
}
const piecesOf = (t: PlacedTile) => (t.pieces?.length ? t.pieces : [t.clipped]);

/** The joint line carries over: same tile across, joint and pattern. */
const linesUp = (a: TileConfig, b: TileConfig) =>
  ROWS.has(a.pattern) && (sameTile(a, b) || (a.pattern !== 'random-plank' && a.pattern === b.pattern && Math.abs(a.width - b.width) < 0.05 && Math.abs(a.grout - b.grout) < 0.05));

/** Tiles that pieces across a face one course deep come out of: side by side, and two along the tile — only its two edges can go at a nose. */
function tilesFor(pieces: { width: number }[], height: number, tile: TileConfig): number {
  const rows: number[] = [];
  for (const w of pieces.map((p) => Math.min(p.width, tile.width)).sort((a, b) => b - a)) {
    const i = rows.findIndex((used) => used + w <= tile.width + 1e-6);
    if (i < 0) rows.push(w + DEFAULT_KERF_MM);
    else rows[i] += w + DEFAULT_KERF_MM;
  }
  const deep = Math.min(2, Math.max(1, Math.floor((tile.height + DEFAULT_KERF_MM + 1e-6) / (height + DEFAULT_KERF_MM))));
  return Math.ceil(rows.length / deep);
}

/** `times` of a face, its cuts taken out of as few tiles as the rule allows. */
function allOf(face: StairFace): LayoutResult {
  const { result, tileConfig: tile, times } = face;
  const all = addUp(Array.from({ length: times }, () => result), tile);
  if (!ROWS.has(tile.pattern) || face.height > tile.height + LEN || all.cutTileCount === 0) return all;
  const pieces = cutPieces(result, tile);
  const need = (list: CutPiece[]) => tilesFor(Array.from({ length: times }, () => list).flat(), face.height, tile);
  if (all.variantCounts) {
    all.variantCounts.forEach((c, v) => (c.cut = need(pieces.filter((p) => p.variant === v))));
    all.cutTileCount = all.variantCounts.reduce((a, c) => a + c.cut, 0);
  } else all.cutTileCount = need(pieces);
  return waste(all, tile);
}
function waste(l: LayoutResult, tile: TileConfig): LayoutResult {
  const used = (l.fullTileCount + l.cutTileCount) * tileFaceArea(tile);
  return { ...l, wastePercentage: l.cutTileCount > 0 && used > 0 ? Math.max(0, 1 - l.totalTileArea / used) * 100 : 0 };
}

/** Lay a flight. Pure and quick: at most three faces. */
export function layoutStair(f: StairFlight): StairLayout {
  const weights = DEFAULT_OPTIMIZATION_CONFIG.weights;
  const treads = stairTreads(f);
  const treadDepth = f.run + f.nosing;
  const high = (rise: number) => Math.max(1, rise - f.thickness);
  const riserTile = f.riserTile ?? f.tileConfig;

  const lay = (id: StairFaceId, tile: TileConfig, height: number, times: number, on: 'tile' | 'joint'): StairFace => {
    const { offsetX } = computeAlignmentOffset({ width: 0, height: 0 }, tile, on === 'tile' ? 'center-tile' : 'center-grout');
    // A whole course at the nose of a tread and at the top of a riser, the same one of the pattern.
    const top = id === 'tread' ? height - tile.height : 0;
    const frame = { origin: { x: f.width / 2 + (f.shift ?? 0), y: top }, angle: 0 };
    const result = layoutGroup([{ room: { width: f.width, height }, origin: { x: 0, y: 0 } }], tile, weights, frame, { x: offsetX, y: 0 })[0];
    return { id, kind: id === 'tread' ? 'tread' : 'riser', tileConfig: tile, width: f.width, height, times, result, on, ...cutsOf(result, f.width, id === 'tread' ? 0 : height) };
  };
  const pick = (of: (on: 'tile' | 'joint') => StairFace): StairFace => {
    if (f.align !== 'auto') return of(f.align);
    const [a, b] = [of('tile'), of('joint')];
    const [ca, cb] = [a.side ?? Infinity, b.side ?? Infinity];
    const count = (x: StairFace) => x.result.fullTileCount + x.result.cutTileCount;
    return cb > ca + 1e-6 || (Math.abs(cb - ca) <= 1e-6 && count(b) < count(a)) ? b : a;
  };

  const faces: StairFace[] = [];
  const tread = f.treads && treads > 0 ? pick((on) => lay('tread', f.tileConfig, treadDepth, treads, on)) : null;
  if (tread) faces.push(tread);
  const first = f.firstRise !== undefined && Math.abs(f.firstRise - f.rise) > 0.01 ? f.firstRise : null;
  const lined = linesUp(f.tileConfig, riserTile);
  if (f.faces) {
    const same = f.risers - (first === null ? 0 : 1);
    const height = same > 0 ? high(f.rise) : high(first!);
    const riser = pick((on) => lay('riser', riserTile, height, Math.max(1, same), tread && lined ? tread.on : on));
    if (same > 0) faces.push(riser);
    if (first !== null) faces.push(lay('first', riserTile, high(first), 1, riser.on));
  }
  const sum = (kind: StairFace['kind'], tile: TileConfig): LayoutResult | null => {
    const list = faces.filter((x) => x.kind === kind);
    return list.length ? waste(addUp(list.map(allOf), tile), tile) : null;
  };

  const riserHeights = high(first ?? f.rise) + (f.risers - 1) * high(f.rise);
  const alongSide = (tread ? treads * treadDepth : 0) + (f.faces ? riserHeights : 0);
  const sides = (what: StairSide) => (f.left === what ? 1 : 0) + (f.right === what ? 1 : 0);
  const notes: StairNote[] = [];
  if (first !== null && Math.abs(first - f.rise) > 6) notes.push({ id: 'uneven', by: first - f.rise });
  if (Math.max(f.rise, first ?? 0) > 200) notes.push({ id: 'steep', mm: Math.max(f.rise, first ?? 0) });
  if (Math.min(f.rise, first ?? Infinity) < 100) notes.push({ id: 'low', mm: Math.min(f.rise, first ?? Infinity) });
  if (f.run < 230) notes.push({ id: 'short-run', mm: f.run });
  if (f.nosing > 40) notes.push({ id: 'overhang', mm: f.nosing });
  if (f.faces && Math.min(f.rise, first ?? Infinity) - f.thickness < 10) notes.push({ id: 'no-riser', mm: Math.min(f.rise, first ?? Infinity) });
  return {
    treads,
    risers: f.risers,
    total: stairRise(f),
    treadDepth,
    faces,
    tread: sum('tread', f.tileConfig),
    riser: sum('riser', riserTile),
    oneTile: !f.riserTile,
    lined: tread && f.faces ? lined : null,
    fronts: { count: f.risers, length: f.risers * f.width },
    openSides: sides('open') * alongSide,
    corners: (f.faces ? f.risers : f.risers - 1) * f.width + sides('wall') * alongSide,
    notes,
  };
}

/** A flight's edge trim, mm: 0 when the tile's own edge finishes it. */
export const stairTrim = (f: Pick<StairFlight, 'edge'>, l: Pick<StairLayout, 'fronts' | 'openSides'>): number => (f.edge === 'trim' ? l.fronts.length + l.openSides : 0);

/** Stock to buy for `count` fronts each in one piece, mm: what is left of a length too short for another is lost. */
export function frontStock(count: number, width: number, stock: number): number {
  const per = Math.floor(stock / width + 1e-6);
  return per >= 1 ? (count * stock) / per : count * width;
}

export interface StairCutGroup extends Omit<CutGroup, 'pieces' | 'tiles'> {
  face: StairFaceId;
  tileConfig: TileConfig;
  /** On one step; `count` is for the flight */
  each: number;
  times: number;
  /** One step's */
  pieces: CutPiece[];
}

/** The cuts, identical steps in one row; lettered on through the flight, treads first. */
export function stairCuts(l: Pick<StairLayout, 'faces'>, stepMM: number): StairCutGroup[] {
  let n = 0;
  return l.faces.flatMap((face) =>
    groupCuts(cutPieces(face.result, face.tileConfig), stepMM).map(({ tiles: _t, ...g }) => ({ ...g, label: cutLabel(n++), face: face.id, tileConfig: face.tileConfig, each: g.count, times: face.times, count: g.count * face.times }))
  );
}

/** What a face's pieces look like for the drawing: where step `i` (0 at the bottom) has it, mm along the stair and up. */
export function stairAt(f: StairFlight, face: 'tread' | 'riser', i: number): { z: number; y: number; height: number } {
  const first = f.firstRise ?? f.rise;
  const top = first + i * f.rise;
  if (face === 'tread') return { z: i * f.run, y: top, height: f.run + f.nosing };
  const bottom = i === 0 ? 0 : top - f.rise;
  return { z: i * f.run + f.nosing, y: bottom, height: Math.max(1, top - bottom - f.thickness) };
}

/** Tiles in all of a flight's steps, about: for a cap before anything is laid. */
export function stairTileCount(f: StairFlight): number {
  const of = (tile: TileConfig, h: number) => (f.width * h) / Math.max(1, tileFaceArea(tile));
  return (f.treads ? stairTreads(f) * of(f.tileConfig, f.run + f.nosing) : 0) + (f.faces ? of(f.riserTile ?? f.tileConfig, stairRise(f)) : 0);
}

export interface StairJoints {
  /** Joint centres across the course at the front, from the left edge and from the middle of the width (left is negative) */
  across: { fromLeft: number; fromMiddle: number }[];
  /** Level joints, from the front: a tread's nose, a riser's top */
  deep: number[];
  /** Other courses have their joints elsewhere */
  staggered: boolean;
}

/** Where to mark a face's joints; null where the pattern has no straight courses. */
export function stairJoints(face: Pick<StairFace, 'result' | 'tileConfig' | 'width' | 'height' | 'kind'>): StairJoints | null {
  if (!ROWS.has(face.tileConfig.pattern)) return null;
  const laid = face.result.tiles.filter((t) => !t.isOutside).map((t) => box(t.original));
  const from = (b: { y0: number; y1: number }) => (face.kind === 'tread' ? [face.height - b.y1, face.height - b.y0] : [b.y0, b.y1]);
  const rows = new Map<number, typeof laid>();
  for (const b of laid) {
    const at = Math.round(from(b)[0] * 10) / 10;
    rows.set(at, [...(rows.get(at) ?? []), b]);
  }
  const order = [...rows.keys()].sort((a, b) => a - b);
  const joints = (list: typeof laid) => {
    const s = [...list].sort((a, b) => a.x0 - b.x0);
    return s.slice(1).map((b, i) => (s[i].x1 + b.x0) / 2);
  };
  const front = joints(rows.get(order[0]) ?? []);
  return {
    across: front.map((x) => ({ fromLeft: x, fromMiddle: x - face.width / 2 })),
    deep: order.slice(1).map((at, i) => (from(rows.get(order[i])![0])[1] + from(rows.get(at)![0])[0]) / 2),
    staggered: order.slice(1).some((at) => {
      const other = joints(rows.get(at)!);
      return other.length !== front.length || other.some((x, i) => Math.abs(x - front[i]) > 0.5);
    }),
  };
}
