import { describe, it, expect } from 'vitest';
import { upperWall, baseFixture, BASE_HEIGHT, CEILING } from '../walls/room';
import { extrude, insetConvex } from '../scene3d/solid';
import { foldRun } from '../walls/fold';
import { runSurfaces } from '../walls/surface';
import { DEFAULT_OPTIMIZATION_CONFIG, MM_PER_INCH } from '../types';
import type { Polygon, WallPanel, WallRun } from '../types';
import { Builder, type Solid } from '../walls/mesh';

// 024 T2 — the room round a run.

const IN = MM_PER_INCH;
const panel = (id: string, w: number, h: number, corner?: WallPanel['corner']): WallPanel => ({ id, width: w, height: h, features: [], ...(corner ? { corner } : {}) });
const run = (panels: WallPanel[]): WallRun => ({ id: 'r', name: 'R', panels, tileConfig: { width: 300, height: 300, grout: 2, pattern: 'grid' }, alignment: 'center-tile', weights: DEFAULT_OPTIMIZATION_CONFIG.weights });
const framesOf = (r: WallRun) => foldRun(r, runSurfaces(r));
const tub = () => run([panel('L', 30 * IN, 72 * IN, 'inside'), panel('B', 60 * IN, 72 * IN, 'inside'), panel('R', 30 * IN, 72 * IN)]);

/** Each triangle's area and unit normal. */
function tris(s: Solid) {
  const P = s.positions;
  const out: { area: number; n: [number, number, number]; c: [number, number, number] }[] = [];
  for (let t = 0; t < s.indices.length; t += 3) {
    const [i, j, k] = [s.indices[t] * 3, s.indices[t + 1] * 3, s.indices[t + 2] * 3];
    const u = [P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]];
    const v = [P[k] - P[i], P[k + 1] - P[i + 1], P[k + 2] - P[i + 2]];
    const n: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    out.push({ area: l / 2, n: [n[0] / l, n[1] / l, n[2] / l], c: [(P[i] + P[j] + P[k]) / 3, (P[i + 1] + P[j + 1] + P[k + 1]) / 3, (P[i + 2] + P[j + 2] + P[k + 2]) / 3] });
  }
  return out;
}
const area = (s: Solid) => tris(s).reduce((a, t) => a + t.area, 0);
const maxY = (s: Solid) => Math.max(...Array.from(s.positions).filter((_, i) => i % 3 === 1));

describe('upperWall', () => {
  it('fills each panel from its top to the ceiling, facing the room', () => {
    const fr = framesOf(tub());
    const s = upperWall(fr);
    const want = (30 + 60 + 30) * IN * (CEILING - 72 * IN);
    expect(area(s)).toBeCloseTo(want, 0);
    expect(maxY(s)).toBeCloseTo(CEILING, 3);
    // Every triangle faces the same way as its wall.
    for (const t of tris(s)) expect(fr.some((f) => t.n[0] * f.normal.x + t.n[2] * f.normal.z > 0.99)).toBe(true);
  });
  it('nothing above a panel already at the ceiling; lifted with the run', () => {
    expect(upperWall(framesOf(run([panel('A', 1000, CEILING)]))).indices.length).toBe(0);
    const lifted = upperWall(framesOf(run([panel('A', 1000, 1800)])), CEILING, 380);
    expect(area(lifted)).toBeCloseTo(1000 * (CEILING - 1800 - 380), 0);
  });
});

describe('baseFixture', () => {
  it('floor: nothing', () => {
    expect(baseFixture(framesOf(tub()), 'floor')).toBeNull();
  });
  it('tub: fills the U at 380 mm with a rim and a basin', () => {
    const fr = framesOf(tub());
    const f = baseFixture(fr, 'tub')!;
    expect(maxY(f.body)).toBeCloseTo(BASE_HEIGHT.tub, 3);
    // The rim (top of the body) plus the basin floor cover the tub's footprint.
    const upTop = tris(f.body).filter((t) => t.n[1] > 0.99 && Math.abs(t.c[1] - 380) < 1e-3).reduce((a, t) => a + t.area, 0);
    const basinFloor = tris(f.top).filter((t) => t.n[1] > 0.99).reduce((a, t) => a + t.area, 0);
    expect(upTop + basinFloor).toBeCloseTo(60 * IN * 30 * IN, -2);
    expect(basinFloor).toBeCloseTo((60 * IN - 140) * (30 * IN - 140), -2);
  });
  it('tub sides face outward', () => {
    const fr = framesOf(tub());
    const f = baseFixture(fr, 'tub')!;
    const cx = (60 * IN) / 2;
    for (const t of tris(f.body)) {
      if (Math.abs(t.n[1]) > 0.5) continue;
      // From the footprint's middle out to the triangle, along its normal.
      const mid = { x: fr[1].origin.x + fr[1].along.x * cx + fr[1].normal.x * 15 * IN, z: fr[1].origin.z + fr[1].along.z * cx + fr[1].normal.z * 15 * IN };
      expect((t.c[0] - mid.x) * t.n[0] + (t.c[2] - mid.z) * t.n[2]).toBeGreaterThan(0);
    }
  });
  it('counter: 610 mm cabinet and a 900 mm top in front of a backsplash', () => {
    const fr = framesOf(run([panel('A', 2400, 450)]));
    const f = baseFixture(fr, 'counter')!;
    expect(maxY(f.top)).toBeCloseTo(900, 3);
    const top = tris(f.top).filter((t) => t.n[1] > 0.99).reduce((a, t) => a + t.area, 0);
    expect(top).toBeCloseTo(2400 * 635, 0);
    const cab = tris(f.body).filter((t) => t.n[1] > 0.99).reduce((a, t) => a + t.area, 0);
    expect(cab).toBeCloseTo(2400 * 610, 0);
  });
  it('counter round an inside corner: the two tops do not overlap', () => {
    const fr = framesOf(run([panel('A', 2400, 450, 'inside'), panel('B', 1800, 450)]));
    const f = baseFixture(fr, 'counter')!;
    const top = tris(f.top).filter((t) => t.n[1] > 0.99).reduce((a, t) => a + t.area, 0);
    expect(top).toBeCloseTo(2400 * 635 + (1800 - 635) * 635, 0);
  });
});

describe('solids', () => {
  const sq: Polygon = { vertices: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 500 }, { x: 0, y: 500 }] };
  it('extrude: a top and four outward sides, either winding', () => {
    for (const p of [sq, { vertices: [...sq.vertices].reverse() }]) {
      const b = new Builder();
      extrude(b, p, 0, 900);
      const s = b.solid();
      expect(area(s)).toBeCloseTo(1000 * 500 + 2 * (1000 + 500) * 900, 0);
      for (const t of tris(s)) {
        if (t.n[1] > 0.99) continue;
        expect((t.c[0] - 500) * t.n[0] + (t.c[2] - 250) * t.n[2]).toBeGreaterThan(0);
      }
    }
  });
  it('insetConvex: a rectangle in by 70 mm; an L or a sliver gives null', () => {
    const i = insetConvex(sq, 70)!;
    const xs = i.vertices.map((v) => v.x).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(70, 6);
    expect(xs[3]).toBeCloseTo(930, 6);
    const L: Polygon = { vertices: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 100 }, { x: 0, y: 100 }] };
    expect(insetConvex(L, 5)).toBeNull();
    expect(insetConvex(sq, 300)).toBeNull();
  });
});
