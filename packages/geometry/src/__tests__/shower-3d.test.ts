import { describe, it, expect } from 'vitest';
import { floorTiles, singleRoomScene, DEFAULT_FLOOR_OPTIONS } from '../scene3d/floor';
import { showerSlope } from '../shower/slope';
import { splitShowerLayout, tileSuitability } from '../shower/envelope';
import { computeLayout } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { Room, TileConfig } from '../types';
import { DEFAULT_SHOWER_SLOPE } from '../shower/rules';

// 016 AC-5.6 — the shower floor in 3D sits on its slope.
const IN = 25.4;
const room: Room = {
  width: 60 * IN,
  height: 36 * IN,
  shower: { drain: { kind: 'centre', at: { x: 30 * IN, y: 18 * IN }, size: 4 * IN }, slope: DEFAULT_SHOWER_SLOPE, curb: { wall: 2, height: 4 * IN } },
};
const tile: TileConfig = { width: 4 * IN, height: 4 * IN, grout: IN / 8, pattern: 'grid' };
const { offsetX, offsetY } = computeAlignmentOffset(room, tile, 'center-grout');
const layout = computeLayout(room, tile, offsetX, offsetY, DEFAULT_OPTIMIZATION_CONFIG.weights);
const slope = showerSlope(room)!;
const split = splitShowerLayout(layout, slope, tileSuitability(slope, tile).cutOnLines);

describe('a sloped floor in 3D', () => {
  it('every tile-face vertex is at the tile thickness plus the bed height there', () => {
    const f = floorTiles(split.layout, { x: 0, y: 0 }, DEFAULT_FLOOR_OPTIONS, slope.heightAt);
    let n = 0;
    let maxY = 0;
    for (const b of Object.values(f.faces)) {
      const p = b.positions;
      for (let i = 0; i < p.length; i += 3) {
        expect(p[i + 1]).toBeCloseTo(DEFAULT_FLOOR_OPTIONS.tileThickness + slope.heightAt({ x: p[i], y: p[i + 2] }), 3);
        maxY = Math.max(maxY, p[i + 1]);
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(maxY).toBeCloseTo(DEFAULT_FLOOR_OPTIONS.tileThickness + slope.rise, 3);
  });

  it('split pieces are planar: each lies in one plane of the floor', () => {
    const facets = slope.facets;
    for (const id of split.foldTiles.slice(0, 20)) {
      for (const piece of split.layout.tiles[id].pieces) {
        const zs = piece.vertices.map((v) => slope.heightAt(v));
        // planar: the height is an affine function — check against the first three vertices' plane
        const [a, b, c] = piece.vertices;
        const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
        if (Math.abs(det) < 1) continue;
        const gx = ((zs[1] - zs[0]) * (c.y - a.y) - (zs[2] - zs[0]) * (b.y - a.y)) / det;
        const gy = ((zs[2] - zs[0]) * (b.x - a.x) - (zs[1] - zs[0]) * (c.x - a.x)) / det;
        piece.vertices.forEach((v, k) => expect(zs[k]).toBeCloseTo(zs[0] + gx * (v.x - a.x) + gy * (v.y - a.y), 6));
      }
    }
    expect(facets).toHaveLength(4);
  });

  it('without a slope the floor is flat, exactly as before', () => {
    const flat = floorTiles(layout, { x: 0, y: 0 });
    for (const b of Object.values(flat.faces)) for (let i = 1; i < b.positions.length; i += 3) expect(b.positions[i]).toBe(DEFAULT_FLOOR_OPTIONS.tileThickness);
    const scene = singleRoomScene(room, split.layout, tile, { alignment: 'center-grout', weights: DEFAULT_OPTIMIZATION_CONFIG.weights }, { slope: { heightAt: slope.heightAt, planes: slope.facets.map((f) => f.region) } });
    const gp = scene.rooms[0].grout.positions;
    let top = 0;
    for (let i = 1; i < gp.length; i += 3) top = Math.max(top, gp[i]);
    expect(top).toBeCloseTo(DEFAULT_FLOOR_OPTIONS.tileThickness - DEFAULT_FLOOR_OPTIONS.groutRecess + slope.rise, 3);
  });
});
