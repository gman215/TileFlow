import type { WallCap, WallPanel, WallTop } from '@tileflow/geometry';
import { endHeights, MM_PER_INCH, topProblem } from '@tileflow/geometry';

/**
 * 043 — edits to the top of a wall, pure. `height` is always its tallest
 * point: the high end of a slope, or the peak.
 */

export type TopKind = 'level' | WallTop['kind'];
export type PanelPatch = Partial<Omit<WallPanel, 'id' | 'features'>>;

/** The lowest a wall's tallest point can be, mm (the size fields' own limit) */
const LEAST = 50;

/** The panel with a change made; nothing undefined is kept. */
export function patchPanel(p: WallPanel, patch: PanelPatch): WallPanel {
  const next = { ...p, ...patch };
  if (!next.top) delete next.top;
  return next;
}

/** Why a wall cannot be this, in plain words, or null. */
export function panelProblem(p: WallPanel): string | null {
  if (!p.top) return null;
  if (!(p.height >= LEAST)) return 'one end of it has to have some height';
  return topProblem(p);
}

/** Half the height, on a round number: where a new slope or gable starts from. */
const half = (p: WallPanel, system: 'imperial' | 'metric') => {
  const step = system === 'metric' ? 10 : MM_PER_INCH;
  return Math.max(0, Math.min(p.height, Math.round(p.height / 2 / step) * step));
};

/** Level, slopes or a peak: what is known of the wall is kept. */
export function withTopKind(p: WallPanel, kind: TopKind, system: 'imperial' | 'metric'): PanelPatch {
  if (kind === (p.top?.kind ?? 'level')) return {};
  if (kind === 'level') return { top: undefined };
  const { left, right } = p.top ? endHeights(p) : { left: half(p, system), right: half(p, system) };
  if (kind === 'peak') {
    const low = Math.min(left, right);
    // From a slope, the high end is the peak's height: both sides start at the low one.
    return { top: { kind: 'peak', left: low, right: low } };
  }
  return { top: { kind: 'slope', low: left < right ? 'left' : 'right', to: Math.min(left, right) } };
}

/** A slope with one end measured again: the higher end is the wall's height, whichever it is. */
export function withEnd(p: WallPanel, side: 'left' | 'right', mm: number): PanelPatch {
  const t = p.top;
  if (t?.kind === 'peak') return { top: { ...t, [side]: mm } };
  if (t?.kind !== 'slope') return { height: mm };
  const ends = { left: t.low === 'left' ? t.to : p.height, right: t.low === 'right' ? t.to : p.height, [side]: mm };
  const low = ends.left === ends.right ? t.low : ends.left < ends.right ? 'left' : 'right';
  return { height: Math.max(ends.left, ends.right), top: { ...t, low, to: Math.min(ends.left, ends.right) } };
}

/** A wall's cap with a change made to it; the first change makes one. A size that is not one is left as it was. */
export function withCap(p: Pick<WallPanel, 'cap'>, patch: Partial<WallCap>, system: 'imperial' | 'metric'): PanelPatch {
  const now: WallCap = p.cap ?? { on: false, depth: system === 'metric' ? 125 : 5 * MM_PER_INCH };
  const next = { ...now, ...patch };
  if (!(next.depth > 0)) next.depth = now.depth;
  if (!next.tile) delete next.tile;
  if (!next.plainBack) delete next.plainBack;
  return { cap: next };
}

/** How far a slope is level from its high end; none is no field at all. */
export function withFlat(top: Extract<WallTop, { kind: 'slope' }>, mm: number): PanelPatch {
  const { flat: _f, ...rest } = top;
  return { top: mm > 0 ? { ...rest, flat: mm } : rest };
}
