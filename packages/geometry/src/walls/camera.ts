/**
 * Camera presets for a folded wall run (020 R6). Pure maths on the frames, so
 * where each view stands is tested without a GPU.
 *
 * A preset may stand outside the room — square on to a shower's side wall
 * needs more distance than the shower is wide. The view culls back faces, so
 * a wall seen from behind is not drawn: a cutaway, like a dollhouse, and the
 * wall being looked at is always seen from its tiled side.
 */

import { panelOutline } from './top';
import type { PanelFrame, Vec3 } from './fold';
import { toWorld } from './fold';

export type PresetId = 'front' | 'corner' | 'overhead' | 'doorway' | `wall-${number}`;

export interface CameraPreset {
  id: PresetId;
  label: string;
  position: Vec3;
  target: Vec3;
}

/** The view's vertical field of view, degrees (the renderer uses the same). */
export const CAMERA_FOV = 50;
/** Standing eye height, mm */
export const EYE_HEIGHT = 1600;
/** Head-room round a fitted view */
const MARGIN = 1.12;

const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3, s = 1): Vec3 => v3(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const unit = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return v3(a.x / l, a.y / l, a.z / l);
};

/**
 * Distance from `target` along `dir` (unit) at which every point is inside a
 * cone of half-angle fov/2 — a cone fits inside the frustum at any aspect ≥ 1.
 */
function fitDistance(points: Vec3[], target: Vec3, dir: Vec3, fovDeg = CAMERA_FOV): number {
  const t = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  let d = 0;
  for (const p of points) {
    const r = sub(p, target);
    const along = dot(r, dir); // toward the camera
    const across = len(sub(r, v3(dir.x * along, dir.y * along, dir.z * along)));
    // Need across ≤ (d − along) · t.
    d = Math.max(d, across / t + along);
  }
  return d * MARGIN;
}

const corners = (f: PanelFrame) => (f.top ? panelOutline(f).vertices.map((v) => toWorld(f, v.x, v.y)) : [toWorld(f, 0, f.height), toWorld(f, f.width, f.height), toWorld(f, 0, 0), toWorld(f, f.width, 0)]);

/** Width-weighted mean of the walls' normals: which way the run opens. */
export function openingDirection(frames: PanelFrame[]): Vec3 {
  let m = v3(0, 0, 0);
  for (const f of frames) m = add(m, f.normal, f.width);
  return len(m) > 1e-9 ? unit(m) : frames[0]?.normal ?? v3(0, 0, 1);
}

export function cameraPresets(frames: PanelFrame[]): CameraPreset[] {
  if (frames.length === 0) return [];
  const pts = frames.flatMap(corners);
  const H = Math.max(...frames.map((f) => f.height));
  const min = v3(Math.min(...pts.map((p) => p.x)), 0, Math.min(...pts.map((p) => p.z)));
  const max = v3(Math.max(...pts.map((p) => p.x)), H, Math.max(...pts.map((p) => p.z)));
  const centre = v3((min.x + max.x) / 2, H / 2, (min.z + max.z) / 2);
  const open = openingDirection(frames);
  const presets: CameraPreset[] = [];

  // Front: standing in the opening at eye height, looking at the middle.
  {
    const target = centre;
    const flat = fitDistance(pts, target, open);
    // Eye height: lift the camera and pull back so the run still fits.
    const pos0 = add(target, open, flat);
    const position = v3(pos0.x, Math.max(EYE_HEIGHT, 1), pos0.z);
    const dir = unit(sub(position, target));
    // Fit along that line; never below eye height (backing off only widens the view).
    let d = fitDistance(pts, target, dir);
    if (dir.y > 1e-9 && target.y + dir.y * d < EYE_HEIGHT) d = (EYE_HEIGHT - target.y) / dir.y;
    presets.push({ id: 'front', label: 'Front', position: add(target, dir, d), target });
  }

  // Each wall square on, at its own middle.
  frames.forEach((f, i) => {
    const target = toWorld(f, f.width / 2, f.height / 2);
    const d = fitDistance(corners(f), target, f.normal);
    presets.push({ id: `wall-${i + 1}`, label: `Wall ${i + 1}`, position: add(target, f.normal, d), target });
  });

  // Corner: 45° into the first inside corner (two walls facing each other a little).
  for (let i = 0; i + 1 < frames.length; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    // Inside: the next wall runs the way this one faces.
    if (dot(b.along, a.normal) < 0.5) continue;
    const bis = unit(add(a.normal, b.normal));
    const c = toWorld(a, a.width, a.height); // bottom of the shared edge
    const target = v3(c.x, H / 2, c.z);
    const dir = unit(v3(bis.x, (EYE_HEIGHT - H / 2) / 3000, bis.z));
    presets.push({ id: 'corner', label: 'Corner', position: add(target, dir, fitDistance([...corners(a), ...corners(b)], target, dir)), target });
    break;
  }

  // Overhead: above the middle, nudged toward the opening so "up" on screen is the back.
  {
    const target = v3(centre.x, 0, centre.z);
    const dir = unit(v3(open.x * 0.02, 1, open.z * 0.02));
    presets.push({ id: 'overhead', label: 'Overhead', position: add(target, dir, fitDistance(pts, target, dir)), target });
  }
  return presets;
}
