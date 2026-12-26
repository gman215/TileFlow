/**
 * Wall runs folded into 3D (020 R2).
 *
 * The run's layout is per panel, in each panel's own 2D coordinates (014).
 * A frame per panel — where its bottom-left corner stands and which way its
 * axes point — is all a 3D view needs: every tile vertex then maps with one
 * affine step, and nothing is laid again.
 *
 * World space: right-handed, y up, mm. Plan space (x right, y down on screen)
 * maps to world as (x, 0, y).
 */

import type { Plan, Vec2, WallPanel, WallTop, WallRun } from '../types';
import type { DerivedFloors } from '../plan/derive';
import type { RunSurfaces } from './surface';
import { planFace } from './plan';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PanelFrame {
  panelId: string;
  /** World position of the panel's bottom-left corner, as you face it */
  origin: Vec3;
  /** Unit vector along the panel, left → right as you face it (horizontal) */
  along: Vec3;
  /** Unit vector out of the tiled face, toward the viewer (horizontal) */
  normal: Vec3;
  width: number;
  height: number;
  /** Stands on its plan wall (true) or was folded from its neighbours */
  fromPlan: boolean;
  /** 043 — a sloped top; absent when level */
  top?: WallTop;
  /** 043 — a half wall with a tiled cap: nothing stands on it */
  capped?: true;
}

type Dims = { id: string; width: number; height: number; top?: WallTop; capped?: true };
const topOf = (d: { top?: WallTop; capped?: true }) => (d.top ? { top: d.top } : d.capped ? { capped: d.capped } : {});

const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3, s = 1): Vec3 => v3(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
const neg = (a: Vec3): Vec3 => v3(-a.x, -a.y, -a.z);
const UP = v3(0, 1, 0);

/**
 * A panel-local engine point (x along, y DOWN from the panel's top, as the
 * layout gives it) in world space; `out` lifts it off the wall along the
 * normal (tile thickness, a plate standing proud).
 */
export function toWorld(f: PanelFrame, x: number, yDown: number, out = 0): Vec3 {
  return add(add(add(f.origin, f.along, x), UP, f.height - yDown), f.normal, out);
}

/** The frame after `f` across its corner (014: inside turns toward the viewer). */
function nextFrame(f: PanelFrame, corner: WallPanel['corner'], next: Dims): PanelFrame {
  const inside = corner !== 'outside';
  // Inside: the next wall runs the way this one faces, and faces back along it.
  const along = inside ? f.normal : neg(f.normal);
  const normal = inside ? neg(f.along) : f.along;
  return { panelId: next.id, origin: add(f.origin, f.along, f.width), along, normal, width: next.width, height: next.height, ...topOf(next), fromPlan: false };
}

/** The frame before `f` — the same rule run backwards. */
function prevFrame(f: PanelFrame, corner: WallPanel['corner'], prev: Dims): PanelFrame {
  const inside = corner !== 'outside';
  const along = inside ? neg(f.normal) : f.normal;
  const normal = inside ? f.along : neg(f.along);
  return { panelId: prev.id, origin: add(f.origin, along, -prev.width), along, normal, width: prev.width, height: prev.height, ...topOf(prev), fromPlan: false };
}

function rotateY(p: Vec3, c: number, s: number): Vec3 {
  return v3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}

/**
 * Every panel's frame. Panels linked to a plan wall stand on that wall's
 * finish face (014's `planFace`, facing into the room); the rest fold from
 * their neighbours at right angles. A run with no linked panel is turned so
 * its opening faces +z and centred on the origin, so a camera can find it.
 * Restart corners change where the pattern starts, never the geometry.
 *
 * `run` is the resolved run (014 `resolveRun`), whose widths are the laid ones.
 */
export function foldRun(run: WallRun, surfaces: RunSurfaces, plan?: Plan | null, derived?: DerivedFloors | null): PanelFrame[] {
  const dims = run.panels.map((p, i) => ({ id: p.id, width: surfaces.panels[i]?.width ?? p.width, height: p.height, ...topOf({ ...surfaces.panels[i], ...(p.cap?.on ? { capped: true } : {}) }) }));
  if (dims.length === 0) return [];

  const placed: (PanelFrame | null)[] = run.panels.map((p, i) => {
    if (!p.source || !plan || !derived) return null;
    const face = planFace(derived, p.source.wallId, p.source.roomId);
    if (!face) return null;
    const along = v3(face.along.x, 0, face.along.y);
    // Facing the wall from inside the room: the normal points back into it.
    let normal = v3(-face.along.y, 0, face.along.x);
    const inside: Vec2 | undefined = derived.rooms.get(p.source.roomId)?.labelPoint;
    if (inside) {
      const mid = { x: (face.start.x + face.end.x) / 2, y: (face.start.y + face.end.y) / 2 };
      if ((inside.x - mid.x) * normal.x + (inside.y - mid.y) * normal.z < 0) normal = neg(normal);
    }
    return { panelId: p.id, origin: v3(face.start.x, 0, face.start.y), along, normal, width: dims[i].width, height: dims[i].height, ...topOf(dims[i]), fromPlan: true };
  });

  const anchor = placed.findIndex((f) => f !== null);
  const frames: PanelFrame[] = new Array(dims.length);
  if (anchor < 0) {
    frames[0] = { panelId: dims[0].id, origin: v3(0, 0, 0), along: v3(1, 0, 0), normal: v3(0, 0, 1), width: dims[0].width, height: dims[0].height, ...topOf(dims[0]), fromPlan: false };
  } else {
    frames[anchor] = placed[anchor]!;
    for (let i = anchor - 1; i >= 0; i--) frames[i] = prevFrame(frames[i + 1], run.panels[i].corner, dims[i]);
  }
  for (let i = (anchor < 0 ? 0 : anchor) + 1; i < dims.length; i++) {
    frames[i] = placed[i] ?? nextFrame(frames[i - 1], run.panels[i - 1].corner, dims[i]);
  }
  if (anchor >= 0) return frames;

  // A free-standing run: the opening (the width-weighted mean of the walls'
  // normals) toward +z, and the footprint centred on the origin.
  let mx = 0;
  let mz = 0;
  for (const f of frames) {
    mx += f.normal.x * f.width;
    mz += f.normal.z * f.width;
  }
  const len = Math.hypot(mx, mz);
  // rotateY(p, c, s) maps (x, z) → (xc + zs, −xs + zc); with c = mz/len and
  // s = −mx/len that sends (mx, mz) to (0, len): the opening faces +z.
  const c = len > 1e-9 ? mz / len : 1;
  const s = len > 1e-9 ? -mx / len : 0;
  const turned = frames.map((f) => ({ ...f, origin: rotateY(f.origin, c, s), along: rotateY(f.along, c, s), normal: rotateY(f.normal, c, s) }));
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const f of turned) {
    for (const p of [f.origin, add(f.origin, f.along, f.width)]) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
  }
  const shift = v3(-(minX + maxX) / 2, 0, -(minZ + maxZ) / 2);
  // Clean −0 and 1e-17 noise from the turn so a square run reads as square.
  const tidy = (p: Vec3): Vec3 => v3(clean(p.x), clean(p.y), clean(p.z));
  // Directions are cleaned too, then made unit again so the rounding never shortens them.
  const unit = (p: Vec3): Vec3 => {
    const t = tidy(p);
    const l = Math.hypot(t.x, t.y, t.z) || 1;
    return v3(t.x / l, t.y / l, t.z / l);
  };
  return turned.map((f) => ({ ...f, origin: tidy(add(f.origin, shift)), along: unit(f.along), normal: unit(f.normal) }));
}

function clean(n: number): number {
  const r = Math.round(n * 1e9) / 1e9;
  return r === 0 ? 0 : r;
}
