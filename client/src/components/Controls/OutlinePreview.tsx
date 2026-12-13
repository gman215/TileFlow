import React from 'react';

/**
 * 026 — a small drawing of an outline or a walk in progress: what the sizes
 * entered so far make, before anything is applied. Pure display — the points
 * come from the engine (`outlineFromRuns`) or the walk the user typed.
 */
export default function OutlinePreview({
  points,
  closed,
  highlight,
  className = '',
  label,
}: {
  points: { x: number; y: number }[];
  /** Draw the closing side and fill. */
  closed: boolean;
  /** Index of a side to draw thicker (the one being typed). */
  highlight?: number;
  className?: string;
  label: string;
}) {
  if (points.length < 2) {
    return (
      <div className={`flex items-center justify-center rounded-lg bg-[#F0EFEB] text-[11px] text-ink-muted ${className}`}>
        {label}
      </div>
    );
  }
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(Math.max(...xs) - minX, 1);
  const h = Math.max(Math.max(...ys) - minY, 1);
  const pad = Math.max(w, h) * 0.08;
  const sw = Math.max(w, h) / 60;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') + (closed ? ' Z' : '');
  const seg = highlight !== undefined && points[highlight] && points[highlight + 1]
    ? [points[highlight], points[highlight + 1]]
    : null;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${minX - pad} ${minY - pad} ${w + 2 * pad} ${h + 2 * pad}`}
      preserveAspectRatio="xMidYMid meet"
      className={`rounded-lg bg-[#F0EFEB] ${className}`}
    >
      <path d={d} fill={closed ? '#8FB3DA55' : 'none'} stroke="#2B2A28" strokeWidth={sw} strokeLinejoin="round" />
      {seg && (
        <line x1={seg[0].x} y1={seg[0].y} x2={seg[1].x} y2={seg[1].y} stroke="#D97706" strokeWidth={sw * 2.2} strokeLinecap="round" />
      )}
      <circle cx={points[0].x} cy={points[0].y} r={sw * 1.8} fill="#2B2A28" />
    </svg>
  );
}
