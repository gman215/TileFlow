import { describe, it, expect } from 'vitest';
import { triangulate, bandsOf } from '../walls/triangulate';
import { runMeshData, BUCKETS, DEFAULT_MESH_OPTIONS, type Bucket, type MeshBucket, type Solid } from '../walls/mesh';
import { foldRun } from '../walls/fold';
import { runSurfaces } from '../walls/surface';
import { layoutRun } from '../walls/layout';
import { DEFAULT_OPTIMIZATION_CONFIG, MM_PER_INCH } from '../types';
import type { PatternType, Polygon, WallFeature, WallPanel, WallRun } from '../types';
import { polygonArea } from '../utils/math';

// 020 T2 — triangles for a laid wall run.

const IN = MM_PER_INCH;
const ring = (pts: [number, number][]): Polygon => ({ vertices: pts.map(([x, y]) => ({ x, y })) });
const triArea2D = (p: Polygon, tris: number[]) => {
  let a = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const [u, v, w] = [p.vertices[tris[t]], p.vertices[tris[t + 1]], p.vertices[tris[t + 2]]];
    a += Math.abs((v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x)) / 2;
  }
  return a;
};
/** Total area of a solid's triangles, and their normals. */
function area3D(s: Pick<Solid, 'positions' | 'indices'>, onlyTris?: (t: number) => boolean): number {
  const P = s.positions;
  let a = 0;
  for (let t = 0; t < s.indices.length; t += 3) {
    if (onlyTris && !onlyTris(t / 3)) continue;
    const [i, j, k] = [s.indices[t] * 3, s.indices[t + 1] * 3, s.indices[t + 2] * 3];
    const u = [P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]];
    const v = [P[k] - P[i], P[k + 1] - P[i + 1], P[k + 2] - P[i + 2]];
    a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return a;
}

describe('triangulate', () => {
  const shapes: [string, Polygon][] = [
    ['square', ring([[0, 0], [300, 0], [300, 300], [0, 300]])],
    ['L (notched tile)', ring([[0, 0], [300, 0], [300, 120], [180, 120], [180, 300], [0, 300]])],
    ['U', ring([[0, 0], [300, 0], [300, 300], [200, 300], [200, 100], [100, 100], [100, 300], [0, 300]])],
    ['hexagon', { vertices: Array.from({ length: 6 }, (_, i) => ({ x: 100 * Math.cos((i * Math.PI) / 3), y: 100 * Math.sin((i * Math.PI) / 3) })) }],
    ['clockwise L with a collinear point', ring([[0, 0], [0, 300], [180, 300], [180, 120], [240, 120], [300, 120], [300, 0]])],
  ];
  for (const [name, p] of shapes) {
    it(`${name}: triangles cover exactly its area`, () => {
      const tris = triangulate(p);
      expect(tris.length % 3).toBe(0);
      // n − 2 triangles; a collinear point may be clipped away first (n − 3).
      expect([p.vertices.length - 2, p.vertices.length - 3]).toContain(tris.length / 3);
      expect(triArea2D(p, tris)).toBeCloseTo(polygonArea(p), 6);
    });
  }
  it('a degenerate ring gives nothing', () => {
    expect(triangulate(ring([[0, 0], [1, 0], [2, 0]]))).toEqual([]);
  });
  it('bandsOf: a wall less a window and a round valve, in simple pieces that add up', () => {
    const wall = ring([[0, 0], [1000, 0], [1000, 2000], [0, 2000]]);
    const win = ring([[200, 300], [600, 300], [600, 900], [200, 900]]);
    const valve = { vertices: Array.from({ length: 32 }, (_, i) => ({ x: 700 + 90 * Math.cos((i * Math.PI) / 16), y: 1200 + 90 * Math.sin((i * Math.PI) / 16) })) };
    const bands = bandsOf(wall, [win, valve]);
    const total = bands.reduce((a, b) => a + triArea2D(b, triangulate(b)), 0);
    expect(total).toBeCloseTo(polygonArea(wall) - polygonArea(win) - polygonArea(valve), 3);
  });
});

const panel = (id: string, width: number, height: number, features: WallFeature[] = [], corner?: WallPanel['corner']): WallPanel => ({ id, width, height, features, ...(corner ? { corner } : {}) });
const showerRun = (pattern: PatternType, w: number, h: number, features: WallFeature[][] = [[], [], []], extra: Partial<WallRun> = {}): WallRun => ({
  id: 'r',
  name: 'Shower',
  panels: [panel('L', 36 * IN, 96 * IN, features[0], 'inside'), panel('B', 60 * IN, 96 * IN, features[1], 'inside'), panel('R', 36 * IN, 96 * IN, features[2])],
  tileConfig: { width: w, height: h, grout: 2, pattern },
  alignment: 'center-tile',
  weights: DEFAULT_OPTIMIZATION_CONFIG.weights,
  ...extra,
});
const meshOf = (r: WallRun) => {
  const s = runSurfaces(r);
  const l = layoutRun(r, DEFAULT_OPTIMIZATION_CONFIG, s);
  const fr = foldRun(r, s);
  return { s, l, fr, m: runMeshData(r, l, s, fr) };
};
const bucketOf = (isFull: boolean, variant?: 0 | 1): Bucket => (variant === 1 ? (isFull ? 'full-dark' : 'cut-dark') : isFull ? 'full' : 'cut');

describe('runMeshData — tiles', () => {
  const PATTERNS: [PatternType, number, number][] = [
    ['grid', 300, 300],
    ['offset-1/2', 600, 300],
    ['offset-1/3', 600, 300],
    ['offset-1/4', 600, 300],
    ['herringbone', 300, 100],
    ['diagonal-45', 300, 300],
    ['basketweave', 600, 299],
    ['checkerboard', 300, 300],
    ['hexagon', 200, 200],
  ];
  for (const [pattern, w, h] of PATTERNS) {
    it(`${pattern}: every piece drawn once, per colour, area for area`, () => {
      const { l, m } = meshOf(showerRun(pattern, w, h));
      const want: Record<Bucket, number> = { full: 0, cut: 0, 'full-dark': 0, 'cut-dark': 0 };
      let pieces = 0;
      for (const p of l.panels) for (const t of p.result.tiles) {
        for (const poly of t.pieces?.length ? t.pieces : [t.clipped]) {
          if (poly.vertices.length < 3) continue;
          want[bucketOf(t.isFull, t.variant)] += polygonArea(poly);
          pieces++;
        }
      }
      for (const b of BUCKETS) expect(area3D(m.faces[b]) / 1e6).toBeCloseTo(want[b] / 1e6, 4);
      expect(m.tiles.length).toBe(pieces);
      // Every triangle maps back to a real piece of a real tile on its wall.
      for (const b of BUCKETS) {
        expect(m.faces[b].triTile.length).toBe(m.faces[b].indices.length / 3);
        for (const k of m.faces[b].triTile) {
          const ref = m.tiles[k];
          const tile = l.panels.find((p) => p.panelId === ref.panelId)!.result.tiles.find((t) => t.id === ref.tileId)!;
          expect(bucketOf(tile.isFull, tile.variant)).toBe(b);
        }
      }
    });
  }

  // 019 — where a tile photo falls on each face.
  const uvsInRange = (b: MeshBucket) => {
    if (!b.positions.length) return;
    expect(b.uvs).toBeDefined();
    expect(b.uvs!.length).toBe((b.positions.length / 3) * 2);
    for (const u of b.uvs!) {
      expect(u).toBeGreaterThanOrEqual(-1e-6);
      expect(u).toBeLessThanOrEqual(1 + 1e-6);
    }
  };
  for (const [pattern, w, h] of PATTERNS) {
    it(`${pattern}: every face vertex has a UV on its tile's photo (019)`, () => {
      const { m } = meshOf(showerRun(pattern, w, h));
      for (const b of BUCKETS) uvsInRange(m.faces[b]);
      // Edges carry none.
      for (const b of BUCKETS) expect(m.sides[b].uvs).toBeUndefined();
    });
  }
  it('a full tile spans the whole photo (019)', () => {
    const { m } = meshOf(showerRun('grid', 300, 300));
    const uv = m.faces.full.uvs!;
    // The first full piece's four corners land on the four UV corners.
    const corners = new Set<string>();
    for (let i = 0; i < 8; i += 2) corners.add(`${Math.round(uv[i])},${Math.round(uv[i + 1])}`);
    expect([...corners].sort()).toEqual(['0,0', '0,1', '1,0', '1,1']);
  });

  it('faces stand off the wall by the tile thickness and face the viewer', () => {
    const { fr, m } = meshOf(showerRun('grid', 300, 300));
    const fB = fr[1];
    const b: MeshBucket = m.faces.full;
    let checked = 0;
    for (let t = 0; t < b.indices.length; t += 3) {
      if (m.tiles[b.triTile[t / 3]].panelId !== 'B') continue;
      const P = b.positions;
      const [i, j, k] = [b.indices[t] * 3, b.indices[t + 1] * 3, b.indices[t + 2] * 3];
      // Distance off the back wall's plane.
      const off = (P[i] - fB.origin.x) * fB.normal.x + (P[i + 1] - fB.origin.y) * fB.normal.y + (P[i + 2] - fB.origin.z) * fB.normal.z;
      expect(off).toBeCloseTo(DEFAULT_MESH_OPTIONS.tileThickness, 3);
      // Wound toward the viewer.
      const u = [P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]];
      const v = [P[k] - P[i], P[k + 1] - P[i + 1], P[k + 2] - P[i + 2]];
      const nz = u[0] * v[1] - u[1] * v[0];
      expect(Math.sign(nz)).toBe(Math.sign(fB.normal.z));
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('runMeshData — wall and features', () => {
  const niche: WallFeature = { id: 'n', kind: 'niche', x: 24 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN };
  const win: WallFeature = { id: 'w', kind: 'window', x: 6 * IN, y: 60 * IN, width: 24 * IN, height: 24 * IN };
  const valve = (cx: number, cy: number): WallFeature => ({ id: 'v', kind: 'valve', x: cx - 3.5 * IN, y: cy - 3.5 * IN, width: 7 * IN, height: 7 * IN, round: true });

  it('the backing is each wall less its openings', () => {
    const { m } = meshOf(showerRun('grid', 300, 300, [[win], [niche], []]));
    const walls = (36 + 60 + 36) * 96 * IN * IN;
    const openings = 24 * 24 * IN * IN + 12 * 24 * IN * IN;
    expect(area3D(m.backing) / 1e6).toBeCloseTo((walls - openings) / 1e6, 4);
  });

  it('a niche is a five-sided box 89 mm deep', () => {
    const { fr, m } = meshOf(showerRun('grid', 300, 300, [[], [niche], []]));
    const n = m.features.find((f) => f.featureId === 'n')!;
    expect(n.role).toBe('niche');
    expect(n.solid.indices.length / 3).toBe(2 + 4 * 2);
    const fB = fr[1];
    const P = n.solid.positions;
    let deepest = 0;
    for (let i = 0; i < P.length; i += 3) {
      const off = (P[i] - fB.origin.x) * fB.normal.x + (P[i + 2] - fB.origin.z) * fB.normal.z;
      deepest = Math.min(deepest, off);
    }
    expect(deepest).toBeCloseTo(-89, 3); // Float32 positions
    // Back + returns: 12 × 24 in back, returns round its 72 in perimeter from
    // the grout's surface (024: 8 − 1.5 mm off the wall) to 89 mm into it.
    const g = DEFAULT_MESH_OPTIONS.tileThickness - DEFAULT_MESH_OPTIONS.groutRecess;
    expect(area3D(n.solid) / 1e6).toBeCloseTo((12 * 24 * IN * IN + 72 * IN * (89 + g)) / 1e6, 4);
  });

  // 024 T1 — grout below the face, the wall's thickness in openings.
  it('the grout surface sits 1.5 mm below the tile face; tile edges span only that lip', () => {
    // One wall, so every backing vertex is on its plane.
    const one: WallRun = { ...showerRun('grid', 300, 300), panels: [panel('B', 60 * IN, 96 * IN)] };
    const { fr, m } = meshOf(one);
    const fB = fr[0];
    const off = (P: Float32Array, i: number) => (P[i] - fB.origin.x) * fB.normal.x + (P[i + 2] - fB.origin.z) * fB.normal.z;
    const P = m.backing.positions;
    expect(P.length).toBeGreaterThan(0);
    for (let i = 0; i < P.length; i += 3) expect(off(P, i)).toBeCloseTo(8 - 1.5, 3);
    const S = m.sides.full;
    const offs = new Set<number>();
    for (let t = 0; t < S.triTile.length; t++) {
      if (m.tiles[S.triTile[t]].panelId !== 'B') continue;
      for (let c = 0; c < 3; c++) offs.add(Math.round(off(S.positions, S.indices[t * 3 + c] * 3) * 10) / 10);
    }
    expect([...offs].sort((a, b) => a - b)).toEqual([6.5, 8]);
  });

  it('a window has jambs: a return 100 mm into the wall round the opening', () => {
    const { m } = meshOf(showerRun('grid', 300, 300, [[win], [], []]));
    const jamb = m.features.find((f) => f.featureId === 'w' && f.role === 'jamb')!;
    expect(jamb).toBeDefined();
    expect(jamb.solid.indices.length / 3).toBe(4 * 2);
    expect(area3D(jamb.solid) / 1e6).toBeCloseTo((96 * IN * (100 + 6.5)) / 1e6, 4);
    // The pane is still there, and a niche gets no jamb (it has its own box).
    expect(m.features.some((f) => f.featureId === 'w' && f.role === 'pane')).toBe(true);
    const n = meshOf(showerRun('grid', 300, 300, [[], [niche], []])).m;
    expect(n.features.filter((f) => f.role === 'jamb')).toHaveLength(0);
  });

  it('faces carry the uncut tile size for edge easing; hexagons carry none', () => {
    const { m } = meshOf(showerRun('offset-1/2', 600, 300));
    const sz = m.faces.full.sizes!;
    expect(sz.length).toBe((m.faces.full.positions.length / 3) * 2);
    expect(Math.max(sz[0], sz[1])).toBeCloseTo(600, 3);
    expect(Math.min(sz[0], sz[1])).toBeCloseTo(300, 3);
    const hex = meshOf(showerRun('hexagon', 200, 200)).m;
    for (const b of BUCKETS) for (const v of hex.faces[b].sizes ?? []) expect(v).toBe(0);
    for (const b of BUCKETS) expect(m.sides[b].sizes).toBeUndefined();
  });

  it('a drilled valve is a plate on its tile, not an opening', () => {
    // Centre a tile on the valve so it is drilled (014 AC-2.3).
    const r = showerRun('grid', 12 * IN, 24 * IN, [[], [valve(30 * IN, 48 * IN)], []], { anchor: { kind: 'feature-centre', featureId: 'v' } });
    const { l, m } = meshOf(r);
    expect(l.holes).toHaveLength(1);
    expect(area3D(m.backing) / 1e6).toBeCloseTo(((36 + 60 + 36) * 96 * IN * IN) / 1e6, 4);
    const plate = m.features.find((f) => f.featureId === 'v')!;
    expect(plate.role).toBe('plate');
    // The 32-sided outline 014 cuts round, not a true circle.
    const r32 = 3.5 * IN;
    expect(area3D(plate.solid) / 1e6).toBeCloseTo((16 * r32 * r32 * Math.sin(Math.PI / 16)) / 1e6, 4);
  });

  it('a refused feature is an outline only', () => {
    const out: WallFeature = { id: 'x', kind: 'niche', x: 30 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN }; // past a 36 in wall
    const { m } = meshOf(showerRun('grid', 300, 300, [[out], [], []]));
    const f = m.features.find((q) => q.featureId === 'x')!;
    expect(f.role).toBe('refused');
    expect(f.solid.indices.length).toBe(0);
    expect(f.outline.length).toBe(4);
  });

  it('the ledger is a segment across each wall tall enough', () => {
    const r = showerRun('grid', 300, 300, [[], [], []], { startHeight: 1000 });
    r.panels[2] = { ...r.panels[2], height: 800 }; // a short return: under the ledger
    const { m } = meshOf(r);
    expect(m.ledger).toHaveLength(2);
    for (const [a, b] of m.ledger) {
      expect(a.y).toBeCloseTo(1000, 6);
      expect(b.y).toBeCloseTo(1000, 6);
    }
  });

  it('a mosaic of over 15 000 tiles on the whole shower builds quickly', () => {
    // 20 mm mosaic, 2 mm joints: 21.5 mm pitch over 3353 × 2438 mm of wall.
    const r = showerRun('grid', 20, 20);
    const s = runSurfaces(r);
    const l = layoutRun(r, DEFAULT_OPTIMIZATION_CONFIG, s);
    const fr = foldRun(r, s);
    const n = l.total.fullTileCount + l.total.cutTileCount;
    // Warm once, then the best of three: the build's cost, not JIT start-up
    // while other test files share the CPU (alone it measures ~60–100 ms).
    let m = runMeshData(r, l, s, fr);
    let ms = Infinity;
    // Up to ten tries, stopping once under the bar: the full suite runs files in
    // parallel, so one slow run measures the machine's load, not the build.
    for (let i = 0; i < 10 && ms >= 300; i++) {
      const t0 = performance.now();
      m = runMeshData(r, l, s, fr);
      ms = Math.min(ms, performance.now() - t0);
    }
    expect(n).toBeGreaterThan(15_000);
    expect(m.tiles.length).toBeGreaterThanOrEqual(n);
    expect(ms).toBeLessThan(300);
  });
});

import { floorMeshData, footprintSolid } from '../walls/mesh';
import { computeLayout } from '../optimization';

describe('the floor under a run', () => {
  it('a floor layout lies flat at its plan origin, piece for piece', () => {
    const room = { width: 1524, height: 914.4 };
    const res = computeLayout(room, { width: 300, height: 300, grout: 2, pattern: 'grid' }, 0, 0, DEFAULT_OPTIMIZATION_CONFIG.weights);
    const f = floorMeshData(res, { x: 1000, y: 2000 });
    // 019 — the floor's faces carry UVs too, inside each tile's photo.
    for (const b of BUCKETS) {
      const fb = f.faces[b];
      if (!fb.positions.length) continue;
      expect(fb.uvs!.length).toBe((fb.positions.length / 3) * 2);
      for (const u of fb.uvs!) expect(u >= -1e-6 && u <= 1 + 1e-6).toBe(true);
    }
    const total = BUCKETS.reduce((a, b) => a + area3D(f.faces[b]), 0);
    expect(total).toBeCloseTo(res.totalTileArea, 0);
    const P = f.faces.full.positions;
    for (let i = 0; i < P.length; i += 3) {
      expect(P[i + 1]).toBe(1);
      expect(P[i]).toBeGreaterThanOrEqual(1000 - 1e-3);
      expect(P[i + 2]).toBeGreaterThanOrEqual(2000 - 1e-3);
    }
  });

  it('a shower’s plain floor is the area its walls enclose; one wall gets a 1 m strip', () => {
    const { fr } = meshOf(showerRun('grid', 300, 300));
    expect(area3D(footprintSolid(fr)) / (IN * IN)).toBeCloseTo(60 * 36, 0);
    const one: WallRun = { ...showerRun('grid', 300, 300), panels: [panel('A', 96 * IN, 96 * IN)] };
    const s = runSurfaces(one);
    expect(area3D(footprintSolid(foldRun(one, s)))).toBeCloseTo(96 * IN * 1000, 0);
  });
});

// 032 — the inside of a niche, on the back wall ('B').
describe('runMeshData — a niche tiled inside', () => {
  const D = 3.5 * IN;
  const niche = (interior?: WallFeature['interior'], size: Partial<WallFeature> = {}): WallFeature => ({ id: 'n', kind: 'niche', x: 24 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN, ...size, ...(interior ? { interior } : {}) });
  const build = (f: WallFeature) => meshOf(showerRun('offset-1/3', 24 * IN, 12 * IN, [[], [f], []]));
  const mosaic = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' as const };
  const insideArea = (l: ReturnType<typeof meshOf>['l']) => l.interiors![0].total.totalTileArea;
  const all = (set: Record<Bucket, MeshBucket>) => BUCKETS.reduce((a, b) => a + area3D(set[b]), 0);
  const outOf = (fr: ReturnType<typeof meshOf>['fr'], p: Float32Array, i: number) => {
    const f = fr.find((x) => x.panelId === 'B')!;
    return (p[i] - f.origin.x) * f.normal.x + (p[i + 2] - f.origin.z) * f.normal.z;
  };

  it('the run’s tile joins the wall’s, area for area, and the untiled box goes', () => {
    const { l, m } = build(niche({ tiled: true, depth: D, shelves: [300], shelfThickness: 19 }));
    const wall = l.panels.reduce((a, p) => a + p.result.totalTileArea, 0);
    expect(all(m.faces) / 1e6).toBeCloseTo((wall + insideArea(l)) / 1e6, 4);
    expect(m.niches).toEqual([]);
    expect(m.features.filter((f) => f.featureId === 'n')).toEqual([]);
    const inside = m.tiles.filter((t) => t.interior);
    expect(new Set(inside.map((t) => t.interior!.faceId))).toEqual(new Set(l.interiors![0].faces.map((f) => f.id)));
  });

  it('another tile is kept apart, its faces between the wall and the niche’s depth, all looking into the opening', () => {
    const { l, m, fr } = build(niche({ tiled: true, depth: D, tile: mosaic }));
    expect(m.niches).toHaveLength(1);
    const [n] = m.niches;
    expect(all(n.faces) / 1e6).toBeCloseTo(insideArea(l) / 1e6, 4);
    expect(m.tiles.filter((t) => t.interior)).toHaveLength(BUCKETS.reduce((a, b) => a + new Set(n.faces[b].triTile).size, 0));
    const frame = fr.find((x) => x.panelId === 'B')!;
    const c = 30 * IN;
    const mid = { x: frame.origin.x + frame.along.x * c + frame.normal.x * (8 - D / 2), y: 60 * IN, z: frame.origin.z + frame.along.z * c + frame.normal.z * (8 - D / 2) };
    for (const b of BUCKETS) {
      const { positions: P, indices: I } = n.faces[b];
      for (let i = 0; i < P.length; i += 3) {
        expect(outOf(fr, P, i)).toBeGreaterThan(8 - D - 0.01);
        expect(outOf(fr, P, i)).toBeLessThan(8 + 0.01);
      }
      for (let t = 0; t < I.length; t += 3) {
        const v = [0, 1, 2].map((k) => [0, 1, 2].map((a) => P[I[t + k] * 3 + a]));
        const u = v[1].map((x, a) => x - v[0][a]);
        const w = v[2].map((x, a) => x - v[0][a]);
        const nrm = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        expect(nrm[0] * (mid.x - v[0][0]) + nrm[1] * (mid.y - v[0][1]) + nrm[2] * (mid.z - v[0][2])).toBeGreaterThan(0);
      }
    }
  });

  it('a niche within one tile is opened in it', () => {
    const f = niche({ tiled: true, depth: D }, { x: 27 * IN, y: 46 * IN, width: 4 * IN, height: 4 * IN });
    const { l, m } = build(f);
    expect(l.holes.map((h) => h.featureId)).toEqual(['n']);
    const wall = l.panels.reduce((a, p) => a + p.result.totalTileArea, 0);
    expect(all(m.faces) / 1e6).toBeCloseTo((wall - f.width * f.height + insideArea(l)) / 1e6, 4);
  });

  it('not tiled: the plain box, as deep as it is set, 89 mm when it never was', () => {
    const deep = (f: WallFeature) => {
      const { m, fr } = build(f);
      const s = m.features.find((x) => x.role === 'niche')!.solid.positions;
      let min = Infinity;
      for (let i = 0; i < s.length; i += 3) min = Math.min(min, outOf(fr, s, i));
      return min;
    };
    expect(deep(niche())).toBeCloseTo(-89, 3);
    expect(deep(niche({ tiled: false, depth: 140 }))).toBeCloseTo(8 - 140, 3);
  });
});
