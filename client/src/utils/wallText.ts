import type { WallPanel } from '@tileflow/geometry';
import { endHeights, isSloped } from '@tileflow/geometry';

/** 043 — a wall's size in words; one with a level top as it always was: "60 in × 96 in". */
export function wallSizeText(p: Pick<WallPanel, 'width' | 'height' | 'top'>, f: (mm: number) => string): string {
  if (!isSloped(p)) return `${f(p.width)} × ${f(p.height)}`;
  const { left, right } = endHeights(p);
  return `${f(p.width)} wide, ${f(left)} high at the left end and ${f(right)} at the right${topNote(p, f)}`;
}

/** What its two end heights do not say: the peak, or how far the top is level. */
export function topNote(p: Pick<WallPanel, 'width' | 'height' | 'top'>, f: (mm: number) => string): string {
  if (!isSloped(p) || !p.top) return '';
  if (p.top.kind === 'peak') return `, peak ${f(p.height)} at ${f(p.top.at ?? p.width / 2)} from the left`;
  return p.top.flat ? `, level for ${f(p.top.flat)} from the high end` : '';
}
