/**
 * 039 — where the benches of a run stand and what of its walls they hide.
 * Apart from `bench.ts`, which lays them, so `surface.ts` can read it.
 */
import type { Rect, RunIssue, WallBench, WallRun } from '../types';
import { highestOver, isSloped, lowestOver } from './top';

/** Two lengths this close are the same, mm */
const TOL = 0.5;

export interface PlannedBench {
  panelId: string;
  /** Panel coordinates (y down) */
  box: Rect;
  depth: number;
  slab?: number;
  /** The ends that are tiled */
  left: boolean;
  right: boolean;
}

/** Where a bench stands along a wall `length` long: the whole of it without a width. */
export function benchSpan(b: Pick<WallBench, 'side' | 'offset' | 'width'>, length: number): { x: number; width: number } {
  if (b.width === undefined || b.width >= length - TOL) return { x: 0, width: length };
  return { x: b.side === 'right' ? length - b.offset - b.width : b.offset, width: b.width };
}

/**
 * The benches that fit, and the parts of each wall they hide: their own
 * rectangle, and at an inside corner depth × height of the next wall. One that
 * does not fit is left out whole, with the reason.
 */
export function planBenches(run: Pick<WallRun, 'panels'>): { benches: PlannedBench[]; covered: Map<string, (Rect & { bench: string })[]>; issues: RunIssue[] } {
  const benches: PlannedBench[] = [];
  const covered = new Map<string, (Rect & { bench: string })[]>();
  const issues: RunIssue[] = [];
  run.panels.forEach((p, i) => {
    const b = p.bench;
    if (!b?.on) return;
    const out = (why: string) => void issues.push({ panelId: p.id, message: `Bench on wall ${i + 1} left out: ${why}.` });
    const { x, width } = benchSpan(b, p.width);
    if (!(width > 0) || !(b.height > 0) || !(b.depth > 0) || (b.slab !== undefined && !(b.slab >= 0))) return out('it has no size');
    if (x < -TOL || x + width > p.width + TOL) return out('it runs past the end of the wall');
    if (b.height >= lowestOver(p, x, x + width) - TOL) return out(isSloped(p) && b.height < p.height - TOL ? 'it pokes through the sloped top of the wall' : 'it is as high as the wall');
    if (b.slab !== undefined && b.slab >= b.height) return out('the slab is thicker than the bench is high');
    const parts: { panel: number; rect: Rect }[] = [{ panel: i, rect: { x, y: p.height - b.height, width, height: b.height } }];
    const end = (side: 'left' | 'right'): boolean | null => {
      if (side === 'left' ? x > TOL : x + width < p.width - TOL) return true;
      const j = side === 'left' ? i - 1 : i + 1;
      const q = run.panels[j];
      if (!q) return !b.against?.[side];
      if ((side === 'left' ? q : p).corner === 'outside') return true;
      if (b.depth > q.width + TOL) return null;
      const from = side === 'left' ? q.width - b.depth : 0;
      const high = Math.min(b.height, highestOver(q, from, from + b.depth));
      parts.push({ panel: j, rect: { x: from, y: q.height - high, width: b.depth, height: high } });
      return false;
    };
    const left = end('left');
    const right = end('right');
    if (left === null || right === null) return out(`it is deeper than wall ${left === null ? i : i + 2} is wide`);
    // Rectangles standing on the panel bottoms: they overlap when they do along the wall.
    const over = (a: Rect, c: Rect) => Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x) > TOL;
    if (parts.some(({ panel, rect }) => (covered.get(run.panels[panel].id) ?? []).some((r) => over(r, rect)))) return out('another bench stands there');
    const whole = parts.find(({ panel, rect }) => {
      const q = run.panels[panel];
      const full = [...(covered.get(q.id) ?? []), rect].filter((r) => r.height >= highestOver(q, r.x, r.x + r.width) - TOL);
      return full.reduce((a, r) => a + r.width, 0) >= q.width - TOL;
    });
    if (whole) return out(`it would hide all of wall ${whole.panel + 1}`);
    for (const { panel, rect } of parts) {
      const id = run.panels[panel].id;
      covered.set(id, [...(covered.get(id) ?? []), { ...rect, bench: p.id }]);
    }
    benches.push({ panelId: p.id, box: parts[0].rect, depth: b.depth, ...(b.slab ? { slab: b.slab } : {}), left, right });
  });
  return { benches, covered, issues };
}
