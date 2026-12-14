/**
 * 023 R4 — is this layout good? A pure reading of a `LayoutResult` in the
 * terms a tiler judges a set-out by: the smallest cut, thin cuts and where
 * they fall, and whether the cuts at opposite walls match.
 *
 * Every figure the guided check and the set-out cards show comes from here
 * (Constitution I); the client only words and formats it.
 */
import type { AlignmentMode, LayoutResult, OptimizationConfig, Polygon, Room, TileConfig, Vec2 } from '../types';
import { tileFaceArea } from '../types';
import { cutPieces, type CutPiece } from './index';
import { computeLayout, optimize } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { mixGeometry, insetPolygon } from '../mix/geometry';

/**
 * A cut narrower than this share of the tile side it was cut from is thin:
 * fragile to cut, likely to crack, and the first thing the eye finds on a
 * finished floor. The brief (004) applies the same fraction to the smallest
 * piece's *area*; for a straight cut the two agree. Here it is measured as a
 * length, because a corner piece 5 in × 11 in is small in area but is not a
 * sliver to anyone holding the cutter — and the check says the cut in inches.
 */
export const SLIVER_FRACTION = 1 / 3;

/** Within half a millimetre counts as the full side — the cut list's tolerance (012). */
const LEN_TOL = 0.5;

export type Side = 'top' | 'bottom' | 'left' | 'right';

/** Where a cut falls: next to a wall of the outline, or round a cut-out. */
export type CutSpot =
  | { kind: 'wall'; index: number; side?: Side }
  | { kind: 'cutout'; index: number };

export interface LayoutQuality {
  wastePct: number;
  fullCount: number;
  cutCount: number;
  /** The narrowest cut in the layout, mm, and where; null when nothing is cut */
  smallestCut: { mm: number; at: CutSpot } | null;
  /** Thin cut pieces: how many, the narrowest, and each place they fall (narrowest first) */
  thin: { count: number; smallestMm: number; at: CutSpot[] };
  /**
   * The narrowest cut meeting each side of the room's bounding box, mm, or null
   * where only full tiles meet it. Null as a whole when the tiles are not square
   * to the room (diagonal, herringbone, hexagon, a turned frame), where a cut
   * "at the left wall" has no single width.
   */
  sides: Record<Side, number | null> | null;
  /** Whether the cuts at the left/right and top/bottom walls match; null with `sides` */
  centred: { x: boolean; y: boolean } | null;
}

function outline(room: Room, grout = 0): { boundary: Polygon; holes: Polygon[] } {
  // 017 — a border against the walls: the field's edge is the border's inside joint.
  const b = room.mix?.border;
  if (b && b.inset <= grout) {
    const mg = mixGeometry(room, grout);
    const edge = mg?.border ? insetPolygon(mg.border.inner, grout) : null;
    if (edge) return { boundary: edge, holes: room.shape?.holes ?? [] };
  }
  if (room.shape) return { boundary: room.shape.boundary, holes: room.shape.holes };
  const { width: w, height: h } = room;
  return {
    boundary: { vertices: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] },
    holes: [],
  };
}

function bbox(poly: Polygon) {
  const xs = poly.vertices.map((v) => v.x);
  const ys = poly.vertices.map((v) => v.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function segDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Top / bottom / left / right for a wall square to the axes on the outline's box; else none. */
function sideOf(a: Vec2, b: Vec2, box: ReturnType<typeof bbox>): Side | undefined {
  const tol = 1;
  if (Math.abs(a.y - b.y) <= tol) {
    if (Math.abs(a.y - box.minY) <= tol) return 'top';
    if (Math.abs(a.y - box.maxY) <= tol) return 'bottom';
  }
  if (Math.abs(a.x - b.x) <= tol) {
    if (Math.abs(a.x - box.minX) <= tol) return 'left';
    if (Math.abs(a.x - box.maxX) <= tol) return 'right';
  }
  return undefined;
}

/** Each wall's side name (top / bottom / left / right) when it lies on the outline's box, square to it. */
export function wallSides(boundary: Polygon): (Side | undefined)[] {
  const box = bbox(boundary);
  const v = boundary.vertices;
  return v.map((a, i) => sideOf(a, v[(i + 1) % v.length], box));
}

/** The wall or cut-out edge nearest a point inside a piece. */
function spotOf(p: Vec2, shape: { boundary: Polygon; holes: Polygon[] }, box: ReturnType<typeof bbox>): CutSpot {
  let best: CutSpot = { kind: 'wall', index: 0 };
  let bestD = Infinity;
  const v = shape.boundary.vertices;
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    const d = segDistance(p, a, b);
    if (d < bestD) {
      bestD = d;
      const side = sideOf(a, b, box);
      best = side ? { kind: 'wall', index: i, side } : { kind: 'wall', index: i };
    }
  }
  shape.holes.forEach((h, hi) => {
    const hv = h.vertices;
    for (let i = 0; i < hv.length; i++) {
      const d = segDistance(p, hv[i], hv[(i + 1) % hv.length]);
      if (d < bestD) {
        bestD = d;
        best = { kind: 'cutout', index: hi };
      }
    }
  });
  return best;
}

const sameSpot = (a: CutSpot, b: CutSpot) => a.kind === b.kind && a.index === b.index;

/** True when every edge of the polygon runs along x or y. */
function axisAligned(poly: Polygon): boolean {
  const v = poly.vertices;
  return v.every((p, i) => {
    const q = v[(i + 1) % v.length];
    return Math.abs(q.x - p.x) <= 1e-6 || Math.abs(q.y - p.y) <= 1e-6;
  });
}

/**
 * A piece's cut: the dimensions short of the full tile are the cuts (a
 * straight cut has one, a corner or a notch two), measured in the tile's own
 * frame (012); the narrowest is its size. Null for a shave or an uncut piece.
 * A piece notched on every side (a ring round a column) is measured by its band.
 */
export function measureCut(piece: CutPiece, tile: TileConfig): { mm: number; thin: boolean } | null {
  if (piece.kind === 'shave') return null;
  // 017 — a multi-part piece carries its own tile's extents (Versailles sizes differ; a chevron is a parallelogram).
  const fullW = piece.full?.width ?? tile.width;
  const fullH = piece.full?.height ?? (tile.pattern === 'hexagon' ? (2 * tile.width) / Math.sqrt(3) : tile.height);
  const cuts: { mm: number; ratio: number }[] = [];
  if (piece.width < fullW - LEN_TOL) cuts.push({ mm: piece.width, ratio: piece.width / fullW });
  if (piece.height < fullH - LEN_TOL) cuts.push({ mm: piece.height, ratio: piece.height / fullH });
  if (cuts.length === 0) {
    // A tile notched round a cut-out on all sides keeps its full extents both
    // ways; what is left is a band round the hole. Its thickness is about the
    // widest circle that fits in it (012's label depth, twice over).
    if (piece.area >= (piece.full ? fullW * fullH : tileFaceArea(tile)) * (1 - 0.005)) return null;
    const band = piece.labelSize * Math.SQRT2;
    cuts.push({ mm: band, ratio: band / Math.min(fullW, fullH) });
  }
  const mm = Math.min(...cuts.map((c) => c.mm));
  const thin = cuts.some((c) => c.ratio < SLIVER_FRACTION);
  return { mm, thin };
}

export function layoutQuality(result: LayoutResult, tile: TileConfig, room: Room): LayoutQuality {
  const shape = outline(room, tile.grout);
  const box = bbox(shape.boundary);
  let smallestCut: LayoutQuality['smallestCut'] = null;
  const thinSpots: { mm: number; at: CutSpot }[] = [];
  let thinCount = 0;

  for (const piece of cutPieces(result, tile)) {
    const cut = measureCut(piece, tile);
    if (!cut) continue;
    const at = spotOf(piece.labelAt, shape, box);
    if (!smallestCut || cut.mm < smallestCut.mm) smallestCut = { mm: cut.mm, at };
    if (cut.thin) {
      thinCount++;
      const seen = thinSpots.find((s) => sameSpot(s.at, at));
      if (seen) seen.mm = Math.min(seen.mm, cut.mm);
      else thinSpots.push({ mm: cut.mm, at });
    }
  }
  thinSpots.sort((a, b) => a.mm - b.mm);

  // Cut widths at the four sides, read off the drawn pieces against their
  // uncut tiles — only meaningful when the tiles are square to the room.
  let sides: LayoutQuality['sides'] = null;
  const square = tile.pattern !== 'hexagon' && result.tiles.length > 0 && result.tiles.every((t) => axisAligned(t.original));
  if (square) {
    sides = { top: null, bottom: null, left: null, right: null };
    const take = (s: Side, mm: number) => {
      const cur = sides![s];
      sides![s] = cur === null ? mm : Math.min(cur, mm);
    };
    for (const t of result.tiles) {
      if (t.isFull) continue;
      const ob = bbox(t.original);
      const polys = t.pieces?.length ? t.pieces : [t.clipped];
      for (const poly of polys) {
        if (poly.vertices.length < 3) continue;
        const pb = bbox(poly);
        const w = pb.maxX - pb.minX;
        const h = pb.maxY - pb.minY;
        const cutX = w < ob.maxX - ob.minX - LEN_TOL;
        const cutY = h < ob.maxY - ob.minY - LEN_TOL;
        if (cutX && Math.abs(pb.minX - box.minX) <= 1) take('left', w);
        if (cutX && Math.abs(pb.maxX - box.maxX) <= 1) take('right', w);
        if (cutY && Math.abs(pb.minY - box.minY) <= 1) take('top', h);
        if (cutY && Math.abs(pb.maxY - box.maxY) <= 1) take('bottom', h);
      }
    }
  }
  const tol = Math.max(6.35, 0.02 * Math.max(tile.width, tile.height));
  const match = (a: number | null, b: number | null) => (a === null && b === null) || (a !== null && b !== null && Math.abs(a - b) <= tol);
  const centred = sides ? { x: match(sides.left, sides.right), y: match(sides.top, sides.bottom) } : null;

  return {
    wastePct: result.wastePercentage,
    fullCount: result.fullTileCount,
    cutCount: result.cutTileCount,
    smallestCut,
    thin: { count: thinCount, smallestMm: thinSpots[0]?.mm ?? 0, at: thinSpots.map((s) => s.at) },
    sides,
    centred,
  };
}

/** Above this many tiles a card shows its figures without a picture — the message would be megabytes. */
export const PREVIEW_TILE_CAP = 2500;

/** One set-out card, laid out: its figures, its check and a light picture. */
export interface SetOutOption {
  id: string;
  wastePct: number;
  fullCount: number;
  cutCount: number;
  quality: LayoutQuality;
  /**
   * The picture: polygons as flat [x0, y0, x1, y1, …] in layout mm, rounded to
   * 0.1 mm, split by how they are drawn. Empty above `PREVIEW_TILE_CAP` tiles.
   */
  preview: { full: number[][]; cut: number[][]; thin: number[][] } | null;
}

const flat = (p: Polygon) => p.vertices.flatMap((v) => [Math.round(v.x * 10) / 10, Math.round(v.y * 10) / 10]);

/**
 * Lay the room out for one card, exactly as the main pipeline would for that
 * alignment (`optimize` searches; a fixed alignment is placed), and read it.
 */
export function evaluateSetOut(
  id: string,
  room: Room,
  tile: TileConfig,
  config: OptimizationConfig,
  alignment: AlignmentMode
): SetOutOption {
  let result: LayoutResult;
  if (alignment === 'optimize') {
    result = optimize(room, tile, config).bestLayout;
  } else {
    const { offsetX, offsetY } = computeAlignmentOffset(room, tile, alignment);
    result = computeLayout(room, tile, offsetX, offsetY, config.weights);
  }
  const quality = layoutQuality(result, tile, room);
  let preview: SetOutOption['preview'] = null;
  if (result.tiles.length <= PREVIEW_TILE_CAP) {
    // Thin pieces, by tile and piece, from the same measurement the check uses.
    const thin = new Set<string>();
    for (const p of cutPieces(result, tile)) if (measureCut(p, tile)?.thin) thin.add(`${p.tileId}:${p.piece}`);
    preview = { full: [], cut: [], thin: [] };
    for (const t of result.tiles) {
      if (t.isFull) {
        preview.full.push(flat(t.original));
        continue;
      }
      const polys = t.pieces?.length ? t.pieces : [t.clipped];
      polys.forEach((poly, i) => {
        if (poly.vertices.length < 3) return;
        (thin.has(`${t.id}:${i}`) ? preview!.thin : preview!.cut).push(flat(poly));
      });
    }
  }
  return {
    id,
    wastePct: result.wastePercentage,
    fullCount: result.fullTileCount,
    cutCount: result.cutTileCount,
    quality,
    preview,
  };
}
