/**
 * 024 R3 — the room round a wall run: the painted wall above the tile, and
 * what the run stands on (a tub under a tub surround, a counter under a
 * backsplash). Drawing only: no figure comes from here, and the run's own
 * frames are untouched — the client lifts the whole run by `BASE_HEIGHT`.
 */

import type { Polygon } from '../types';
import { Builder, type Solid } from './mesh';
import { toWorld, type PanelFrame, type Vec3 } from './fold';
import { extrude, insetConvex } from '../scene3d/solid';
import { signedArea } from '../utils/math';

export type RunBase = 'floor' | 'tub' | 'counter';

/** Where a run's walls start, mm: a tub's rim, a kitchen counter's top. */
export const BASE_HEIGHT: Record<RunBase, number> = { floor: 0, tub: 380, counter: 900 };
/** A room's ceiling unless a run is taller, mm (8 ft) */
export const CEILING = 2440;

const TUB_STRIP = 760;
const TUB_RIM = 70;
const TUB_DEPTH = 300;
const COUNTER_DEPTH = 610;
const COUNTER_TOP = 30;
const OVERHANG = 25;

/**
 * Painted wall from each panel's top up to `ceiling` (if it is higher), in
 * the panel's own plane, facing the room. `lift` raises it with the run.
 */
export function upperWall(frames: PanelFrame[], ceiling = CEILING, lift = 0): Solid {
  const b = new Builder();
  for (const f of frames) {
    // 043 — over a slope is the ceiling, or nothing; over a capped half wall, the room behind it.
    if (f.top || f.capped) continue;
    const top = f.height + lift;
    if (ceiling - top < 1) continue;
    const rect: Polygon = { vertices: [{ x: 0, y: 0 }, { x: f.width, y: 0 }, { x: f.width, y: ceiling - top }, { x: 0, y: ceiling - top }] };
    // Panel-local (x along, y up from the panel's top).
    b.polygon(rect, (x, y) => ({ ...toWorld(f, x, 0), y: top + y }), f.normal);
  }
  return b.solid();
}

/** The plan footprint a run's walls enclose (the U closed across its opening), or null. */
function enclosed(frames: PanelFrame[]): Polygon | null {
  if (frames.length < 2) return null;
  const ring = [toWorld(frames[0], 0, frames[0].height), ...frames.map((f) => toWorld(f, f.width, f.height))];
  const flat: Polygon = { vertices: ring.map((p) => ({ x: p.x, y: p.z })) };
  return Math.abs(signedArea(flat)) > 0.05 * Math.max(...frames.map((f) => f.width)) ** 2 ? flat : null;
}

/** A strip `depth` deep in front of a wall, on the floor (plan polygon). */
function strip(f: PanelFrame, depth: number, from = 0): Polygon {
  const a = toWorld(f, Math.min(from, f.width), f.height);
  const c = toWorld(f, f.width, f.height);
  const out = (p: Vec3): Vec3 => ({ x: p.x + f.normal.x * depth, y: 0, z: p.z + f.normal.z * depth });
  return { vertices: [a, c, out(c), out(a)].map((p) => ({ x: p.x, y: p.z })) };
}

export interface BaseFixture {
  /** The tub's shell, or the base cabinet */
  body: Solid;
  /** The tub's basin (inside), or the counter top slab */
  top: Solid;
}

/**
 * What a run stands on, in front of its walls, from the floor up to
 * `BASE_HEIGHT[base]`. A tub fills the area a U of walls encloses (or a
 * 760 mm strip in front of a single wall) with a basin 300 mm deep inside a
 * 70 mm rim; a counter is a 610 mm cabinet in front of each wall with a
 * 30 mm top overhanging 25 mm.
 */
export function baseFixture(frames: PanelFrame[], base: RunBase): BaseFixture | null {
  if (base === 'floor' || frames.length === 0) return null;
  const H = BASE_HEIGHT[base];
  const body = new Builder();
  const top = new Builder();
  if (base === 'tub') {
    const foot = enclosed(frames) ?? strip(frames[0], TUB_STRIP);
    const basin = insetConvex(foot, TUB_RIM);
    if (basin) {
      // The rim (outer top less the basin), the outer sides, the basin walls and floor.
      extrude(body, foot, 0, H, { top: false });
      const v = foot.vertices;
      const w = basin.vertices;
      for (let i = 0; i < v.length; i++) {
        const j = (i + 1) % v.length;
        const q: Polygon = { vertices: [v[i], v[j], w[j], w[i]] };
        body.polygon(q, (x, y) => ({ x, y: H, z: y }), { x: 0, y: 1, z: 0 });
      }
      extrude(top, basin, H - TUB_DEPTH, H, { top: false });
      top.polygon(basin, (x, y) => ({ x, y: H - TUB_DEPTH, z: y }), { x: 0, y: 1, z: 0 });
    } else {
      extrude(body, foot, 0, H);
    }
  } else {
    frames.forEach((f, i) => {
      // Round an inside corner the previous wall's counter already fills the
      // corner: start this one past it, so the two tops never overlap.
      const prev = frames[i - 1];
      const inside = prev && f.along.x * prev.normal.x + f.along.z * prev.normal.z > 0.5;
      extrude(body, strip(f, COUNTER_DEPTH, inside ? COUNTER_DEPTH : 0), 0, H - COUNTER_TOP);
      extrude(top, strip(f, COUNTER_DEPTH + OVERHANG, inside ? COUNTER_DEPTH + OVERHANG : 0), H - COUNTER_TOP, H, { bottom: true });
    });
  }
  return { body: body.solid(), top: top.solid() };
}
