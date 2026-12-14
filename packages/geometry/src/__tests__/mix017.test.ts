import { describe, it, expect } from 'vitest';
import polygonClipping from 'polygon-clipping';
import { computeLayout, optimize } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { prepareClipShape } from '../clipping';
import { layoutMix, withMix, insetPolygon } from '../mix';
import { cutPieces } from '../cuts';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { LayoutResult, Polygon, Room, RoomMix, TileConfig } from '../types';
import { polygonArea } from '../utils/math';

const IN = 25.4;
const FT = 12 * IN;
const W = DEFAULT_OPTIMIZATION_CONFIG.weights;
const g = IN / 8;
const field: TileConfig = { width: 24 * IN, height: 12 * IN, grout: g, pattern: 'herringbone' };
const border = (inset: number, corners: 'mitre' | 'butt' = 'mitre', rows = 1): RoomMix => ({
  border: { width: 6 * IN, height: 3 * IN, rows, inset, corners },
});
const bath = (mix?: RoomMix): Room => ({ width: 8 * FT, height: 10 * FT, ...(mix ? { mix } : {}) });

const toPC = (p: Polygon) => [p.vertices.map((v) => [v.x, v.y] as [number, number])];
const piecesOf = (l: LayoutResult) => l.tiles.flatMap((t) => t.pieces);
function overlap(a: Polygon[], b: Polygon[]): number {
  let s = 0;
  for (const p of a) {
    for (const q of b) {
      for (const poly of polygonClipping.intersection(toPC(p) as any, toPC(q) as any)) s += polygonArea({ vertices: poly[0].map(([x, y]) => ({ x, y })) });
    }
  }
  return s;
}
const sumClipped = (l: LayoutResult) => l.tiles.reduce((s, t) => s + t.clippedArea, 0);

describe('017 border band (R2)', () => {
  it.each([0, 6 * IN])('8 × 10 ft, 3 in border of 3 × 6 at inset %f: field + border + joints = room', (inset) => {
    const room = bath(border(inset));
    const fieldL = computeLayout(room, field, 0, 0, W);
    const { regions, floorArea } = layoutMix(room, field);
    expect(floorArea).toBeCloseTo(8 * FT * 10 * FT, 3);
    const b = regions.find((r) => r.id === 'border')!;
    expect(b.tileConfig).toMatchObject({ width: 6 * IN, height: 3 * IN, grout: g });
    // The band is 3 in wide all round, inset from the walls.
    const outer = insetPolygon({ vertices: [{ x: 0, y: 0 }, { x: 8 * FT, y: 0 }, { x: 8 * FT, y: 10 * FT }, { x: 0, y: 10 * FT }] }, inset)!;
    const band = polygonArea(outer) - (8 * FT - 2 * inset - 6 * IN) * (10 * FT - 2 * inset - 6 * IN);
    expect(b.result.roomArea).toBeCloseTo(band, 0);
    // Joints: one grout joint each side of the band (one only when it is against the wall).
    const ring = (d: number) => (8 * FT - 2 * d) * (10 * FT - 2 * d);
    const joints = ring(inset + 3 * IN) - ring(inset + 3 * IN + g) + (inset > 0 ? ring(inset - g) - ring(inset) : 0);
    expect(fieldL.roomArea + b.result.roomArea + joints).toBeCloseTo(floorArea, 0);
    // What is laid covers each region but its own grout joints.
    const bTiles = b.result.fullTileCount + b.result.cutTileCount;
    expect(sumClipped(b.result)).toBeLessThanOrEqual(b.result.roomArea + 1e-6);
    // (cut pieces at the corners carry less than a whole joint, so within 0.5 %)
    expect(Math.abs(sumClipped(b.result) + bTiles * g * 3 * IN - b.result.roomArea) / b.result.roomArea).toBeLessThan(0.005);
    expect(sumClipped(fieldL) / fieldL.roomArea).toBeGreaterThan(0.97);
    expect(sumClipped(fieldL)).toBeLessThanOrEqual(fieldL.roomArea + 1e-6);
    // No field tile reaches into the border.
    expect(overlap(piecesOf(fieldL), piecesOf(b.result))).toBeLessThan(1);
    // The field reaches the far walls when the border is inset.
    const xs = piecesOf(fieldL).flatMap((p) => p.vertices.map((v) => v.x));
    if (inset > 0) {
      expect(Math.min(...xs)).toBeLessThan(1e-6);
      expect(Math.max(...xs)).toBeGreaterThan(8 * FT - 1e-6);
    } else {
      expect(Math.min(...xs)).toBeGreaterThan(3 * IN);
    }
    // Border tiles: about the perimeter ÷ 6⅛ in, a whole number per wall plus cuts.
    const per = 2 * (8 * FT + 10 * FT - 4 * inset);
    expect(b.result.fullTileCount + b.result.cutTileCount).toBeGreaterThanOrEqual(Math.floor(per / (6 * IN + g)) - 4);
    expect(b.result.fullTileCount + b.result.cutTileCount).toBeLessThanOrEqual(Math.ceil(per / (6 * IN + g)) + 8);
  });

  it('Centre a tile still lands on the room centre; the lattice does not move with a border', () => {
    const room = bath(border(6 * IN));
    const plain = bath();
    expect(computeAlignmentOffset(room, field, 'center-tile')).toEqual(computeAlignmentOffset(plain, field, 'center-tile'));
    const grid: TileConfig = { ...field, pattern: 'grid' };
    const { offsetX, offsetY } = computeAlignmentOffset(room, grid, 'center-tile');
    const a = computeLayout(room, grid, offsetX, offsetY, W);
    const b = computeLayout(plain, grid, offsetX, offsetY, W);
    // Every full tile of the bordered field is a full tile of the plain one, in the same place.
    const key = (p: Polygon) => p.vertices.map((v) => `${v.x.toFixed(3)},${v.y.toFixed(3)}`).join(' ');
    const plainFull = new Set(b.tiles.filter((t) => t.isFull).map((t) => key(t.original)));
    for (const t of a.tiles.filter((t) => t.isFull)) expect(plainFull.has(key(t.original))).toBe(true);
    const centred = a.tiles.find((t) => {
      const xs = t.original.vertices.map((v) => v.x);
      const ys = t.original.vertices.map((v) => v.y);
      return Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 4 * FT) < 1e-6 && Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - 5 * FT) < 1e-6;
    });
    expect(centred?.isFull).toBe(true);
  });

  it('butt corners: the longer walls run through, the band covers the same area, no overlaps', () => {
    const mitre = layoutMix(bath(border(0, 'mitre', 2)), field).regions[0].result;
    const butt = layoutMix(bath(border(0, 'butt', 2)), field).regions[0].result;
    expect(butt.roomArea).toBeCloseTo(mitre.roomArea, 0);
    const ps = piecesOf(butt);
    // Corner pieces of a butt joint are square cuts; mitred ones are angled.
    const kinds = (l: LayoutResult, t: TileConfig) => new Set(cutPieces(l, t).map((p) => p.kind));
    const bt = layoutMix(bath(border(0, 'butt', 2)), field).regions[0].tileConfig;
    expect(kinds(butt, bt).has('angled')).toBe(false);
    expect(kinds(mitre, bt).has('angled')).toBe(true);
    let ov = 0;
    for (let i = 0; i < ps.length; i++) ov += overlap([ps[i]], ps.slice(i + 1));
    expect(ov).toBeLessThan(1);
  });

  it('follows an L-shaped outline', () => {
    const L: Room = {
      width: 12 * FT,
      height: 10 * FT,
      shape: {
        boundary: { vertices: [{ x: 0, y: 0 }, { x: 12 * FT, y: 0 }, { x: 12 * FT, y: 5 * FT }, { x: 6 * FT, y: 5 * FT }, { x: 6 * FT, y: 10 * FT }, { x: 0, y: 10 * FT }] },
        holes: [],
      },
      mix: border(4 * IN, 'butt'),
    };
    const { regions, floorArea, issues } = layoutMix(L, field);
    expect(issues).toEqual([]);
    const b = regions[0].result;
    const per = 2 * (12 + 10) * FT;
    expect(b.roomArea).toBeGreaterThan(per * 3 * IN * 0.9);
    expect(b.roomArea).toBeLessThan(per * 3 * IN);
    const f = computeLayout(L, field, 0, 0, W);
    expect(overlap(piecesOf(f), piecesOf(b))).toBeLessThan(1);
    expect(f.roomArea).toBeLessThan(floorArea - b.roomArea);
  });

  it('a border that does not fit is refused in plain words; the field is then the whole room', () => {
    const room: Room = { width: 2 * FT, height: 2 * FT, mix: border(14 * IN) };
    const r = layoutMix(room, field);
    expect(r.regions).toHaveLength(0);
    expect(r.issues[0]).toMatch(/does not fit/);
    expect(prepareClipShape(room, g).area).toBeCloseTo(4 * FT * FT, 0);
  });
});

describe('017 field clip fast path', () => {
  it.each(['herringbone', 'grid', 'chevron', 'hexagon'] as const)('%s: every field piece agrees with the boolean engine', (pattern) => {
    const room = bath({ ...border(6 * IN, 'butt'), inlay: { x: 3 * FT, y: 3 * FT, width: 2 * FT, height: 3 * FT, tile: { width: 2 * IN, height: 2 * IN, pattern: 'grid' }, alignment: 'center-grout' } });
    const tile: TileConfig = { ...field, pattern, ...(pattern === 'hexagon' ? { width: 8 * IN, height: 8 * IN } : {}) };
    const l = computeLayout(room, tile, 31, -17, W);
    const geom = (prepareClipShape(room, g) as any).geom;
    let worst = 0;
    for (const t of l.tiles) {
      const r = polygonClipping.intersection(toPC(t.original) as any, geom);
      let a = 0;
      for (const poly of r) {
        a += polygonArea({ vertices: poly[0].map(([x, y]) => ({ x, y })) });
        for (const h of poly.slice(1)) a -= polygonArea({ vertices: h.map(([x, y]) => ({ x, y })) });
      }
      worst = Math.max(worst, Math.abs(a - t.clippedArea));
    }
    expect(worst).toBeLessThan(1e-3);
  });
});

describe('017 rug (R3)', () => {
  it('a centred rug with a frame: own pattern, set out from its centre, field kept clear', () => {
    const rug: RoomMix = {
      inlay: {
        x: 2 * FT,
        y: 3 * FT,
        width: 4 * FT,
        height: 4 * FT,
        tile: { width: 4 * IN, height: 4 * IN, pattern: 'hexagon' },
        alignment: 'center-tile',
        frame: { width: 6 * IN, height: 2 * IN, rows: 1, corners: 'mitre' },
      },
    };
    const room = bath({ ...border(0), ...rug });
    const out = withMix(computeLayout(room, field, 0, 0, W), room, field);
    const ids = out.regions!.map((r) => r.id);
    expect(ids).toEqual(['border', 'inlay', 'frame']);
    const inlay = out.regions![1];
    const frame = out.regions![2];
    expect(inlay.result.roomArea).toBeCloseTo(16 * FT * FT, 0);
    expect(inlay.tileConfig.pattern).toBe('hexagon');
    expect(inlay.tileConfig.grout).toBe(g);
    // A hexagon is centred on the rug's centre.
    const c = { x: 4 * FT, y: 5 * FT };
    expect(inlay.result.tiles.some((t) => {
      const v = t.original.vertices;
      const cx = v.reduce((s, p) => s + p.x, 0) / v.length;
      const cy = v.reduce((s, p) => s + p.y, 0) / v.length;
      return Math.hypot(cx - c.x, cy - c.y) < 1e-6;
    })).toBe(true);
    // The frame: a 2 in band round the rug, one joint off it.
    const fw = 2 * IN;
    expect(frame.result.roomArea).toBeCloseTo((4 * FT + 2 * (fw + g)) ** 2 - (4 * FT + 2 * g) ** 2, 0);
    // Nothing overlaps.
    const fieldP = piecesOf(out);
    expect(overlap(fieldP, piecesOf(inlay.result))).toBeLessThan(1);
    expect(overlap(fieldP, piecesOf(frame.result))).toBeLessThan(1);
    expect(overlap(piecesOf(inlay.result), piecesOf(frame.result))).toBeLessThan(1);
    expect(out.floorArea).toBeCloseTo(80 * FT * FT, 0);
  });
});

describe('017 performance (AC-6.3)', () => {
  it('a 30 × 40 ft room in 4 in tiles with a border optimizes within the usual budget', () => {
    const big = (mix?: RoomMix): Room => ({ width: 30 * FT, height: 40 * FT, ...(mix ? { mix } : {}) });
    const tile: TileConfig = { width: 4 * IN, height: 4 * IN, grout: g, pattern: 'grid' };
    const time = (room: Room) => {
      const t0 = performance.now();
      const o = optimize(room, tile, DEFAULT_OPTIMIZATION_CONFIG);
      const l = withMix(o.bestLayout, room, tile);
      return { ms: performance.now() - t0, l };
    };
    time(big()); // warm-up
    const plain = Math.min(time(big()).ms, time(big()).ms);
    const runs = [time(big(border(6 * IN))), time(big(border(6 * IN)))];
    const bordered = Math.min(...runs.map((r) => r.ms));
    console.log(`optimize 30×40 ft, 4 in: plain ${plain.toFixed(0)} ms, with border ${bordered.toFixed(0)} ms`);
    expect(runs[0].l.regions![0].result.tiles.length).toBeGreaterThan(250);
    // The candidate budget holds the search; the border costs boolean clips at its edges only.
    expect(bordered).toBeLessThan(Math.max(3 * plain, plain + 1500));
  });
});
