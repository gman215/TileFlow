import React, { useMemo } from 'react';
import type { Polygon } from '@tileflow/geometry';
import type { JobData, JobRow } from './useJobData';

const pts = (p: Polygon) => p.vertices.map((v) => `${v.x},${v.y}`).join(' ');

/**
 * 021 R2 — where a letter's pieces go: the plan (or the unfolded wall run)
 * with every tile pale and that group's pieces filled and lettered at the cut
 * list's own label point. Drawn from the row's own pieces, so what is lit is
 * exactly what the row counts.
 */
export default function LocateThumb({ job, row }: { job: JobData; row: JobRow }) {
  const box = useMemo(() => {
    const xs = job.drawing.outlines.flatMap((o) => o.vertices.map((v) => v.x));
    const ys = job.drawing.outlines.flatMap((o) => o.vertices.map((v) => v.y));
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const w = Math.max(...xs) - minX;
    const h = Math.max(...ys) - minY;
    const pad = Math.max(w, h) * 0.03;
    return { x: minX - pad, y: minY - pad, w: w + 2 * pad, h: h + 2 * pad, size: Math.max(w, h) };
  }, [job.drawing.outlines]);
  const font = box.size * 0.045;
  const label = row.kind === 'hole' ? row.id.replace('Hole ', 'H') : row.id;

  return (
    <figure className="rounded-lg border-2 border-black bg-white p-2" data-testid="locate">
      <svg
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        role="img"
        aria-label={`Where the ${row.count} ${row.id} ${row.count === 1 ? 'piece goes' : 'pieces go'}`}
        className="block max-h-[55vh] w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        {job.drawing.outlines.map((o, i) => (
          <polygon key={`o${i}`} points={pts(o)} fill="#f5f5f4" />
        ))}
        {job.drawing.tiles.map((t, i) => (
          <polygon key={`t${i}`} points={pts(t)} fill="#ffffff" stroke="#a3a3a3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {job.drawing.holes.map((h, i) => (
          <polygon key={`h${i}`} points={pts(h)} fill="#d4d4d4" stroke="#525252" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {row.pieces.map((p, i) => (
          <polygon key={`p${i}`} data-testid="locate-piece" points={pts(p.poly)} fill="#f59e0b" stroke="#000" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        ))}
        {job.drawing.outlines.map((o, i) => (
          <polygon key={`w${i}`} points={pts(o)} fill="none" stroke="#000" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        ))}
        {row.pieces.map((p, i) => (
          <text
            key={`l${i}`}
            x={p.labelAt.x}
            y={p.labelAt.y}
            fontSize={font}
            fontWeight={800}
            fontFamily="ui-monospace, monospace"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#000"
            stroke="#fff"
            strokeWidth={font * 0.18}
            paintOrder="stroke"
          >
            {label}
          </text>
        ))}
      </svg>
      <figcaption className="mt-1 text-[15px]">
        <b>{row.id}</b> — {row.count} {row.count === 1 ? 'piece' : 'pieces'}
        {/* 032 — a niche's sides, sill and shelves have no place on the unfolded walls */}
        {row.pieces.length === 0 ? `: ${row.walls ?? 'not on this drawing'}. The set-out sheet draws the inside unfolded.` : `, in orange${job.scope === 'run' ? ' (walls unfolded, left to right)' : ''}${row.pieces.length < row.count ? '; the rest are not face on' : ''}.`}
      </figcaption>
    </figure>
  );
}
