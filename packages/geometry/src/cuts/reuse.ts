/**
 * 015 R4 — offcut reuse, counted conservatively.
 *
 * Every cut in the cut list costs a whole tile. On site, a straight cut along
 * one wall often leaves a strip wide enough to make a cut along another; this
 * counts how many cut pieces could come from such a strip, so the user sees
 * "tiles needed with reuse" beside the order.
 *
 * Deliberately small (design.md): only a straight cut's leftover is counted —
 * a rectangle, the tile's full side by what is left after the piece and the
 * saw kerf — and only straight or two-cut (corner) pieces are taken from it.
 * Angled, notched and shave pieces, tiles split in two, and hexagons neither
 * give nor take. One generation: a leftover makes one piece and what remains
 * of it is not counted. The matching is greedy, so the count is a lower bound
 * on what reuse saves — every match it reports is a cut that really fits.
 */
import type { LayoutResult, PatternType, RunLayout, TileConfig } from '../types';
import { cutPieces, type CutPiece } from './index';
import { wallCutPieces } from '../walls/slant';

/** A wet saw's blade plus a little for a clean edge. */
export const DEFAULT_KERF_MM = 3;

/** Lengths closer than this fit — the cut list's own tolerance. */
const LEN_TOL = 0.5;

export interface PieceRef {
  /** Which piece list the piece came from (a run's panel) */
  set: number;
  tileId: number;
  piece: number;
}

export interface OffcutMatch {
  /** The straight cut whose leftover is used */
  from: PieceRef;
  /** The piece cut from that leftover */
  to: PieceRef;
}

export interface OffcutReuse {
  /** Saw kerf allowed per cut, mm */
  kerf: number;
  /** Distinct tiles cut — what the order counts */
  cutTiles: number;
  /** Pieces that can come from another cut's offcut: tiles saved */
  saved: number;
  /** `saved` per colour in a two-colour pattern, light then dark */
  savedByVariant?: number[];
  matches: OffcutMatch[];
}

interface Candidate {
  ref: PieceRef;
  p: CutPiece;
  /** Index into the sorted tile list — a tile is used once, as donor or receiver */
  tile: number;
}

/**
 * Which pieces can share offcuts. `sets` are piece lists of one product that
 * may be cut from each other's leftovers: one room's `cutPieces`, or each
 * panel of one wall run (tile ids repeat between panels; the set index keeps
 * them apart). Never pass two rooms or two products together.
 */
export function offcutReuse(
  sets: CutPiece[][],
  tile: { width: number; height: number; pattern: PatternType },
  options: { kerf?: number } = {}
): OffcutReuse {
  const kerf = Math.max(0, options.kerf ?? DEFAULT_KERF_MM);
  const W = tile.width;
  const H = tile.height;
  const square = Math.abs(W - H) <= LEN_TOL;

  // Tiles and how many pieces each was cut into.
  const piecesPerTile = new Map<string, number>();
  const tileKey = (set: number, tileId: number) => `${set}:${tileId}`;
  sets.forEach((pieces, set) => {
    for (const p of pieces) piecesPerTile.set(tileKey(set, p.tileId), (piecesPerTile.get(tileKey(set, p.tileId)) ?? 0) + 1);
  });
  const cutTiles = piecesPerTile.size;
  const variants = sets.some((s) => s.some((p) => p.variant !== undefined));

  const result = (matches: OffcutMatch[], savedByVariant: number[]): OffcutReuse => ({
    kerf,
    cutTiles,
    saved: matches.length,
    ...(variants ? { savedByVariant } : {}),
    matches,
  });
  // A hexagon's leftover is not a rectangle; nothing here models it.
  // 017 — several sizes or hands: an offcut from one is not the other's tile.
  const multi = tile.pattern === 'chevron' || tile.pattern === 'windmill' || tile.pattern === 'versailles';
  if (tile.pattern === 'hexagon' || multi || !(W > 0) || !(H > 0)) return result([], [0, 0]);

  // Only single-piece tiles: a tile split in two by a doorway is needed whole
  // for its other piece anyway, and its leftover is not one strip.
  const single: Candidate[] = [];
  const tileIndex = new Map<string, number>();
  sets.forEach((pieces, set) => {
    for (const p of pieces) {
      const key = tileKey(set, p.tileId);
      if (piecesPerTile.get(key) !== 1) continue;
      if (!tileIndex.has(key)) tileIndex.set(key, tileIndex.size);
      single.push({ ref: { set, tileId: p.tileId, piece: p.piece }, p, tile: tileIndex.get(key)! });
    }
  });
  const byRef = (a: Candidate, b: Candidate) => a.ref.set - b.ref.set || a.ref.tileId - b.ref.tileId || a.ref.piece - b.ref.piece;

  // Donors: a straight cut leaves the tile's full side × what is left of the other.
  const donors: { c: Candidate; w: number; h: number }[] = [];
  for (const c of single) {
    if (c.p.kind !== 'straight') continue;
    const fullW = Math.abs(c.p.width - W) <= LEN_TOL;
    const fullH = Math.abs(c.p.height - H) <= LEN_TOL;
    let w = 0;
    let h = 0;
    if (fullH && !fullW) {
      w = W - c.p.width - kerf;
      h = H;
    } else if (fullW && !fullH) {
      w = W;
      h = H - c.p.height - kerf;
    }
    if (w > LEN_TOL && h > LEN_TOL) donors.push({ c, w, h });
  }
  // Smallest leftover first, so each piece takes the tightest strip it fits.
  donors.sort((a, b) => a.w * a.h - b.w * b.h || byRef(a.c, b.c));

  // Receivers: straight and two-cut pieces. Those that cannot give a strip
  // themselves (corners, cuts with no useful leftover) go first — taking one
  // costs no other match — then the biggest, the hardest to place.
  const isDonor = new Set(donors.map((d) => d.c.tile));
  const receivers = single
    .filter((c) => c.p.kind === 'straight' || c.p.kind === 'corner')
    .sort((a, b) => Number(isDonor.has(a.tile)) - Number(isDonor.has(b.tile)) || b.p.area - a.p.area || byRef(a, b));

  const fits = (p: CutPiece, w: number, h: number) =>
    (p.width <= w + LEN_TOL && p.height <= h + LEN_TOL) || (square && p.width <= h + LEN_TOL && p.height <= w + LEN_TOL);

  const usedTile = new Set<number>();
  const matches: OffcutMatch[] = [];
  const savedByVariant = [0, 0];
  for (const r of receivers) {
    if (usedTile.has(r.tile)) continue;
    const d = donors.find(
      (d) => !usedTile.has(d.c.tile) && d.c.tile !== r.tile && d.c.p.variant === r.p.variant && fits(r.p, d.w, d.h)
    );
    if (!d) continue;
    usedTile.add(d.c.tile);
    usedTile.add(r.tile);
    matches.push({ from: d.c.ref, to: r.ref });
    savedByVariant[r.p.variant ?? 0]++;
  }
  return result(matches, savedByVariant);
}

/** One room's reuse. */
export function layoutOffcutReuse(result: LayoutResult, tile: TileConfig, options?: { kerf?: number }): OffcutReuse {
  return offcutReuse([cutPieces(result, tile)], tile, options);
}

/** One wall run's reuse, across its walls — one job, one product. */
export function runOffcutReuse(layout: RunLayout, tile: TileConfig, options?: { kerf?: number }): OffcutReuse {
  return offcutReuse(
    layout.panels.map((p) => wallCutPieces(p.result, tile, p.slopes)),
    tile,
    options
  );
}
