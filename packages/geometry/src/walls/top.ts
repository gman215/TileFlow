/**
 * 043 — the top edge of a wall: level, sloping to one end, or a peak. Every
 * question about how high a wall is somewhere is answered here. Panel
 * elevation coordinates (y up) unless it says otherwise; `height` is always
 * the tallest point. Which use needs which: the spec's design.md.
 */
import type { Polygon, Slope, Vec2, WallTop } from '../types';

/** A wall, or anything that has its size and top. */
export interface Topped {
  width: number;
  height: number;
  top?: WallTop;
}

/** Two lengths this close are the same, mm */
const SAME = 0.5;
/** The least stretch a top can slope over, mm */
const LEAST = 1;

/** Why the top cannot be laid on a wall this size, or null. */
export function topProblem(p: Topped): string | null {
  const t = p.top;
  if (!t) return null;
  if (t.kind === 'slope') {
    if (!(t.to >= 0) || t.to > p.height + SAME) return 'its low end is higher than its high end';
    if (t.flat !== undefined && !(t.flat >= 0 && t.flat <= p.width - LEAST)) return 'the level part of its top is as long as the wall';
    return null;
  }
  if (!(t.left >= 0) || !(t.right >= 0) || Math.max(t.left, t.right) > p.height + SAME) return 'a side is higher than its peak';
  if (t.at !== undefined && !(t.at >= LEAST && t.at <= p.width - LEAST)) return 'its peak is past the end of the wall';
  return null;
}

/** The top edge from left to right. A top that cannot be is level at the tallest: high, never short. */
export function topLine(p: Topped): Vec2[] {
  const { width: w, height: h, top: t } = p;
  const level = [{ x: 0, y: h }, { x: w, y: h }];
  if (!t || topProblem(p)) return level;
  let line: Vec2[];
  if (t.kind === 'slope') {
    const flat = t.flat ?? 0;
    const to = Math.min(t.to, h);
    line = t.low === 'right' ? [{ x: 0, y: h }, { x: flat, y: h }, { x: w, y: to }] : [{ x: 0, y: to }, { x: w - flat, y: h }, { x: w, y: h }];
  } else line = [{ x: 0, y: Math.min(t.left, h) }, { x: t.at ?? w / 2, y: h }, { x: w, y: Math.min(t.right, h) }];
  line = line.filter((q, i) => i === 0 || q.x - line[i - 1].x > 1e-6);
  return line.every((q) => h - q.y < 1e-6) ? level : line;
}

/** Whether any of the top is not level. */
export const isSloped = (p: Topped): boolean => p.top !== undefined && topLine(p).some((q) => p.height - q.y > 1e-6);

export function heightAt(p: Topped, x: number): number {
  if (!p.top) return p.height;
  const line = topLine(p);
  if (x <= line[0].x) return line[0].y;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if (x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  }
  return line[line.length - 1].y;
}

const over = (p: Topped, x0: number, x1: number): number[] => [heightAt(p, x0), heightAt(p, x1), ...topLine(p).filter((q) => q.x > x0 && q.x < x1).map((q) => q.y)];
/** The wall's lowest and highest point between two places along it. */
export const lowestOver = (p: Topped, x0 = 0, x1 = p.width): number => (p.top ? Math.min(...over(p, x0, x1)) : p.height);
export const highestOver = (p: Topped, x0 = 0, x1 = p.width): number => (p.top ? Math.max(...over(p, x0, x1)) : p.height);

export const endHeights = (p: Topped): { left: number; right: number } => ({ left: heightAt(p, 0), right: heightAt(p, p.width) });

/** Two neighbours at the edge they share: how much of it they both have, and the step between them. */
export function sharedEdge(p: Topped, next: Topped): { both: number; step: number } {
  const a = heightAt(p, p.width);
  const b = heightAt(next, 0);
  return { both: Math.min(a, b), step: Math.abs(a - b) };
}

/** Along the top edge, slopes by their slant, mm. */
export function topLength(p: Topped): number {
  if (!p.top) return p.width;
  return topLine(p).reduce((sum, q, i, line) => (i === 0 ? 0 : sum + Math.hypot(q.x - line[i - 1].x, q.y - line[i - 1].y)), 0);
}

/** The wall as its layout has it: panel coordinates, y DOWN from the tallest point. */
export function panelOutline(p: Topped): Polygon {
  const { width: w, height: h } = p;
  const vertices = [...topLine(p).map((q) => ({ x: q.x, y: h - q.y })), { x: w, y: h }, { x: 0, y: h }];
  // A side of no height ends in one corner, not two.
  return { vertices: vertices.filter((v, i) => vertices.findIndex((q) => Math.hypot(q.x - v.x, q.y - v.y) < 1e-6) === i) };
}

/** Where the top is level at the tallest, or null when it only touches that at a point. */
export function levelSpan(p: Topped): { x0: number; x1: number } | null {
  const line = topLine(p);
  for (let i = 1; i < line.length; i++) if (p.height - line[i - 1].y < 1e-6 && p.height - line[i].y < 1e-6 && line[i].x - line[i - 1].x > LEAST) return { x0: line[i - 1].x, x1: line[i].x };
  return null;
}

/** The highest level stretch of top on any of these walls, or null: what "a full row at the top" can mean. */
export const levelHeight = (panels: Topped[]): number | null => {
  const flat = panels.filter((p) => !p.top || levelSpan(p)).map((p) => p.height);
  return flat.length ? Math.max(...flat) : null;
};

/** The stretch of wall that is higher than `h`, or null: where a line at that height is on it. */
export function spanAbove(p: Topped, h: number): { x0: number; x1: number } | null {
  if (p.height <= h) return null;
  const line = topLine(p);
  let x0 = 0;
  let x1 = p.width;
  // The line rises to its tallest and then falls: one stretch.
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const cross = () => a.x + ((h - a.y) * (b.x - a.x)) / (b.y - a.y);
    if (a.y <= h && b.y > h) x0 = cross();
    if (a.y > h && b.y <= h) x1 = cross();
  }
  return { x0, x1 };
}

/** Where a level line at `h` runs on the wall: as `spanAbove`, but a level wall has one at its very top too. */
export const lineAt = (p: Topped, h: number): { x0: number; x1: number } | null => (p.top ? spanAbove(p, h) : { x0: 0, x1: p.width });

/** Whether a feature's outline (y up) is all under the top. A top bulges, so its corners settle it. */
export const underTop = (p: Topped, outline: Polygon, tol = SAME): boolean => !p.top || outline.vertices.every((v) => v.y <= heightAt(p, v.x) + tol);

/** Its slopes as edges of the outline, y down: what an angled cut lies along. */
export function slopes(p: Topped): Slope[] {
  if (!p.top) return [];
  const line = topLine(p).map((q) => ({ x: q.x, y: p.height - q.y }));
  return line.slice(1).flatMap((b, i): Slope[] => (Math.abs(b.y - line[i].y) > 1e-6 ? [[line[i], b]] : []));
}

/** The top seen from the other side: left is right. */
export function mirrorTop(top: WallTop, width: number): WallTop {
  if (top.kind === 'slope') return { ...top, low: top.low === 'left' ? 'right' : 'left' };
  return { ...top, left: top.right, right: top.left, ...(top.at !== undefined ? { at: width - top.at } : {}) };
}
