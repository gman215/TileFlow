/**
 * 015 R4 — the engine's offcut-reuse count for a layout, read where the cut
 * list is read. Cached by layout object: the worker hands out a new one on
 * every recompute, so a stale count cannot outlive its layout.
 */
import { layoutOffcutReuse, runOffcutReuse, type LayoutResult, type OffcutReuse, type RunLayout, type TileConfig } from '@tileflow/geometry';

const rooms = new WeakMap<LayoutResult, OffcutReuse>();
const runs = new WeakMap<RunLayout, OffcutReuse>();

export function roomReuse(layout: LayoutResult, tile: TileConfig): OffcutReuse {
  let r = rooms.get(layout);
  if (!r) rooms.set(layout, (r = layoutOffcutReuse(layout, tile)));
  return r;
}

export function runReuse(layout: RunLayout, tile: TileConfig): OffcutReuse {
  let r = runs.get(layout);
  if (!r) runs.set(layout, (r = runOffcutReuse(layout, tile)));
  return r;
}

/** "With offcut reuse: 22 tiles (4 fewer)" — tiles laid less the pieces cut from strips (AC-4.5). */
export function reuseHeadline(r: OffcutReuse, tilesPlaced: number): string {
  return r.saved > 0
    ? `With offcut reuse: ${tilesPlaced - r.saved} tiles (${r.saved} fewer)`
    : 'With offcut reuse: no saving';
}

/** The rule in words, so the figure is never mistaken for the order. */
export function reuseRule(r: OffcutReuse): string {
  return `Counts only straight cuts whose strip (after a ${r.kerf} mm saw kerf) makes another straight or two-cut piece of the same tile${
    r.savedByVariant ? ' and colour' : ''
  }, one piece per strip. The order is not reduced — the overage already covers offcuts.`;
}
