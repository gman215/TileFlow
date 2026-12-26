/**
 * Tile clipping.
 *
 * Rectangular rooms use Sutherland-Hodgman, which is exact and fast for a
 * convex clip region. Drawn rooms — concave outlines, cut-outs — go through
 * `clipTileToShape`, which falls back to a full boolean intersection only for
 * the tiles that actually straddle a wall (see `prepareClipShape`).
 */

import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Ring } from 'polygon-clipping';
import { Slope, Polygon, Vec2, Room, RoomShape } from '../types';
import {
  polygonArea,
  rectToPolygon,
  boundingBox,
  boundingBoxOf,
  bboxOverlaps,
  pointInShape,
  polygonCentroid,
  shapeArea,
  rectShape,
  signedArea,
  pointInPolygon,
} from '../utils/math';
import { mixGeometry, fieldGeom, shapesOf } from '../mix/geometry';

/**
 * polygon-clipping ships an ESM build whose only export is the default, while
 * its type declarations name only the individual functions. `esModuleInterop`
 * bridges the two: the default import types as the declared module and resolves
 * to the real object under both Node and the bundler, with no phantom named
 * import for Rollup to warn about.
 */
const booleanIntersection = polygonClipping.intersection;

function isInside(point: Vec2, edgeA: Vec2, edgeB: Vec2): boolean {
  return (edgeB.x - edgeA.x) * (point.y - edgeA.y) -
         (edgeB.y - edgeA.y) * (point.x - edgeA.x) >= 0;
}

function intersection(a: Vec2, b: Vec2, edgeA: Vec2, edgeB: Vec2): Vec2 {
  const x1 = a.x, y1 = a.y, x2 = b.x, y2 = b.y;
  const x3 = edgeA.x, y3 = edgeA.y, x4 = edgeB.x, y4 = edgeB.y;

  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-10) {
    // Parallel — return midpoint as fallback
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;

  return {
    x: x1 + t * (x2 - x1),
    y: y1 + t * (y2 - y1),
  };
}

/**
 * Clip a polygon against a single edge of the clip polygon.
 */
function clipByEdge(polygon: Vec2[], edgeA: Vec2, edgeB: Vec2): Vec2[] {
  const output: Vec2[] = [];
  const n = polygon.length;
  if (n === 0) return output;

  for (let i = 0; i < n; i++) {
    const current = polygon[i];
    const next = polygon[(i + 1) % n];
    const curInside = isInside(current, edgeA, edgeB);
    const nextInside = isInside(next, edgeA, edgeB);

    if (curInside) {
      output.push(current);
      if (!nextInside) {
        output.push(intersection(current, next, edgeA, edgeB));
      }
    } else if (nextInside) {
      output.push(intersection(current, next, edgeA, edgeB));
    }
  }

  return output;
}

/**
 * Clip `subject` polygon against `clip` convex polygon using
 * Sutherland-Hodgman algorithm.
 */
export function clipPolygon(subject: Polygon, clip: Polygon): Polygon {
  let output = [...subject.vertices];
  const clipVerts = clip.vertices;
  const n = clipVerts.length;

  for (let i = 0; i < n; i++) {
    if (output.length === 0) break;
    const edgeA = clipVerts[i];
    const edgeB = clipVerts[(i + 1) % n];
    output = clipByEdge(output, edgeA, edgeB);
  }

  return { vertices: output };
}

/**
 * Fast rectangular clip: clips a tile polygon against a room rectangle.
 * Uses bounding box pre-check to skip tiles that are clearly outside.
 */
export function clipTileToRoom(
  tile: Polygon,
  roomWidth: number,
  roomHeight: number
): { clipped: Polygon; isOutside: boolean; isFull: boolean } {
  const tileBB = boundingBox(tile);
  const roomBB = { minX: 0, minY: 0, maxX: roomWidth, maxY: roomHeight };

  // Fast reject: no overlap at all
  if (!bboxOverlaps(tileBB, roomBB)) {
    return { clipped: { vertices: [] }, isOutside: true, isFull: false };
  }

  // Fast accept: tile fully inside room
  if (
    tileBB.minX >= 0 &&
    tileBB.minY >= 0 &&
    tileBB.maxX <= roomWidth &&
    tileBB.maxY <= roomHeight
  ) {
    return { clipped: tile, isOutside: false, isFull: true };
  }

  // Clip required
  const roomPoly = rectToPolygon(0, 0, roomWidth, roomHeight);
  const clipped = clipPolygon(tile, roomPoly);

  if (clipped.vertices.length < 3) {
    return { clipped: { vertices: [] }, isOutside: true, isFull: false };
  }

  return { clipped, isOutside: false, isFull: false };
}

// ─── Drawn (polygon) rooms ────────────────────────────────────────────────────

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * A room outline pre-processed for repeated tile clipping.
 *
 * Built once per layout run — the optimizer clips thousands of tiles against
 * the same floor, so everything that does not depend on the tile is hoisted:
 * the bounding box, the tileable area, the boolean-op geometry, and a uniform
 * grid of wall segments used to prove that a tile touches no wall at all.
 */
export interface ClipShape {
  shape: RoomShape;
  bbox: BBox;
  /** Tileable area (boundary minus cut-outs) in mm² */
  area: number;
  /** True when the room is a plain rectangle — enables the original fast path */
  isRect: boolean;
  width: number;
  height: number;
  geom: MultiPolygon;
  /** Uniform grid over `bbox`; each cell lists the indices of edges crossing it */
  grid: {
    cols: number;
    rows: number;
    cellW: number;
    cellH: number;
    cells: number[][];
  };
  edgeBoxes: BBox[];
  /** 017 — the region's outlines when it is more than one (the field round a border) */
  parts?: RoomShape[];
  /** 043 — a wall's sloped top: small pieces along it are laid */
  slopes?: Slope[];
}

/** Grid resolution — enough to keep buckets small without a huge allocation. */
const GRID_TARGET_CELLS = 1024;
const GRID_MAX_SIDE = 64;

export function polygonToRing(poly: Polygon): Ring {
  const ring: Ring = poly.vertices.map((v) => [v.x, v.y] as [number, number]);
  // polygon-clipping is happiest with explicitly closed rings.
  if (ring.length > 0) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
  }
  return ring;
}

export function ringToPolygon(ring: Ring): Polygon {
  const vertices: Vec2[] = ring.map(([x, y]) => ({ x, y }));
  // Drop the duplicated closing vertex — the rest of the engine treats
  // polygons as implicitly closed.
  if (vertices.length > 1) {
    const first = vertices[0];
    const last = vertices[vertices.length - 1];
    if (first.x === last.x && first.y === last.y) vertices.pop();
  }
  return { vertices };
}

/**
 * Pre-process a room for clipping. Rooms without a drawn shape are treated as
 * the rectangle they have always been.
 */
/** `grout` — the field's joint, kept clear round a border or rug (017). */
export function prepareClipShape(room: Room, grout = 0): ClipShape {
  const isRect = !room.shape && !room.mix;
  const shape = room.shape ?? rectShape(room.width, room.height);

  const bbox = boundingBoxOf([shape.boundary, ...shape.holes]);

  // 017 — a border or rug: the field is the room less them. The box stays the
  // room's, so the lattice, the frame and every search are unchanged.
  if (room.mix) {
    const mg = mixGeometry(room, grout);
    if (mg) return prepareClipRegion(fieldGeom(room, mg), bbox, shape);
  }

  // Boolean geometry: outer ring first, then one ring per cut-out.
  const geom: MultiPolygon = [
    [polygonToRing(shape.boundary), ...shape.holes.map(polygonToRing)],
  ];
  const cs = buildClip(shape, geom, [shape.boundary, ...shape.holes], bbox, shapeArea(shape), isRect);
  if (room.slopes) cs.slopes = room.slopes;
  return cs;
}

/**
 * 017 — clip to a region that may be several outlines (the field outside and
 * inside a border; a border piece within a room). `box` is the generator's
 * area; `shape` only names the room for callers that read it.
 */
export function prepareClipRegion(geom: MultiPolygon, box: BBox, shape?: RoomShape): ClipShape {
  const parts = shapesOf(geom);
  const rings = parts.flatMap((p) => [p.boundary, ...p.holes]);
  const area = parts.reduce((a, p) => a + shapeArea(p), 0);
  const cs = buildClip(shape ?? parts[0] ?? rectShape(0, 0), geom, rings, box, area, false);
  cs.parts = parts;
  return cs;
}

function buildClip(shape: RoomShape, geom: MultiPolygon, rings: Polygon[], bbox: BBox, area: number, isRect: boolean): ClipShape {
  const width = bbox.maxX - bbox.minX;
  const height = bbox.maxY - bbox.minY;
  // Index every wall and cut-out segment into a uniform grid.
  const edgeBoxes: BBox[] = [];
  const pushEdges = (poly: Polygon) => {
    const v = poly.vertices;
    for (let i = 0; i < v.length; i++) {
      const a = v[i];
      const b = v[(i + 1) % v.length];
      edgeBoxes.push({
        minX: Math.min(a.x, b.x),
        minY: Math.min(a.y, b.y),
        maxX: Math.max(a.x, b.x),
        maxY: Math.max(a.y, b.y),
      });
    }
  };
  for (const r of rings) pushEdges(r);

  const side = Math.max(
    1,
    Math.min(GRID_MAX_SIDE, Math.round(Math.sqrt(GRID_TARGET_CELLS)))
  );
  const cols = side;
  const rows = side;
  const cellW = width > 0 ? width / cols : 1;
  const cellH = height > 0 ? height / rows : 1;
  const cells: number[][] = Array.from({ length: cols * rows }, () => []);
  const colOf = (x: number) =>
    Math.max(0, Math.min(cols - 1, Math.floor((x - bbox.minX) / cellW)));
  const rowOf = (y: number) =>
    Math.max(0, Math.min(rows - 1, Math.floor((y - bbox.minY) / cellH)));

  edgeBoxes.forEach((eb, index) => {
    const c0 = colOf(eb.minX);
    const c1 = colOf(eb.maxX);
    const r0 = rowOf(eb.minY);
    const r1 = rowOf(eb.maxY);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        cells[r * cols + c].push(index);
      }
    }
  });

  return {
    shape,
    bbox,
    area,
    isRect,
    width,
    height,
    geom,
    grid: { cols, rows, cellW, cellH, cells },
    edgeBoxes,
  };
}

/** Does any wall or cut-out segment reach into this box? */
function touchesAnyEdge(cs: ClipShape, box: BBox): boolean {
  const { cols, rows, cellW, cellH, cells } = cs.grid;
  const c0 = Math.max(0, Math.floor((box.minX - cs.bbox.minX) / cellW));
  const c1 = Math.min(cols - 1, Math.floor((box.maxX - cs.bbox.minX) / cellW));
  const r0 = Math.max(0, Math.floor((box.minY - cs.bbox.minY) / cellH));
  const r1 = Math.min(rows - 1, Math.floor((box.maxY - cs.bbox.minY) / cellH));

  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      for (const index of cells[r * cols + c]) {
        if (bboxOverlaps(box, cs.edgeBoxes[index])) return true;
      }
    }
  }
  return false;
}

export interface ShapeClipResult {
  /** Every piece of the tile that lies on the floor; empty when outside */
  pieces: Polygon[];
  /** The largest piece — what gets rendered as the tile's outline */
  clipped: Polygon;
  /** Area of all pieces, cut-outs already subtracted, in mm² */
  area: number;
  /** Net area of the smallest individual piece in mm², or zero when outside */
  smallestPieceArea: number;
  isOutside: boolean;
  isFull: boolean;
}

const EMPTY: Polygon = { vertices: [] };

/**
 * Clip one tile against a drawn floor.
 *
 * Three tiers, cheapest first:
 *  1. bounding boxes miss entirely → the tile is outside;
 *  2. no wall segment reaches into the tile → it cannot be cut, so a single
 *     point test settles whether it is wholly on the floor or wholly off it.
 *     This is the common case and costs no boolean work;
 *  3. otherwise the tile really does straddle a wall → boolean intersection.
 *
 * Cut-outs that fall entirely inside a tile subtract from its area here; they
 * are punched out visually by the shape layer drawn above the tiles.
 */
export function clipTileToShape(tile: Polygon, cs: ClipShape): ShapeClipResult {
  const tileBB = boundingBox(tile);

  if (!bboxOverlaps(tileBB, cs.bbox)) {
    return { pieces: [], clipped: EMPTY, area: 0, smallestPieceArea: 0, isOutside: true, isFull: false };
  }

  if (cs.isRect) {
    const { clipped, isOutside, isFull } = clipTileToRoom(tile, cs.width, cs.height);
    const area = isOutside ? 0 : polygonArea(clipped);
    return {
      pieces: isOutside ? [] : [clipped],
      clipped,
      area,
      smallestPieceArea: area,
      isOutside,
      isFull,
    };
  }

  if (!touchesAnyEdge(cs, tileBB)) {
    const c = polygonCentroid(tile);
    const inside = cs.parts ? cs.parts.some((p) => pointInShape(c, p)) : pointInShape(c, cs.shape);
    const area = inside ? polygonArea(tile) : 0;
    return inside
      ? {
          pieces: [tile],
          clipped: tile,
          area,
          smallestPieceArea: area,
          isOutside: false,
          isFull: true,
        }
      : { pieces: [], clipped: EMPTY, area: 0, smallestPieceArea: 0, isOutside: true, isFull: false };
  }

  const result = (cs.parts && fastRegionClip(tile, cs)) || robustIntersection(tile, cs);

  const pieces: Polygon[] = [];
  let area = 0;
  let largest = EMPTY;
  let largestArea = 0;
  let smallestPieceArea = Infinity;

  for (const poly of result) {
    if (poly.length === 0) continue;
    const outer = ringToPolygon(poly[0]);
    if (outer.vertices.length < 3) continue;

    const outerArea = polygonArea(outer);
    // Rings after the first are holes in this piece (a cut-out swallowed by a
    // single tile) — they count against the area but are not separate pieces.
    let netArea = outerArea;
    for (let i = 1; i < poly.length; i++) {
      netArea -= polygonArea(ringToPolygon(poly[i]));
    }

    if (netArea <= 0) continue;
    pieces.push(outer);
    area += netArea;
    smallestPieceArea = Math.min(smallestPieceArea, netArea);
    if (outerArea > largestArea) {
      largestArea = outerArea;
      largest = outer;
    }
  }

  if (pieces.length === 0 || area <= 0) {
    return { pieces: [], clipped: EMPTY, area: 0, smallestPieceArea: 0, isOutside: true, isFull: false };
  }

  const originalArea = polygonArea(tile);
  const isFull =
    pieces.length === 1 && originalArea > 0 && area >= originalArea * (1 - 1e-9);

  return { pieces, clipped: largest, area, smallestPieceArea, isOutside: false, isFull };
}

/**
 * 017 — a region's straddling tiles, without the boolean engine where it is
 * safe: the tile is convex, so each outline can be clipped *to the tile* with
 * Sutherland–Hodgman. Safe when no cut-out reaches the tile and each result is
 * one simple polygon (a concave outline cut into two by the tile comes back
 * bridged along the tile's edge — then null, and the boolean decides).
 */
function fastRegionClip(tile: Polygon, cs: ClipShape): MultiPolygon | null {
  const v = tile.vertices;
  if (v.length < 3 || !convex(v)) return null;
  const win = signedArea(tile) > 0 ? tile : { vertices: [...v].reverse() };
  const tb = boundingBox(tile);
  const out: MultiPolygon = [];
  for (const part of cs.parts!) {
    if (!bboxOverlaps(tb, boundingBox(part.boundary))) continue;
    // Drop repeated and collinear vertices (where the outline met the tile's edge).
    let piece: Vec2[] = tidy(clipPolygon(part.boundary, win).vertices);
    if (piece.length < 3 || polygonArea({ vertices: piece }) < 1e-9) continue;
    if (!simple(piece)) return null;
    // A hole (the inside edge of the field round a border) cuts the tile along
    // one of its edges, or swallows it, or misses it; a hole corner in the tile
    // goes to the boolean.
    for (const h of part.holes) {
      if (!bboxOverlaps(tb, boundingBox(h))) continue;
      const hv = h.vertices;
      const near: number[] = [];
      for (let i = 0; i < hv.length; i++) {
        const a = hv[i], b = hv[(i + 1) % hv.length];
        const eb = { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
        if (bboxOverlaps(tb, eb) && segmentMeetsConvex(a, b, win.vertices)) near.push(i);
      }
      if (near.length === 0) {
        if (pointInPolygon(polygonCentroid({ vertices: piece }), h)) piece = [];
        continue;
      }
      if (near.length > 1) return null;
      const a = hv[near[0]], b = hv[(near[0] + 1) % hv.length];
      // Keep the side away from the hole's inside.
      const ccw = signedArea(h) > 0;
      piece = tidy(clipByEdge(piece, ccw ? b : a, ccw ? a : b));
      if (piece.length < 3) break;
      if (!simple(piece)) return null;
    }
    if (piece.length < 3 || polygonArea({ vertices: piece }) < 1e-9) continue;
    out.push([polygonToRing({ vertices: piece })]);
  }
  return out;
}

/** Does segment a–b pass through the convex polygon's inside (not just along its edge)? */
function segmentMeetsConvex(a: Vec2, b: Vec2, win: Vec2[]): boolean {
  let t0 = 0, t1 = 1;
  const d = { x: b.x - a.x, y: b.y - a.y };
  for (let i = 0; i < win.length; i++) {
    const p = win[i], q = win[(i + 1) % win.length];
    // Inside: left of p→q (the window is counter-clockwise).
    const nx = -(q.y - p.y), ny = q.x - p.x;
    const num = nx * (a.x - p.x) + ny * (a.y - p.y);
    const den = nx * d.x + ny * d.y;
    if (Math.abs(den) < 1e-12) {
      if (num <= 1e-9) return false;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1 - 1e-12) return false;
  }
  return true;
}

function tidy(v: Vec2[]): Vec2[] {
  let out = v.filter((p, i) => {
    const q = v[(i + 1) % v.length];
    return Math.abs(p.x - q.x) > 1e-9 || Math.abs(p.y - q.y) > 1e-9;
  });
  for (let pass = 0; pass < 2 && out.length > 3; pass++) {
    out = out.filter((b, i) => {
      const a = out[(i - 1 + out.length) % out.length];
      const c = out[(i + 1) % out.length];
      const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const dotp = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
      return Math.abs(z) > 1e-9 * Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y)) || dotp < 0;
    });
  }
  return out;
}

function convex(v: Vec2[]): boolean {
  let sign = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length], c = v[(i + 2) % v.length];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-12) continue;
    if (sign === 0) sign = Math.sign(z);
    else if (Math.sign(z) !== sign) return false;
  }
  return true;
}

/** No two non-neighbouring edges touch or cross (a bridged result touches itself). */
function simple(v: Vec2[]): boolean {
  const n = v.length;
  const EPS = 1e-7;
  const orient = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const onSeg = (a: Vec2, b: Vec2, p: Vec2) =>
    Math.abs(orient(a, b, p)) <= EPS * Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) &&
    p.x >= Math.min(a.x, b.x) - EPS && p.x <= Math.max(a.x, b.x) + EPS && p.y >= Math.min(a.y, b.y) - EPS && p.y <= Math.max(a.y, b.y) + EPS;
  // Repeated vertices are a bridge too.
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(v[i].x - v[j].x) < EPS && Math.abs(v[i].y - v[j].y) < EPS && j !== i + 1 && !(i === 0 && j === n - 1)) return false;
    }
  }
  for (let i = 0; i < n; i++) {
    const a = v[i], b = v[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = v[j], d = v[(j + 1) % n];
      const d1 = orient(c, d, a), d2 = orient(c, d, b), d3 = orient(a, b, c), d4 = orient(a, b, d);
      if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return false;
      if (onSeg(c, d, a) || onSeg(c, d, b) || onSeg(a, b, c) || onSeg(a, b, d)) return false;
    }
  }
  return true;
}

/**
 * polygon-clipping can lose a segment in its sweep line when a tile's edge runs
 * along a wall to within floating-point noise (017's field round a border has
 * many such edges). Retry with the tile nudged by a micron — far below
 * anything a saw cuts — before giving up on the boolean and judging the tile
 * whole by its centre.
 */
function robustIntersection(tile: Polygon, cs: ClipShape): MultiPolygon {
  for (const d of [0, 1e-4, -2.3e-4]) {
    try {
      const t = d === 0 ? tile : { vertices: tile.vertices.map((v) => ({ x: v.x + d, y: v.y + d * 0.7 })) };
      return booleanIntersection([polygonToRing(t)], cs.geom);
    } catch {
      // try the next nudge
    }
  }
  const c = polygonCentroid(tile);
  const inside = cs.parts ? cs.parts.some((p) => pointInShape(c, p)) : pointInShape(c, cs.shape);
  return inside ? [[polygonToRing(tile)]] : [];
}

/**
 * Calculate results for a clipped tile.
 */
export function analyzeTile(
  original: Polygon,
  clipped: Polygon,
  isFull: boolean,
  isOutside: boolean
): { clippedArea: number; originalArea: number; coverageRatio: number } {
  if (isOutside) {
    return { clippedArea: 0, originalArea: polygonArea(original), coverageRatio: 0 };
  }

  const originalArea = polygonArea(original);
  const clippedArea = isFull ? originalArea : polygonArea(clipped);
  const coverageRatio = originalArea > 0 ? clippedArea / originalArea : 0;

  return { clippedArea, originalArea, coverageRatio };
}
