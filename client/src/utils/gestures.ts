/**
 * 018 R2 — two-finger pinch and pan as pure view arithmetic, so the canvas
 * hook only feeds it pointer positions.
 */
export interface Pt {
  x: number;
  y: number;
}

export interface StageView {
  x: number;
  y: number;
  scale: number;
}

export const midpoint = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const distance = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * One step of a two-finger gesture: the drawing under the fingers' previous
 * midpoint ends up under their new midpoint, scaled by how far they spread.
 * Zooming and panning at once is the same formula.
 */
export function pinchStep(
  prev: [Pt, Pt],
  next: [Pt, Pt],
  view: StageView,
  limits: { min: number; max: number }
): StageView {
  const m0 = midpoint(prev[0], prev[1]);
  const m1 = midpoint(next[0], next[1]);
  const d0 = distance(prev[0], prev[1]);
  const d1 = distance(next[0], next[1]);
  const ratio = d0 > 1 && d1 > 1 ? d1 / d0 : 1;
  const scale = Math.max(limits.min, Math.min(limits.max, view.scale * ratio));
  // The drawing point under the old midpoint…
  const wx = (m0.x - view.x) / view.scale;
  const wy = (m0.y - view.y) / view.scale;
  // …is placed under the new one.
  return { scale, x: m1.x - wx * scale, y: m1.y - wy * scale };
}
