import { describe, expect, it } from 'vitest';
import { BENCH_MESH, BUCKETS, computeLayout, foldRun, layoutRun, runMeshData, runSurfaces, singleRoomScene, withMix, type Bucket, type MeshBucket, type Room, type TileConfig, type WallBench, type WallRun, DEFAULT_OPTIMIZATION_CONFIG as C } from '../index';

// 039 — a bench and a curb in 3D: every laid piece once, where it stands, facing out.

const tile: TileConfig = { width: 300, height: 300, grout: 3, pattern: 'grid' };
const area = (b: MeshBucket, keep: (tag: number) => boolean = () => true) => {
  let a = 0;
  const p = (i: number) => [b.positions[i * 3], b.positions[i * 3 + 1], b.positions[i * 3 + 2]];
  for (let t = 0; t < b.triTile.length; t++) {
    if (!keep(b.triTile[t])) continue;
    const [q, r, s] = [0, 1, 2].map((k) => p(b.indices[t * 3 + k]));
    const u = r.map((v, i) => v - q[i]), w = s.map((v, i) => v - q[i]);
    a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
  }
  return a;
};
const all = (f: Record<Bucket, MeshBucket>, keep?: (tag: number) => boolean) => BUCKETS.reduce((a, b) => a + area(f[b], keep), 0);

describe('a bench', () => {
  const run = (bench: Partial<WallBench>): WallRun => ({
    id: 'r', name: 'Walls', tileConfig: tile, alignment: 'center-grout', weights: C.weights,
    panels: [{ id: 'a', width: 900, height: 2000, features: [] }, { id: 'b', width: 1500, height: 2000, features: [], bench: { on: true, side: 'left', offset: 200, width: 700, height: 450, depth: 380, ...bench } }],
  });
  it.each([['in the wall tile', {}, 0], ['in its own, under a slab', { slab: 20, tile: { ...tile, width: 100, height: 100 } }, 1]] as [string, Partial<WallBench>, number][])('%s', (_n, b, sets) => {
    const r = run(b);
    const layout = layoutRun(r, C);
    const surfaces = runSurfaces(r);
    const m = runMeshData(r, layout, surfaces, foldRun(r, surfaces, null, null));
    const on = (tag: number) => m.tiles[tag].interior?.featureId === BENCH_MESH;
    expect(m.niches).toHaveLength(sets);
    const drawn = all(m.faces, on) + m.niches.reduce((a, n) => a + all(n.faces, on), 0);
    expect(drawn / layout.benches![0].total.totalTileArea).toBeCloseTo(1, 4);
    expect(Boolean(m.slabs)).toBe(sets === 1);
    // In front of its own wall, no higher than itself: the wall's normal is from the plan's fold.
    const ys = (sets ? m.niches[0].faces : m.faces);
    let top = 0;
    for (const k of BUCKETS) ys[k].triTile.forEach((tag, t) => { if (on(tag)) for (let c = 0; c < 3; c++) top = Math.max(top, ys[k].positions[ys[k].indices[t * 3 + c] * 3 + 1]); });
    expect(top).toBeCloseTo(sets ? 430 : 450, 1);
  });
  it('none: the same mesh keys as ever', () => {
    const r = run({ on: false });
    const surfaces = runSurfaces(r);
    expect('slabs' in runMeshData(r, layoutRun(r, C), surfaces, foldRun(r, surfaces, null, null))).toBe(false);
  });
});

describe('a curb', () => {
  const room: Room = { width: 1500, height: 900, shower: { drain: { kind: 'centre', at: { x: 750, y: 450 }, size: 100 }, slope: 1 / 48, curb: { wall: 2, height: 100 } } };
  const scene = (r: Room) => singleRoomScene(r, withMix(computeLayout(r, tile, 0, 0, C.weights), r, tile), tile, { alignment: 'center-tile', weights: C.weights });
  it('every piece once, outside the pan, and the wall over it open', () => {
    const r = { ...room, curbTile: { on: true, width: 125 } };
    const curb = withMix(computeLayout(r, tile, 0, 0, C.weights), r, tile).curb!;
    const s = scene(r);
    expect(s.rooms.map((x) => x.key)).toEqual(['room', 'room:curb']);
    const t = s.rooms[1].tiles;
    expect(all(t.faces) / curb.result.totalTileArea).toBeCloseTo(1, 4);
    for (const k of BUCKETS) for (let i = 0; i < t.faces[k].positions.length; i += 3) {
      const [y, z] = [t.faces[k].positions[i + 1], t.faces[k].positions[i + 2]];
      expect(z).toBeGreaterThan(899.9);
      expect(z).toBeLessThan(1025.1);
      expect(y).toBeLessThan(108.1);
    }
    const plain = scene(room);
    expect(plain.rooms.map((x) => x.key)).toEqual(['room']);
    // No wall left over the curb, where there is one without it.
    const over = ({ positions: p, indices: x }: { positions: Float32Array; indices: Uint32Array }) => {
      let n = 0;
      for (let i = 0; i < x.length; i += 3) {
        const mid = (k: number) => (p[x[i] * 3 + k] + p[x[i + 1] * 3 + k] + p[x[i + 2] * 3 + k]) / 3;
        if (mid(0) > 10 && mid(0) < 1490 && mid(2) > 901) n++;
      }
      return n;
    };
    expect(over(plain.shell)).toBeGreaterThan(0);
    expect(over(s.shell)).toBe(0);
  });
});
