/**
 * 039 — the shower's curb, tiled: outside face, top and inside face, one
 * unfolded strip as seen from inside the shower. Straight strips that share
 * tiles, as a niche's returns do (032). It stands on its wall line, outside the
 * floor: nothing of the floor comes off for it.
 */
import type { CurbFace, CurbLayout, OptimizationWeights, Polygon, Room, TileConfig, Vec2 } from '../types';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import { cutPieces } from '../cuts';
import { layoutGroup } from '../plan/group';
import { pointInPolygon, rectShape, rectToPolygon } from '../utils/math';
import { addUp, centred, ripped, shareTiles, strip } from '../walls/niche';

/** Where a curb on edge `wall` stands, or null when the outline has no such edge. */
export function curbLine(room: Pick<Room, 'shape' | 'width' | 'height'>, wall: number): { a: Vec2; b: Vec2; out: Vec2; length: number } | null {
  const ring = (room.shape ?? rectShape(room.width, room.height)).boundary;
  const v = ring.vertices;
  const p = v[wall];
  const q = v[(wall + 1) % v.length];
  if (!p || !q) return null;
  const length = Math.hypot(q.x - p.x, q.y - p.y);
  if (length < 1) return null;
  const t = { x: (q.x - p.x) / length, y: (q.y - p.y) / length };
  let out = { x: -t.y, y: t.x };
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  if (pointInPolygon({ x: mid.x + out.x, y: mid.y + out.y }, ring)) out = { x: -out.x, y: -out.y };
  // Facing out, y down: your right is `out` turned.
  const right = { x: -out.y, y: out.x };
  return (q.x - p.x) * right.x + (q.y - p.y) * right.y >= 0 ? { a: p, b: q, out, length } : { a: q, b: p, out, length };
}

/** A point of the unfolded curb: where it is on the plan, and how high. */
export function curbPoint(c: Pick<CurbLayout, 'at' | 'height' | 'width'>, x: number, y: number): { x: number; y: number; z: number } {
  const { height: h, width: w } = c;
  const [out, z] = y <= h ? [w, y] : y <= h + w ? [w - (y - h), h] : [0, h - (y - h - w)];
  return { x: c.at.a.x + c.at.along.x * x + c.at.out.x * out, y: c.at.a.y + c.at.along.y * x + c.at.out.y * out, z: Math.max(0, z) };
}

/**
 * How much of a laid curb's inside face the benches on that floor stand
 * against, mm along it. It is still laid and counted: this is what to say so with.
 */
export function curbBehindBenches(c: Pick<CurbLayout, 'at' | 'length'>, benches: Polygon[]): number {
  const { a, along, out } = c.at;
  const spans: [number, number][] = [];
  for (const { vertices: v } of benches) {
    v.forEach((p, i) => {
      const q = v[(i + 1) % v.length];
      const off = (r: Vec2) => Math.abs((r.x - a.x) * out.x + (r.y - a.y) * out.y);
      if (off(p) > 1 || off(q) > 1) return;
      const at = [p, q].map((r) => (r.x - a.x) * along.x + (r.y - a.y) * along.y);
      const from = Math.max(0, Math.min(...at));
      const to = Math.min(c.length, Math.max(...at));
      if (to > from) spans.push([from, to]);
    });
  }
  let end = 0;
  return spans.sort((x, y) => x[0] - y[0]).reduce((sum, [from, to]) => {
    const add = Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
    return sum + add;
  }, 0);
}

/** Lay the curb's tile, or null when it is not tiled, or its wall is gone. */
export function layoutCurb(room: Room, field: TileConfig, weights: OptimizationWeights = DEFAULT_OPTIMIZATION_CONFIG.weights): CurbLayout | null {
  const spec = room.curbTile;
  const curb = room.shower?.curb;
  if (!spec?.on || !curb || !(curb.height > 0) || !(spec.width > 0)) return null;
  const line = curbLine(room, curb.wall);
  if (!line) return null;
  const L = spec.length !== undefined && spec.length > 0 ? Math.min(spec.length, line.length) : line.length;
  const h = curb.height;
  const w = spec.width;
  const tile = spec.tile ?? field;
  // Shorter than its wall, it is drawn in the middle of it.
  const along = { x: (line.b.x - line.a.x) / line.length, y: (line.b.y - line.a.y) / line.length };
  const gap = (line.length - L) / 2;
  const a = { x: line.a.x + along.x * gap, y: line.a.y + along.y * gap };
  const faces: CurbFace[] = [
    { id: 'outside', y: 0, width: L, height: h },
    { id: 'top', y: h, width: L, height: w },
    { id: 'inside', y: h + w, width: L, height: h },
  ];

  const lay = (t: TileConfig) => {
    // The tile's own edge along both top arrises; what is cut is at the floor and on the top's inside edge.
    const parts = ripped(t)
      ? faces.map((f) => strip(L, f.height, 'y', f.id === 'outside' ? 'end' : 'start', null, t, weights))
      : layoutGroup(faces.map((f) => ({ room: { width: L, height: f.height }, origin: { x: 0, y: f.y } })), t, weights, { origin: { x: 0, y: 0 }, angle: 0 }, { x: centred(L, t.width, t.grout), y: 0 });
    const total = addUp(parts, t);
    let id = 0;
    const tiles = parts.flatMap((r, i) =>
      r.tiles.map((q) => {
        const down = <P extends { vertices: Vec2[] }>(p: P): P => ({ ...p, vertices: p.vertices.map((v) => ({ x: v.x, y: v.y + faces[i].y })) });
        return { ...q, id: id++, original: down(q.original), clipped: down(q.clipped), pieces: q.pieces.map(down) };
      })
    );
    const pieces = total.cutTileCount;
    if (ripped(t)) shareTiles(total, parts.flatMap((r) => cutPieces(r, t)), t);
    return { result: { ...total, tiles }, pieces };
  };
  const count = (r: { result: { fullTileCount: number; cutTileCount: number } }) => r.result.fullTileCount + r.result.cutTileCount;
  let best = lay(tile);
  if (ripped(tile) && Math.abs(tile.width - tile.height) > 0.01) {
    const turned = lay({ ...tile, width: tile.height, height: tile.width });
    if (count(turned) < count(best) || (count(turned) === count(best) && turned.pieces < best.pieces)) best = turned;
  }
  return {
    id: 'curb',
    tileConfig: tile,
    result: best.result,
    outline: [rectToPolygon(0, 0, L, 2 * h + w)],
    pieces: best.pieces,
    length: L,
    height: h,
    width: w,
    faces,
    at: { a, along, out: line.out },
  };
}
