import { describe, it, expect } from 'vitest';
import { foldRun, toWorld, type PanelFrame, type Vec3 } from '../walls/fold';
import { runSurfaces } from '../walls/surface';
import { panelsFromPlan, resolveRun, planFace } from '../walls/plan';
import { deriveFloors } from '../plan/derive';
import { DEFAULT_OPTIMIZATION_CONFIG, MM_PER_INCH } from '../types';
import type { WallPanel, WallRun } from '../types';
import { rect12x10, FT } from './plan-fixtures';

// 020 T1 — wall runs folded into 3D.

const IN = MM_PER_INCH;
const panel = (id: string, width: number, height: number, corner?: WallPanel['corner'], continuity?: WallPanel['continuity']): WallPanel => ({
  id,
  width,
  height,
  features: [],
  ...(corner ? { corner } : {}),
  ...(continuity ? { continuity } : {}),
});
const run = (panels: WallPanel[]): WallRun => ({
  id: 'r',
  name: 'Shower',
  panels,
  tileConfig: { width: 24 * IN, height: 12 * IN, grout: 1.6, pattern: 'offset-1/3' },
  alignment: 'center-tile',
  weights: DEFAULT_OPTIMIZATION_CONFIG.weights,
});
const fold = (r: WallRun) => foldRun(r, runSurfaces(r));
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const rightEnd = (f: PanelFrame) => toWorld(f, f.width, f.height); // bottom-right corner
const leftEnd = (f: PanelFrame) => toWorld(f, 0, f.height); // bottom-left corner
const shower = () => run([panel('L', 36 * IN, 96 * IN, 'inside'), panel('B', 60 * IN, 96 * IN, 'inside'), panel('R', 36 * IN, 96 * IN)]);

describe('foldRun — standalone', () => {
  it('folds a 36/60/36 in shower into a U open toward +z', () => {
    const [l, b, r] = fold(shower());
    // The back wall faces the opening; the side walls face each other.
    expect(b.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(dot(l.normal, r.normal)).toBeCloseTo(-1, 9);
    expect(l.normal.x).toBeCloseTo(1, 9);
    expect(r.normal.x).toBeCloseTo(-1, 9);
    // The sides come forward from the back wall: 60 in apart, 36 in deep.
    expect(dist(leftEnd(l), rightEnd(r)) / IN).toBeCloseTo(60, 6);
    expect(Math.abs(leftEnd(l).z - leftEnd(b).z) / IN).toBeCloseTo(36, 6);
    // Centred on the origin.
    expect(leftEnd(b).x + rightEnd(b).x).toBeCloseTo(0, 6);
  });

  it('joins every wall to the next at their shared edge, bottom at y = 0', () => {
    const fs = fold(shower());
    for (let i = 0; i + 1 < fs.length; i++) {
      expect(dist(rightEnd(fs[i]), leftEnd(fs[i + 1]))).toBeLessThan(0.5);
      // Top corners meet too (equal heights).
      expect(dist(toWorld(fs[i], fs[i].width, 0), toWorld(fs[i + 1], 0, 0))).toBeLessThan(0.5);
    }
    for (const f of fs) {
      expect(f.origin.y).toBe(0);
      expect(toWorld(f, 0, 0).y).toBeCloseTo(f.height, 9);
      expect(f.along.y).toBe(0);
      expect(f.normal.y).toBe(0);
    }
  });

  it('a shorter wall stands at its own height', () => {
    const fs = fold(run([panel('A', 96 * IN, 18 * IN, 'inside'), panel('B', 24 * IN, 12 * IN)]));
    expect(toWorld(fs[1], 0, 0).y / IN).toBeCloseTo(12, 9);
    expect(dist(rightEnd(fs[0]), leftEnd(fs[1]))).toBeLessThan(0.5);
  });

  it('an outside corner turns the next wall away from the viewer', () => {
    const fs = fold(run([panel('A', 48 * IN, 96 * IN, 'outside'), panel('B', 48 * IN, 96 * IN)]));
    // Outside: the second wall's face points the way the first wall runs.
    expect(dot(fs[1].normal, fs[0].along)).toBeCloseTo(1, 9);
    // Inside would point back against it.
    const gs = fold(run([panel('A', 48 * IN, 96 * IN, 'inside'), panel('B', 48 * IN, 96 * IN)]));
    expect(dot(gs[1].normal, gs[0].along)).toBeCloseTo(-1, 9);
  });

  it('restart corners change nothing', () => {
    const a = fold(shower());
    const r = shower();
    r.panels[0].continuity = 'restart';
    r.panels[1].continuity = 'restart';
    expect(fold(r)).toEqual(a);
  });

  it('a single wall faces +z, centred', () => {
    const [f] = fold(run([panel('A', 96 * IN, 96 * IN)]));
    expect(f.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(f.along).toEqual({ x: 1, y: 0, z: 0 });
    expect(f.origin.x / IN).toBeCloseTo(-48, 9);
  });
});

describe('foldRun — linked to the plan', () => {
  it('stands on the room’s finish faces and closes round it', () => {
    const plan = rect12x10();
    const d = deriveFloors(plan);
    const walls = plan.walls.map((w) => w.id);
    let n = 0;
    const panels = panelsFromPlan(d, 'r1', walls, 96 * IN, () => `p${++n}`)!;
    const r = resolveRun(run(panels), plan, d).run;
    const fs = foldRun(r, runSurfaces(r), plan, d);
    expect(fs.every((f) => f.fromPlan)).toBe(true);
    // Each wall starts where its finish face starts, in plan space (x, 0, y).
    fs.forEach((f, i) => {
      const face = planFace(d, r.panels[i].source!.wallId, 'r1')!;
      expect(f.origin.x).toBeCloseTo(face.start.x, 6);
      expect(f.origin.z).toBeCloseTo(face.start.y, 6);
    });
    // Corners at the clear room's corners: 2¼″ in from the centreline rectangle.
    const corners = fs.map((f) => leftEnd(f));
    for (const c of corners) {
      expect([2.25, 144 - 2.25].some((x) => Math.abs(c.x / IN - x) < 1e-6)).toBe(true);
      expect([2.25, 120 - 2.25].some((z) => Math.abs(c.z / IN - z) < 1e-6)).toBe(true);
    }
    // Four walls close: the last one ends where the first begins.
    for (let i = 0; i < fs.length; i++) expect(dist(rightEnd(fs[i]), leftEnd(fs[(i + 1) % fs.length]))).toBeLessThan(0.5);
    // Every wall faces into the room (toward its centre).
    const centre = { x: 6 * FT, z: 5 * FT };
    for (const f of fs) {
      const mid = toWorld(f, f.width / 2, f.height);
      expect((centre.x - mid.x) * f.normal.x + (centre.z - mid.z) * f.normal.z).toBeGreaterThan(0);
    }
  });

  it('an unlinked wall after linked ones folds from its neighbour', () => {
    const plan = rect12x10();
    const d = deriveFloors(plan);
    const [top] = plan.walls.map((w) => w.id);
    let n = 0;
    const linked = panelsFromPlan(d, 'r1', [top], 96 * IN, () => `p${++n}`)!;
    const r = resolveRun(run([{ ...linked[0], corner: 'inside' }, panel('free', 30 * IN, 96 * IN)]), plan, d).run;
    const fs = foldRun(r, runSurfaces(r), plan, d);
    expect(fs[0].fromPlan).toBe(true);
    expect(fs[1].fromPlan).toBe(false);
    expect(dist(rightEnd(fs[0]), leftEnd(fs[1]))).toBeLessThan(0.5);
    // Inside corner: the free wall comes back toward the room.
    expect(dot(fs[1].along, fs[0].normal)).toBeCloseTo(1, 9);
  });
});
