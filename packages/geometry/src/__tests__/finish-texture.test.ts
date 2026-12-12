import { describe, it, expect } from 'vitest';
import { textureFrame, textureUV } from '../finish/texture';
import { computeLayout } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { PatternType, Polygon, TileConfig } from '../types';

// 019 AC-1.3 — a photo sits on each tile in the tile's own frame.

const ring = (pts: [number, number][]): Polygon => ({ vertices: pts.map(([x, y]) => ({ x, y })) });
const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

/** Every vertex lands on a UV corner (for rectangles) or inside [0,1]² (anything). */
function uvs(poly: Polygon) {
  const f = textureFrame(poly);
  return { f, uv: poly.vertices.map((p) => textureUV(f, p)) };
}

describe('textureFrame', () => {
  it('runs along the long side of an axis-aligned tile, whichever edge comes first', () => {
    const wide = textureFrame(ring([[0, 0], [600, 0], [600, 300], [0, 300]]));
    expect(wide.u).toEqual({ x: 1, y: 0 });
    expect([wide.w, wide.h]).toEqual([600, 300]);
    const tall = textureFrame(ring([[0, 0], [300, 0], [300, 600], [0, 600]]));
    expect(close(tall.u.x, 0) && close(Math.abs(tall.u.y), 1)).toBe(true);
    expect([tall.w, tall.h].map(Math.round)).toEqual([600, 300]);
  });

  it('is right-handed: v is u turned a quarter (x → y)', () => {
    for (const poly of [ring([[0, 0], [600, 0], [600, 300], [0, 300]]), ring([[0, 0], [0, 300], [600, 300], [600, 0]])]) {
      const f = textureFrame(poly);
      expect(close(f.v.x, -f.u.y) && close(f.v.y, f.u.x)).toBe(true);
    }
  });

  it('maps each corner of a 45° tile to a UV corner', () => {
    const c = Math.SQRT1_2;
    // A 400 × 200 tile turned 45°.
    const p0 = { x: 1000, y: 500 };
    const a = { x: 400 * c, y: 400 * c };
    const b = { x: -200 * c, y: 200 * c };
    const poly: Polygon = { vertices: [p0, { x: p0.x + a.x, y: p0.y + a.y }, { x: p0.x + a.x + b.x, y: p0.y + a.y + b.y }, { x: p0.x + b.x, y: p0.y + b.y }] };
    const { f, uv } = uvs(poly);
    expect(close(f.w, 400, 1e-9) && close(f.h, 200, 1e-9)).toBe(true);
    const corners = uv.map(([s, t]) => `${Math.round(s)},${Math.round(t)}`).sort();
    expect(corners).toEqual(['0,0', '0,1', '1,0', '1,1']);
    for (const [s, t] of uv) {
      expect(close(s, Math.round(s), 1e-9) && close(t, Math.round(t), 1e-9)).toBe(true);
    }
  });

  it.each<PatternType>(['grid', 'herringbone', 'diagonal-45', 'basketweave', 'offset-1/3'])(
    'puts the long side of every %s tile along u, and every corner on a UV corner',
    (pattern) => {
      const cfg: TileConfig = { width: 600, height: 298.5, grout: 3, pattern };
      const room = { width: 3000, height: 2400 };
      const { offsetX, offsetY } = computeAlignmentOffset(room, cfg, 'center-tile');
      const result = computeLayout(room, cfg, offsetX, offsetY, DEFAULT_OPTIMIZATION_CONFIG.weights);
      expect(result.tiles.length).toBeGreaterThan(10);
      for (const t of result.tiles) {
        const { f, uv } = uvs(t.original);
        expect(close(f.w, 600, 1e-6)).toBe(true);
        expect(close(f.h, 298.5, 1e-6)).toBe(true);
        for (const [s, q] of uv) {
          expect(close(s, 0, 1e-6) || close(s, 1, 1e-6)).toBe(true);
          expect(close(q, 0, 1e-6) || close(q, 1, 1e-6)).toBe(true);
        }
        // Every piece of it lies on the photo.
        for (const piece of t.pieces) {
          for (const p of piece.vertices) {
            const [s, q] = textureUV(f, p);
            expect(s).toBeGreaterThanOrEqual(-1e-6);
            expect(s).toBeLessThanOrEqual(1 + 1e-6);
            expect(q).toBeGreaterThanOrEqual(-1e-6);
            expect(q).toBeLessThanOrEqual(1 + 1e-6);
          }
        }
      }
    }
  );

  it('boxes a hexagon so every vertex is inside [0,1]² and the box is touched on all sides', () => {
    const cfg: TileConfig = { width: 200, height: 200, grout: 3, pattern: 'hexagon' };
    const room = { width: 1500, height: 1200 };
    const result = computeLayout(room, cfg, 0, 0, DEFAULT_OPTIMIZATION_CONFIG.weights);
    const hex = result.tiles.find((t) => t.isFull)!;
    expect(hex.original.vertices.length).toBe(6);
    const { uv } = uvs(hex.original);
    const ss = uv.map((p) => p[0]);
    const ts = uv.map((p) => p[1]);
    expect(close(Math.min(...ss), 0) && close(Math.max(...ss), 1)).toBe(true);
    expect(close(Math.min(...ts), 0) && close(Math.max(...ts), 1)).toBe(true);
  });

  it('degrades to the identity frame for an empty polygon', () => {
    const f = textureFrame({ vertices: [] });
    expect(f.u).toEqual({ x: 1, y: 0 });
    expect(textureUV(f, { x: 5, y: 5 })).toEqual([0, 0]);
  });
});
