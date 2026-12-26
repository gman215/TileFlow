import { describe, expect, it } from 'vitest';
import { cameraPresets, foldRun, layoutRun, runMeshData, runSurfaces, upperWall, DEFAULT_OPTIMIZATION_CONFIG as C, type Solid, type WallPanel, type WallRun, type WallTop } from '../index';

// 043 — a sloped wall in 3D.
const IN = 25.4;
const FT = 12 * IN;
const down: WallTop = { kind: 'slope', low: 'right', to: 4 * FT };
const wall = (id: string, width: number, height: number, top?: WallTop): WallPanel => ({ id, width: width * FT, height: height * FT, features: [], corner: 'inside', ...(top ? { top } : {}) });
const run = (edit: Partial<WallRun> = {}): WallRun => ({ id: 'r', name: 'Attic', panels: [wall('b', 6, 8), wall('a', 10, 8, down)], tileConfig: { width: FT, height: FT, grout: 3, pattern: 'grid' }, alignment: 'center-tile', weights: { alpha: 0.7, beta: 0.3 }, ...edit });
const area = (s: Solid) => {
  let a = 0;
  for (let i = 0; i < s.indices.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => Array.from(s.positions.slice(s.indices[i + k] * 3, s.indices[i + k] * 3 + 3)));
    const u = q.map((v, k) => v - p[k]);
    const w = r.map((v, k) => v - p[k]);
    a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
  }
  return a / (FT * FT);
};
const mesh = (r: WallRun) => { const s = runSurfaces(r); const l = layoutRun(r, C, s); const f = foldRun(r, s); return { f, l, m: runMeshData(r, l, s, f) }; };

describe('a sloped wall in 3D', () => {
  it('has the wall behind the tile cut to the slope', () => {
    expect(area(mesh(run()).m.backing)).toBeCloseTo(48 + 60, 3);
  });
  it('and the band behind and in front', () => {
    const { m } = mesh(run({ band: { on: true, bottom: 5 * FT, rows: 1, tile: { width: 6 * IN, height: 3 * IN, grout: 2, pattern: 'grid' } } }));
    const strip = (0.25 * (7.5 + 6.875)) / 2;
    expect(area(m.niches.find((n) => n.panelId === 'a')!.backing)).toBeCloseTo(strip, 3);
    expect(area(m.backing)).toBeCloseTo(108 - strip - 0.25 * 6, 3);
  });
  it('stops the ledger where the wall ends', () => {
    const { m } = mesh(run({ startHeight: 6 * FT }));
    const long = m.ledger.map(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / FT);
    expect(long.map((x) => +x.toFixed(6))).toEqual([6, 5]);
  });
  it('paints no wall over the slope, and looks at the wall there is', () => {
    const { f } = mesh(run());
    expect(area(upperWall(f, 9 * FT))).toBeCloseTo(6, 3);
    const flat = mesh(run({ panels: [wall('b', 6, 8), wall('a', 10, 8)] })).f;
    const at = (frames: typeof f) => cameraPresets(frames).find((c) => c.id === 'wall-2')!;
    expect(at(f).target).toEqual(at(flat).target);
    expect(cameraPresets(f).map((c) => c.id)).toEqual(cameraPresets(flat).map((c) => c.id));
  });
});
