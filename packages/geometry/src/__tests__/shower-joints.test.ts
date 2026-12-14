import { describe, it, expect } from 'vitest';
import { movementJoints } from '../shower/joints';
import { computeLayout } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { PatternType, Room, TileConfig } from '../types';

// 016 R4 — movement joints at EJ171 spacing.
const IN = 25.4;
const FT = 304.8;
const tile = (pattern: PatternType = 'grid'): TileConfig => ({ width: 12 * IN, height: 12 * IN, grout: IN / 8, pattern });
const lay = (room: Room, t: TileConfig) => {
  const { offsetX, offsetY } = computeAlignmentOffset(room, t, 'center-tile');
  return computeLayout(room, t, offsetX, offsetY, DEFAULT_OPTIMIZATION_CONFIG.weights);
};
const room = (w: number, h: number): Room => ({ width: w * FT, height: h * FT });

describe('movementJoints', () => {
  it('30 × 12 ft interior: 2 bays across 30 ft, 1 along 12 ft; one field line', () => {
    const r = room(30, 12);
    const j = movementJoints(r, null, tile(), 'interior');
    expect(j.bays).toEqual({ x: 2, y: 1 });
    expect(j.spacing.x / FT).toBeCloseTo(15, 9);
    expect(j.field).toHaveLength(1);
    expect(j.field[0].at / FT).toBeCloseTo(15, 9);
    expect(j.field[0].segments).toHaveLength(1);
    expect(j.length.field / FT).toBeCloseTo(12, 9);
    expect(j.length.perimeter / FT).toBeCloseTo(84, 9);
  });

  it('wet: 3 bays across 30 ft, and 12 ft is one bay', () => {
    const j = movementJoints(room(30, 12), null, tile(), 'wet');
    expect(j.bays).toEqual({ x: 3, y: 1 });
    expect(j.field).toHaveLength(2);
  });

  it('a small floor (a shower) needs no field joints', () => {
    const j = movementJoints({ width: 60 * IN, height: 36 * IN }, null, tile(), 'wet');
    expect(j.field).toHaveLength(0);
    expect(j.perimeter).toHaveLength(1);
  });

  it('on a grid the lines move onto a grout line that runs straight through', () => {
    const r = room(30, 30);
    const t = tile();
    const layout = lay(r, t);
    const j = movementJoints(r, layout, t, 'wet');
    expect(j.field).toHaveLength(4);
    for (const f of j.field) {
      expect(f.throughTiles).toBe(false);
      // a joint centre: no tile box straddles it
      const k = f.axis === 'x' ? 'x' : 'y';
      for (const tl of layout.tiles.filter((x) => !x.isOutside)) {
        const vs = tl.original.vertices.map((v) => v[k]);
        expect(Math.min(...vs) + 0.5 < f.at && f.at < Math.max(...vs) - 0.5).toBe(false);
      }
      // within half a bay of the even spacing
      expect(Math.abs(f.at - Math.round(f.at / (10 * FT)) * 10 * FT)).toBeLessThan(5 * FT);
    }
  });

  it('a ½ running bond: the joints across the stagger run through tiles, the others follow grout', () => {
    const r = room(30, 30);
    const t = tile('offset-1/2');
    const j = movementJoints(r, lay(r, t), t, 'wet');
    const across = j.field.filter((f) => f.axis === 'x');
    const along = j.field.filter((f) => f.axis === 'y');
    expect(across.every((f) => f.throughTiles)).toBe(true);
    expect(along.every((f) => !f.throughTiles)).toBe(true);
  });

  it('an L outline clips the lines to the floor', () => {
    const P = (x: number, y: number) => ({ x: x * FT, y: y * FT });
    const L: Room = {
      width: 40 * FT,
      height: 40 * FT,
      shape: { boundary: { vertices: [P(0, 0), P(40, 0), P(40, 10), P(10, 10), P(10, 40), P(0, 40)] }, holes: [] },
    };
    const j = movementJoints(L, null, tile(), 'interior');
    expect(j.bays).toEqual({ x: 2, y: 2 });
    const x = j.field.find((f) => f.axis === 'x')!;
    // x = 20 ft crosses only the 10 ft deep arm
    expect(x.segments).toHaveLength(1);
    const [a, b] = x.segments[0];
    expect(Math.abs(b.y - a.y) / FT).toBeCloseTo(10, 9);
  });
});
