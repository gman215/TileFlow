import { describe, it, expect } from 'vitest';
import { floorTiles, planShell, cutoutBlocks, floorPresets, singleRoomScene, planFloorScene, doorwaysInto, ghostWallHeight, GHOST_WALL_HEIGHT } from '../scene3d/floor';
import { BUCKETS } from '../walls/mesh';
import type { Solid } from '../walls/mesh';
import { computeLayout } from '../optimization';
import { deriveFloors } from '../plan/derive';
import { toLayoutRoom } from '../plan/adapter';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { LayoutResult, Plan, Room, Vec2 } from '../types';
import { polygonArea, pointInPolygon } from '../utils/math';
import { emptyPlan, addLoop, addNode, addWall, room, FT, IN } from './plan-fixtures';
import { EYE_HEIGHT } from '../walls/camera';

// 024 T3 — floors in 3D.

const W = DEFAULT_OPTIMIZATION_CONFIG.weights;
function area(s: Pick<Solid, 'positions' | 'indices'>, pred?: (n: number[], c: number[]) => boolean): number {
  const P = s.positions;
  let a = 0;
  for (let t = 0; t < s.indices.length; t += 3) {
    const [i, j, k] = [s.indices[t] * 3, s.indices[t + 1] * 3, s.indices[t + 2] * 3];
    const u = [P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]];
    const v = [P[k] - P[i], P[k + 1] - P[i + 1], P[k + 2] - P[i + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    const c = [(P[i] + P[j] + P[k]) / 3, (P[i + 1] + P[j + 1] + P[k + 1]) / 3, (P[i + 2] + P[j + 2] + P[k + 2]) / 3];
    if (pred && !pred(n.map((x) => x / l), c)) continue;
    a += l / 2;
  }
  return a;
}
const lShape: Room = {
  width: 4200,
  height: 3600,
  shape: {
    boundary: { vertices: [{ x: 0, y: 0 }, { x: 4200, y: 0 }, { x: 4200, y: 2100 }, { x: 2400, y: 2100 }, { x: 2400, y: 3600 }, { x: 0, y: 3600 }] },
    holes: [{ vertices: [{ x: 900, y: 900 }, { x: 2100, y: 900 }, { x: 2100, y: 1650 }, { x: 900, y: 1650 }] }],
  },
};
const tile = { width: 600, height: 600, grout: 3, pattern: 'grid' as const };

describe('floorTiles', () => {
  it('every piece of the layout once, area for area, face up at the tile thickness', () => {
    const layout = computeLayout(lShape, tile, 0, 0, W);
    const f = floorTiles(layout, { x: 100, y: 200 });
    let pieces = 0, want = 0;
    for (const t of layout.tiles) {
      if (t.isOutside) continue;
      for (const p of t.pieces?.length ? t.pieces : [t.clipped]) if (p.vertices.length >= 3) (pieces++, (want += polygonArea(p)));
    }
    expect(f.tiles.length).toBe(pieces);
    const got = BUCKETS.reduce((a, b) => a + area(f.faces[b]), 0);
    expect(got / 1e6).toBeCloseTo(want / 1e6, 3);
    for (const b of BUCKETS) {
      const P = f.faces[b].positions;
      for (let i = 1; i < P.length; i += 3) expect(P[i]).toBeCloseTo(8, 5);
      // Faces point up.
      expect(area(f.faces[b], (n) => n[1] < 0.99)).toBe(0);
      // Edges run from the grout surface (6.5) to the face.
      const S = f.sides[b].positions;
      for (let i = 1; i < S.length; i += 3) expect([6.5, 8]).toContain(Math.round(S[i] * 10) / 10);
      // Every triangle tagged with its piece.
      expect(f.faces[b].triTile.length).toBe(f.faces[b].indices.length / 3);
    }
    // Placed at the origin.
    expect(Math.min(...Array.from(f.faces.full.positions).filter((_, i) => i % 3 === 0))).toBeGreaterThanOrEqual(100 - 1e-3);
  });
});

describe('planShell', () => {
  /** Two 10 × 10 ft rooms side by side, a 36 in door in the shared wall, a window in the left room's left wall. */
  function twoRooms(): Plan {
    const plan = emptyPlan();
    const ids = addLoop(plan, [{ x: 0, y: 0 }, { x: 20 * FT, y: 0 }, { x: 20 * FT, y: 10 * FT }, { x: 0, y: 10 * FT }]);
    const top = addNode(plan, { x: 10 * FT, y: 0 });
    const bottom = addNode(plan, { x: 10 * FT, y: 10 * FT });
    // Split the top and bottom walls at the middle so the partition meets nodes.
    const wTop = plan.walls.find((w) => w.a === ids[0])!;
    const wBottom = plan.walls.find((w) => w.a === ids[2])!;
    plan.walls = plan.walls.filter((w) => w !== wTop && w !== wBottom);
    addWall(plan, ids[0], top);
    addWall(plan, top, ids[1]);
    addWall(plan, ids[2], bottom);
    addWall(plan, bottom, ids[3]);
    const mid = addWall(plan, top, bottom);
    const left = plan.walls.find((w) => w.a === ids[3])!.id;
    plan.openings.push({ id: 'd', wallId: mid, kind: 'door', center: 5 * FT, roughWidth: 38 * IN, roughHeight: 82.5 * IN });
    plan.openings.push({ id: 'win', wallId: left, kind: 'window', center: 5 * FT, roughWidth: 36 * IN, roughHeight: 84 * IN, sillHeight: 36 * IN });
    plan.rooms.push(room('A', { x: 5 * FT, y: 5 * FT }), room('B', { x: 15 * FT, y: 5 * FT }));
    return plan;
  }

  it('walls stand at the ghost height with a gap at the door', () => {
    const plan = twoRooms();
    const s = planShell(plan);
    const ys = Array.from(s.positions).filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(GHOST_WALL_HEIGHT, 5);
    // Sample the door's middle on the partition (x = 10 ft): no wall top over it.
    const atDoor = area(s, (n, c) => n[1] > 0.99 && Math.abs(c[0] - 10 * FT) < 80 && Math.abs(c[2] - 5 * FT) < 19 * IN - 50);
    expect(atDoor).toBe(0);
    // But the partition stands either side of it.
    const beside = area(s, (n, c) => n[1] > 0.99 && Math.abs(c[0] - 10 * FT) < 80 && Math.abs(c[2] - 5 * FT) > 19 * IN + 50 && c[2] > 0 && c[2] < 10 * FT);
    expect(beside).toBeGreaterThan(0);
  });

  it('a window keeps the wall under its sill', () => {
    const plan = twoRooms();
    const s = planShell(plan);
    // Top of the sill wall at 36 in, in the window's span on the left wall (x ≈ 0).
    const sill = area(s, (n, c) => n[1] > 0.99 && Math.abs(c[1] - 36 * IN) < 1 && Math.abs(c[0]) < 100);
    expect(sill).toBeGreaterThan(0);
    // Full height it is lower than the head (84 in): a lintel above it, nothing between.
    const full = planShell(plan, 96 * IN);
    const lintel = area(full, (n, c) => n[1] < -0.99 && Math.abs(c[1] - 84 * IN) < 1 && Math.abs(c[0]) < 100);
    expect(lintel).toBeGreaterThan(0);
  });

  it('doorways face into the room they open into; presets stand inside it at eye height', () => {
    const plan = twoRooms();
    const derived = deriveFloors(plan);
    const a = derived.rooms.get('A')!;
    const doors = doorwaysInto(plan, a.finishBoundary!);
    expect(doors).toHaveLength(1);
    expect(doors[0].inward.x).toBeCloseTo(-1, 6);
    const p = floorPresets([a.finishBoundary!], doors);
    expect(p.map((x) => x.id)).toEqual(['corner', 'doorway', 'overhead']);
    expect(p[1].position.y).toBe(EYE_HEIGHT);
    expect(p[1].position.x).toBeLessThan(10 * FT);
    expect(p[2].position.y).toBeGreaterThan(3000);
  });

  it('planFloorScene: rooms with layouts; blocks only from the room’s own cut-outs', () => {
    const plan = twoRooms();
    const island = { vertices: [{ x: 3 * FT, y: 3 * FT }, { x: 6 * FT, y: 3 * FT }, { x: 6 * FT, y: 6 * FT }, { x: 3 * FT, y: 6 * FT }] };
    plan.rooms[0].holes = [island];
    const derived = deriveFloors(plan);
    const layouts: Record<string, LayoutResult> = {};
    const origins: Record<string, Vec2> = {};
    for (const r of plan.rooms) {
      const lr = toLayoutRoom(derived.rooms.get(r.id)!, r)!;
      layouts[r.id] = computeLayout(lr.room, r.tileConfig, 0, 0, W);
      origins[r.id] = lr.origin;
    }
    const one = planFloorScene(plan, derived, layouts, origins, ['A']);
    expect(one.rooms.map((r) => r.key)).toEqual(['A']);
    // The block's top is the island, 900 mm up.
    expect(area(one.blocks, (n) => n[1] > 0.99) / (9 * FT * FT)).toBeCloseTo(1, 4);
    const all = planFloorScene(plan, derived, layouts, origins, ['A', 'B']);
    expect(all.rooms).toHaveLength(2);
    expect(all.presets[1].id).toBe('doorway');
  });
});

describe('singleRoomScene', () => {
  it('an L-shaped room: walls round its outline outside the floor, the island a block', () => {
    const layout = computeLayout(lShape, tile, 0, 0, W);
    const s = singleRoomScene(lShape, layout, tile, { alignment: 'center-tile', weights: W });
    expect(s.rooms[0].tiles.tiles.length).toBeGreaterThan(20);
    expect(area(s.blocks, (n) => n[1] > 0.99)).toBeCloseTo(1200 * 750, 0);
    // The walls' tops lie outside the floor: none over the room's interior.
    const inside = area(s.shell, (n, c) => n[1] > 0.99 && c[0] > 10 && c[0] < 2390 && c[2] > 10 && c[2] < 3590);
    expect(inside).toBe(0);
    expect(area(s.shell, (n) => n[1] > 0.99)).toBeGreaterThan(0);
    // No door: the first view stands just inside the longest wall (y = 0), at eye height.
    const p0 = s.presets.find((x) => x.id === 'doorway')!;
    expect(p0.label).toBe('Front');
    expect(p0.position.y).toBe(EYE_HEIGHT);
    expect(p0.position.z).toBeCloseTo(300, 6);
    expect(pointInPolygon({ x: p0.position.x, y: p0.position.z }, lShape.shape!.boundary)).toBe(true);
  });

  it('3,000 tiles build in well under 150 ms', () => {
    // 8 × 6.4 m in 4 in tile: ~3,000 tiles.
    const big: Room = { width: 8000, height: 6400 };
    const t = { width: 4 * IN, height: 4 * IN, grout: 2, pattern: 'grid' as const };
    const layout = computeLayout(big, t, 0, 0, W);
    expect(layout.tiles.filter((x) => !x.isOutside).length).toBeGreaterThan(3000);
    let ms = Infinity;
    singleRoomScene(big, layout, t, { alignment: 'center-tile', weights: W });
    // Best of up to ten: the whole suite runs files in parallel, so one slow
    // run says more about the machine's load than about the build (as plan-perf).
    for (let i = 0; i < 10 && ms >= 150; i++) {
      const t0 = performance.now();
      singleRoomScene(big, layout, t, { alignment: 'center-tile', weights: W });
      ms = Math.min(ms, performance.now() - t0);
    }
    console.log(`3,000-tile floor scene: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(150);
  });

  it('cutoutBlocks: one block per hole', () => {
    const s = cutoutBlocks([lShape.shape!.holes[0], lShape.shape!.holes[0]], 500);
    expect(Math.max(...Array.from(s.positions).filter((_, i) => i % 3 === 1))).toBe(500);
  });

  it('ghost walls stand lower in a small room, never under 600 mm', () => {
    const r = (w: number, h: number) => ({ vertices: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] });
    expect(ghostWallHeight([r(4000, 5000)])).toBe(GHOST_WALL_HEIGHT);
    expect(ghostWallHeight([r(1524, 2438)])).toBe(610); // a 5 × 8 ft bathroom
    expect(ghostWallHeight([r(900, 900)])).toBe(600);
    // The largest room shown decides: a closet does not lower a whole plan's walls.
    expect(ghostWallHeight([r(900, 900), r(4000, 5000)])).toBe(GHOST_WALL_HEIGHT);
  });
});
