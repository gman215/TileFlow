import { describe, it, expect } from 'vitest';
import { cameraPresets, openingDirection, CAMERA_FOV, EYE_HEIGHT } from '../walls/camera';
import { foldRun, toWorld, type PanelFrame, type Vec3 } from '../walls/fold';
import { runSurfaces } from '../walls/surface';
import { DEFAULT_OPTIMIZATION_CONFIG, MM_PER_INCH } from '../types';
import type { WallPanel, WallRun } from '../types';

// 020 T3 — camera presets.

const IN = MM_PER_INCH;
const panel = (id: string, width: number, height: number, corner?: WallPanel['corner']): WallPanel => ({ id, width, height, features: [], ...(corner ? { corner } : {}) });
const fold = (panels: WallPanel[]) => {
  const r: WallRun = { id: 'r', name: 'x', panels, tileConfig: { width: 300, height: 300, grout: 2, pattern: 'grid' }, alignment: 'center-tile', weights: DEFAULT_OPTIMIZATION_CONFIG.weights };
  return foldRun(r, runSurfaces(r));
};
const shower = () => fold([panel('L', 36 * IN, 96 * IN, 'inside'), panel('B', 60 * IN, 96 * IN, 'inside'), panel('R', 36 * IN, 96 * IN)]);
const sub = (a: Vec3, b: Vec3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const corners = (f: PanelFrame) => [toWorld(f, 0, f.height), toWorld(f, f.width, f.height), toWorld(f, 0, 0), toWorld(f, f.width, 0)];
/** Angle between the view direction and the direction to `p`, degrees. */
const offAxis = (pos: Vec3, target: Vec3, p: Vec3) => {
  const v = sub(target, pos);
  const w = sub(p, pos);
  return (Math.acos(Math.min(1, dot(v, w) / (len(v) * len(w)))) * 180) / Math.PI;
};
const inView = (pos: Vec3, target: Vec3, pts: Vec3[]) => pts.every((p) => offAxis(pos, target, p) <= CAMERA_FOV / 2 + 1e-6);

describe('cameraPresets', () => {
  const fs = shower();
  const ps = cameraPresets(fs);
  const get = (id: string) => ps.find((p) => p.id === id)!;

  it('offers Front, a view per wall, Corner and Overhead', () => {
    expect(ps.map((p) => p.id)).toEqual(['front', 'wall-1', 'wall-2', 'wall-3', 'corner', 'overhead']);
  });

  it('Front stands in the opening, looking at the middle of the run, the whole run in view', () => {
    const f = get('front');
    const open = openingDirection(fs);
    expect(open.z).toBeCloseTo(1, 9);
    // On the open side, beyond the side walls' front edges.
    const frontEdge = Math.max(...fs.flatMap(corners).map((p) => p.z));
    expect(f.position.z).toBeGreaterThan(frontEdge);
    // Looking straight back along the opening (no sideways component).
    expect(f.position.x).toBeCloseTo(f.target.x, 6);
    expect(f.target.y).toBeCloseTo((96 * IN) / 2, 6);
    // At or above standing eye height.
    expect(f.position.y).toBeGreaterThanOrEqual(EYE_HEIGHT - 1e-6);
    expect(inView(f.position, f.target, fs.flatMap(corners))).toBe(true);
  });

  it('Wall k is square on to that wall and sees all of it', () => {
    fs.forEach((fr, i) => {
      const p = get(`wall-${i + 1}`);
      const d = sub(p.position, p.target);
      // Straight out along the wall's normal.
      expect(dot(d, fr.normal) / len(d)).toBeCloseTo(1, 9);
      expect(inView(p.position, p.target, corners(fr))).toBe(true);
      // The target is the wall's middle.
      expect(len(sub(p.target, toWorld(fr, fr.width / 2, fr.height / 2)))).toBeLessThan(1e-6);
    });
  });

  it('Corner looks into the first inside corner along its bisector', () => {
    const c = get('corner');
    const [a, b] = fs;
    const bis = { x: a.normal.x + b.normal.x, z: a.normal.z + b.normal.z };
    const d = sub(c.position, c.target);
    // Horizontal direction parallel to the bisector.
    expect((d.x * bis.z - d.z * bis.x) / Math.hypot(d.x, d.z)).toBeCloseTo(0, 6);
    expect(d.x * bis.x + d.z * bis.z).toBeGreaterThan(0);
    const shared = toWorld(a, a.width, a.height);
    expect(c.target.x).toBeCloseTo(shared.x, 6);
    expect(c.target.z).toBeCloseTo(shared.z, 6);
    expect(inView(c.position, c.target, [...corners(a), ...corners(b)])).toBe(true);
  });

  it('Overhead is above the middle, the whole run in view', () => {
    const o = get('overhead');
    expect(o.position.y).toBeGreaterThan(96 * IN);
    expect(Math.hypot(o.position.x - o.target.x, o.position.z - o.target.z) / o.position.y).toBeLessThan(0.05);
    expect(inView(o.position, o.target, fs.flatMap(corners))).toBe(true);
  });

  it('no preset is below the floor', () => {
    for (const p of ps) expect(p.position.y).toBeGreaterThan(0);
  });

  it('a single wall has no Corner; an outside corner is not one either', () => {
    expect(cameraPresets(fold([panel('A', 96 * IN, 96 * IN)])).map((p) => p.id)).toEqual(['front', 'wall-1', 'overhead']);
    expect(cameraPresets(fold([panel('A', 48 * IN, 96 * IN, 'outside'), panel('B', 48 * IN, 96 * IN)])).some((p) => p.id === 'corner')).toBe(false);
  });

  it('a backsplash: Front sees the whole 8 ft × 18 in strip', () => {
    const b = fold([panel('A', 96 * IN, 18 * IN)]);
    const f = cameraPresets(b)[0];
    expect(inView(f.position, f.target, b.flatMap(corners))).toBe(true);
    expect(f.position.y).toBeGreaterThanOrEqual(EYE_HEIGHT - 1e-6);
  });
});
