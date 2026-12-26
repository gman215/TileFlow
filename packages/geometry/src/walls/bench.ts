/**
 * 039 — a bench's faces, laid. In the run's tile the wall's own lattice runs
 * on over it; a tile of its own is centred, with a full course at the front's
 * top edge. Why: `.claude/specs/039-benches-and-curbs/design.md`, 3.
 */
import type { BenchFace, BenchFaceKind, BenchLayout, LayoutResult, OptimizationWeights, RunLayout, TileConfig, Vec2, WallBench } from '../types';
import { cutPieces, groupCuts, type CutGroup, type CutPiece } from '../cuts';
import { computeAlignmentOffset, type PatternFrame } from '../patterns';
import { layoutGroup } from '../plan/group';
import { levelCourses } from './band';
import type { PlannedBench } from './bench-plan';
import { addUp, benchesByTile, ROWS, sameTile, strip } from './niche';

export { benchSpan, planBenches, type PlannedBench } from './bench-plan';

/** A height closer than this to a joint is on it, mm */
const ON = 0.05;
/** Lowest bench offered when lining one up, mm */
const LOW = 200;

/** A point on a face: panel coordinates (y down), and how far out from the wall. */
export function benchPoint(b: Pick<BenchLayout, 'box' | 'depth' | 'slab'>, face: BenchFaceKind, x: number, y: number): { x: number; y: number; out: number } {
  const top = b.box.y + (b.slab ?? 0);
  switch (face) {
    case 'top':
      return { x: b.box.x + x, y: b.box.y, out: y };
    case 'front':
      return { x: b.box.x + x, y: top + y, out: b.depth };
    case 'left':
      return { x: b.box.x, y: top + y, out: x };
    case 'right':
      return { x: b.box.x + b.box.width, y: top + y, out: b.depth - x };
  }
}

/** Where a bottom edge of a level course is, panel coordinates, and how far to the next. */
function courses(tile: TileConfig, at: { frame: PatternFrame; offset: Vec2 }): { first: number; pitch: number } | null {
  const c = levelCourses(tile);
  return c && { first: at.frame.origin.y + at.offset.y + c.bottom, pitch: c.pitch };
}

/** Lay one bench. `lattice` is the wall's set-out as its panel sees it (panel coordinates, y down). */
export function layoutBench(
  b: PlannedBench,
  spec: Pick<WallBench, 'tile'>,
  panelHeight: number,
  runTile: TileConfig,
  weights: OptimizationWeights,
  lattice: { frame: PatternFrame; offset: Vec2 },
  /** 043 — how high the wall is over the bench, where its top slopes */
  under = panelHeight
): BenchLayout {
  const own = spec.tile && !sameTile(spec.tile, runTile) ? spec.tile : null;
  const tile = own ?? runTile;
  const { x, width: W, height: H } = b.box;
  const D = b.depth;
  const edge = b.box.y + (b.slab ?? 0);
  const high = H - (b.slab ?? 0);

  const lay = (at: { frame: PatternFrame; offset: Vec2 }): BenchFace[] => {
    const on = (id: BenchFaceKind, width: number, height: number, origin: Vec2): BenchFace => ({
      id,
      width,
      height,
      result: layoutGroup([{ room: { width, height }, origin }], tile, weights, at.frame, at.offset)[0],
    });
    const faces: BenchFace[] = [];
    if (!b.slab) {
      // The course next above the front, brought down so its lower edge is the bench's.
      const c = courses(tile, at);
      const last = c ? c.first + Math.floor((edge - c.first + ON) / c.pitch) * c.pitch : edge;
      const top = on('top', W, D, { x, y: last - D });
      // One tile on end, when that reaches the wall and takes fewer.
      const turned = ROWS.has(tile.pattern) && tile.height < D && tile.width >= D ? strip(W, D, 'y', 'end', null, tile, weights) : null;
      const count = (r: LayoutResult) => r.fullTileCount + r.cutTileCount;
      faces.push(turned && count(turned) < count(top.result) ? { ...top, result: turned } : top);
    }
    faces.push(on('front', W, high, { x, y: edge }));
    if (b.left) faces.push(on('left', D, high, { x: x - D, y: edge }));
    if (b.right) faces.push(on('right', D, high, { x: x + W, y: edge }));
    return faces;
  };

  let faces: BenchFace[];
  if (own) {
    const frame: PatternFrame = { origin: { x: x + W / 2, y: edge }, angle: 0 };
    const [onTile, onJoint] = (['center-tile', 'center-grout'] as const).map((mode) => {
      const f = lay({ frame, offset: { x: computeAlignmentOffset({ width: 0, height: 0 }, own, mode).offsetX, y: 0 } });
      const front = f.find((q) => q.id === 'front')!.result;
      const all = addUp(f.map((q) => q.result), own);
      return { f, cut: front.cutTileCount ? front.smallestCutPiece : Infinity, tiles: all.fullTileCount + all.cutTileCount };
    });
    faces = onJoint.cut > onTile.cut + 1e-6 || (Math.abs(onJoint.cut - onTile.cut) <= 1e-6 && onJoint.tiles < onTile.tiles) ? onJoint.f : onTile.f;
  } else faces = lay(lattice);

  // A wall course ends on the bench's top when a bottom edge is there.
  const c = courses(runTile, lattice);
  let lineUp: number | undefined;
  if (c) {
    const k = Math.round((b.box.y - c.first) / c.pitch);
    const near = [k - 1, k, k + 1].map((n) => panelHeight - (c.first + n * c.pitch)).filter((h) => h >= LOW && h < under - c.pitch / 2);
    const to = near.sort((p, q) => Math.abs(p - H) - Math.abs(q - H))[0];
    if (to !== undefined && Math.abs(to - H) > ON) lineUp = to;
  }
  return {
    panelId: b.panelId,
    box: b.box,
    depth: D,
    ...(b.slab ? { slab: b.slab } : {}),
    tileConfig: tile,
    ownTile: own !== null,
    faces,
    total: addUp(faces.map((f) => f.result), tile),
    ...(lineUp !== undefined ? { lineUp } : {}),
  };
}

export type BenchCutPiece = CutPiece & { panelId: string; faceId: BenchFaceKind };
export type BenchCutGroup = Omit<CutGroup, 'pieces'> & { pieces: BenchCutPiece[] };

/** The cuts of the benches in one tile. */
export interface BenchCutList {
  tileConfig: TileConfig;
  ownTile: boolean;
  /** The walls these benches are on */
  panelIds: string[];
  groups: BenchCutGroup[];
}

/** Bench cuts, lettered "s1", "s2" … on through the run. */
export function benchCuts(layout: Pick<RunLayout, 'benches'>, stepMM: number): BenchCutList[] {
  let next = 1;
  return benchesByTile(layout.benches).map((list) => {
    const pieces = list.flatMap((b) => b.faces.flatMap((f) => cutPieces(f.result, b.tileConfig).map((p) => ({ ...p, panelId: b.panelId, faceId: f.id }))));
    const groups = (groupCuts(pieces, stepMM) as BenchCutGroup[]).map((g) => ({ ...g, label: `s${next++}` }));
    return { tileConfig: list[0].tileConfig, ownTile: list[0].ownTile, panelIds: list.map((b) => b.panelId), groups };
  });
}
