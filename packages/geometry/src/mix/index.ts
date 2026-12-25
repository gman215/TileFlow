/**
 * 017 R2, R3 — the border band and the rug, laid apart from the field with
 * their own tile products. Placed, never searched: a border is set out from
 * the middle of each wall's run, a rug from its own centre. The field itself
 * is laid by the usual pipeline on a clip shape that keeps clear of these
 * (`prepareClipShape` with a mix).
 */
import type { MultiPolygon } from 'polygon-clipping';
import type { BandSpec, LayoutResult, OptimizationWeights, Polygon, RegionLayout, Room, TileConfig, TilePolygon } from '../types';
import { DEFAULT_OPTIMIZATION_CONFIG, tileFaceArea } from '../types';
import { prepareClipRegion } from '../clipping';
import { layoutBaseboard } from '../baseboard/layout';
import { computeAlignmentOffset } from '../patterns';
import { computeLayout, layoutFromTiles } from '../optimization';
import { layoutCurb } from '../shower/curb';
import { boundingBox, shapeArea, rectShape } from '../utils/math';
import { bandPieces, bandWidth, mixGeometry, polygonClipping, ring, roomGeom, type BandPiece, type MixGeometry } from './geometry';

export { insetPolygon, bandPieces, bandWidth, mixGeometry, fieldGeom, type BandPiece, type MixGeometry } from './geometry';

const W0: OptimizationWeights = DEFAULT_OPTIMIZATION_CONFIG.weights;

/** The band's tile as a product: its long side along the band (`width`), short across. */
export function bandTile(b: BandSpec, grout: number): TileConfig {
  return { width: Math.max(b.width, b.height), height: Math.min(b.width, b.height), grout, pattern: 'grid' };
}

/** Several partial layouts (one per wall, say) as one, ids renumbered. */
export function mergeResults(parts: LayoutResult[], tile: TileConfig): LayoutResult {
  const tiles = parts.flatMap((p) => p.tiles).map((t, i) => ({ ...t, id: i }));
  const full = parts.reduce((n, p) => n + p.fullTileCount, 0);
  const cut = parts.reduce((n, p) => n + p.cutTileCount, 0);
  const area = parts.reduce((n, p) => n + p.totalTileArea, 0);
  const roomArea = parts.reduce((n, p) => n + p.roomArea, 0);
  const cuts = parts.filter((p) => p.cutTileCount > 0).map((p) => p.smallestCutPiece);
  const laid = tiles.reduce((n, t) => n + t.originalArea, 0);
  const waste = cut > 0 && laid > 0 ? Math.abs(1 - area / laid) * 100 : 0;
  const face = tileFaceArea(tile);
  return {
    tiles,
    fullTileCount: full,
    cutTileCount: cut,
    totalTileArea: area,
    roomArea,
    wastePercentage: waste,
    smallestCutPiece: cuts.length ? Math.min(...cuts) : 0,
    optimizationScore: (cut === 0 ? 1 : face > 0 ? Math.min(...cuts) / face : 0) * W0.alpha - (waste / 100) * W0.beta,
    offsetX: 0,
    offsetY: 0,
  };
}

/**
 * Lay a band: in each wall's piece, rows of the band tile along the wall,
 * joints set out from the piece's middle, clipped to the piece ∩ `within`.
 */
export function layBand(pieces: BandPiece[], tile: TileConfig, rows: number, within: MultiPolygon): LayoutResult {
  const L = tile.width;
  const Wd = tile.height;
  const g = tile.grout;
  const n = Math.max(1, Math.min(4, Math.round(rows)));
  const results: LayoutResult[] = [];
  for (const p of pieces) {
    const geom = polygonClipping.intersection([[ring(p.polygon)]], within);
    if (!geom.length) continue;
    const bb = boundingBox(p.polygon);
    const cs = prepareClipRegion(geom, bb);
    const mid = (p.from + p.to) / 2;
    const step = L + g;
    const kMin = Math.floor((p.from - mid - L / 2) / step) - 1;
    const kMax = Math.ceil((p.to - mid + L / 2) / step) + 1;
    const polys: TilePolygon[] = [];
    for (let r = 0; r < n; r++) {
      const b0 = r * (Wd + g);
      for (let k = kMin; k <= kMax; k++) {
        const a0 = mid - L / 2 + k * step;
        const at = (a: number, b: number) => ({ x: p.origin.x + p.u.x * a + p.n.x * b, y: p.origin.y + p.u.y * a + p.n.y * b });
        polys.push({ vertices: [at(a0, b0), at(a0 + L, b0), at(a0 + L, b0 + Wd), at(a0, b0 + Wd)] });
      }
    }
    results.push(layoutFromTiles(polys, cs, tile, W0, 0, 0));
  }
  return mergeResults(results, tile);
}

/**
 * The room's border, rug and frame, each with its own tile, and the floor's
 * whole area. Empty when the room has no mix (or none of it fits — the
 * reasons are in `issues`).
 */
export function layoutMix(room: Room, field: TileConfig): { regions: RegionLayout[]; floorArea: number; issues: string[] } {
  const shape = room.shape ?? rectShape(room.width, room.height);
  const floorArea = shapeArea(shape);
  const mg = mixGeometry(room, field.grout);
  if (!mg) return { regions: [], floorArea, issues: [] };
  const g = field.grout;
  const floor = roomGeom(room);
  const regions: RegionLayout[] = [];
  const mix = room.mix!;

  // The border's ring (with a joint each side) — what a rug and its frame stay out of.
  const borderClear: MultiPolygon = [];
  if (mg.border && mix.border) {
    const tile = bandTile(mix.border, g);
    const pieces = bandPieces(mg.border.outer, mg.border.width, mix.border.corners);
    if (pieces) {
      const result = layBand(pieces, tile, mix.border.rows, floor);
      regions.push({ id: 'border', tileConfig: tile, result, outline: [mg.border.outer, mg.border.inner], corners: mix.border.corners });
      borderClear.push(...polygonClipping.difference([[ring(mg.border.outer)]], [[ring(mg.border.inner)]]));
    } else {
      mg.issues.push('The border does not fit this room at that distance from the walls.');
    }
  }
  const inside: MultiPolygon = borderClear.length ? polygonClipping.difference(floor, borderClear) : floor;

  if (mg.inlay && mix.inlay) {
    const r = mix.inlay;
    const tile: TileConfig = { ...r.tile, grout: g };
    // The rug, laid by the usual pipeline on a room its own size, then moved into place.
    const local = polygonClipping.intersection([[ring(mg.inlay.rect)]], inside).map((poly) =>
      poly.map((rg) => rg.map(([x, y]) => [x - r.x, y - r.y] as [number, number]))
    );
    if (local.length) {
      const cs = prepareClipRegion(local, { minX: 0, minY: 0, maxX: r.width, maxY: r.height });
      const rugRoom: Room = { width: r.width, height: r.height };
      const { offsetX, offsetY } = computeAlignmentOffset(rugRoom, tile, r.alignment);
      const placed = computeLayout(rugRoom, tile, offsetX, offsetY, W0, cs);
      regions.push({ id: 'inlay', tileConfig: tile, result: moveResult(placed, r.x, r.y), outline: [mg.inlay.rect] });
    } else {
      mg.issues.push('The rug is outside the floor.');
    }
    if (r.frame && mg.inlay.frameOuter && mg.inlay.frameWidth) {
      const ftile = bandTile(r.frame, g);
      const pieces = bandPieces(mg.inlay.frameOuter, mg.inlay.frameWidth, r.frame.corners);
      if (pieces) {
        const result = layBand(pieces, ftile, r.frame.rows, inside);
        regions.push({ id: 'frame', tileConfig: ftile, result, outline: [mg.inlay.frameOuter, mg.inlay.rect], corners: r.frame.corners });
      }
    }
  }
  return { regions, floorArea, issues: mg.issues };
}

/** 031 — what of the room's border and rug does not fit, in plain words, without laying a tile. */
export function mixIssues(room: Room, grout: number): string[] {
  const mg = mixGeometry(room, grout);
  if (!mg) return [];
  const issues = [...mg.issues];
  if (mg.inlay && polygonClipping.intersection([[ring(mg.inlay.rect)]], roomGeom(room)).length === 0) issues.push('The rug is outside the floor.');
  return issues;
}

const movePoly = (p: Polygon, dx: number, dy: number): Polygon => ({ vertices: p.vertices.map((v) => ({ x: v.x + dx, y: v.y + dy })) });

function moveResult(l: LayoutResult, dx: number, dy: number): LayoutResult {
  return {
    ...l,
    tiles: l.tiles.map((t) => ({
      ...t,
      original: { ...movePoly(t.original, dx, dy), ...(t.original as TilePolygon).part !== undefined ? { part: (t.original as TilePolygon).part } : {} },
      clipped: movePoly(t.clipped, dx, dy),
      pieces: t.pieces.map((p) => movePoly(p, dx, dy)),
    })),
  };
}

/** The field's layout with the room's border, rug and frame, its curb's tile (039) and its tile baseboard (041) attached (the worker's last step). */
export function withMix(result: LayoutResult, room: Room, field: TileConfig): LayoutResult {
  const curb = layoutCurb(room, field);
  const laid = curb ? { ...result, curb } : result;
  const floor = room.mix && (room.mix.border || room.mix.inlay) ? { ...laid, ...pick(layoutMix(room, field)) } : laid;
  return room.base ? { ...floor, base: layoutBaseboard(room.base, floor, field) } : floor;
}
const pick = ({ regions, floorArea }: ReturnType<typeof layoutMix>) => ({ regions, floorArea });

export type { MixGeometry as MixShapes };
