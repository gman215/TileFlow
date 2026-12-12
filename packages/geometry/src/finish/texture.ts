/**
 * 019 — where a tile photo sits on a tile. A photo is drawn across each tile
 * in the tile's own frame, turned with it (herringbone, 45° diagonal, a wall
 * panel), never as wallpaper across the room (AC-1.3).
 *
 * Pure geometry, shared by the canvas (a Konva fill-pattern transform) and the
 * 3D mesh (UVs), so the two can never disagree about which way a photo runs.
 */

import type { Polygon, Vec2 } from '../types';

export interface TextureFrame {
  /** The corner of the tile's box in its own frame: where the photo's (0, 0) goes */
  origin: Vec2;
  /** Unit vector along the tile's long side */
  u: Vec2;
  /** `u` turned a quarter the way canvas rotation turns (x → y): (−u.y, u.x) */
  v: Vec2;
  /** Extent along `u` (the long side) */
  w: number;
  /** Extent along `v` */
  h: number;
}

const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;

/**
 * The frame of an uncut tile (`PlacedTile.original`). For a four-sided tile,
 * `u` runs along the longer of its first two edges; for anything else (a
 * hexagon) along its first edge. The box is the tile's extent in (u, v), so it
 * covers any convex tile.
 *
 * Why not 012's `tileAxes` (cuts/index.ts): that matches sides to the product's
 * width and height and promises no handedness. A pattern transform needs a
 * right-handed frame — rotating x onto `u` must carry y onto `v` — and the
 * photo's long side wants the tile's long side.
 */
export function textureFrame(original: Polygon): TextureFrame {
  const vs = original.vertices;
  let ux = 1;
  let uy = 0;
  if (vs.length >= 2) {
    const e1 = { x: vs[1].x - vs[0].x, y: vs[1].y - vs[0].y };
    let e = e1;
    if (vs.length === 4) {
      const e2 = { x: vs[2].x - vs[1].x, y: vs[2].y - vs[1].y };
      // The longer side; a square keeps its first edge (a hair's difference must not flip it).
      if (Math.hypot(e2.x, e2.y) > Math.hypot(e1.x, e1.y) * (1 + 1e-9)) e = e2;
    }
    const l = Math.hypot(e.x, e.y);
    if (l > 0) {
      ux = e.x / l;
      uy = e.y / l;
    }
  }
  const u = { x: ux, y: uy };
  const v = { x: -uy, y: ux };
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of vs) {
    const a = dot(p, u);
    const b = dot(p, v);
    if (a < minU) minU = a;
    if (a > maxU) maxU = a;
    if (b < minV) minV = b;
    if (b > maxV) maxV = b;
  }
  if (!vs.length) minU = maxU = minV = maxV = 0;
  return {
    origin: { x: u.x * minU + v.x * minV, y: u.y * minU + v.y * minV },
    u,
    v,
    w: maxU - minU,
    h: maxV - minV,
  };
}

/** A point's place on the photo: (0, 0) at `origin`, (1, 1) at the far corner. */
export function textureUV(f: TextureFrame, p: Vec2): [number, number] {
  const d = { x: p.x - f.origin.x, y: p.y - f.origin.y };
  return [f.w > 0 ? dot(d, f.u) / f.w : 0, f.h > 0 ? dot(d, f.v) / f.h : 0];
}
