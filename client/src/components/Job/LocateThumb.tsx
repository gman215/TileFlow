import { useMemo } from 'react';
import type { Vec2 } from '@tileflow/geometry';
import type { JobData, JobRow } from './useJobData';
import { polygonPoints } from '../../utils/svg';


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
  // 034 — a border's, frame's or band's piece is thinner than a readable letter. It then stands beside the
  // piece, on the region's inner side, and once where several would cover each other: they share it.
  const region = job.regions.find((g) => g.rows.includes(row));
  const wide = font * 0.6 * row.id.length;
  const letters = region
    ? row.pieces.reduce<Vec2[]>((kept, { labelAt: p, labelSize = 0, poly }) => {
        let at = p;
        if (region.id === 'base') {
          // 041 — a baseboard piece lies in from its wall, its fourth corner over its first: the letter goes on in.
          const [a, , , d] = poly.vertices;
          const deep = Math.hypot(d.x - a.x, d.y - a.y) || 1;
          const n = { x: (d.x - a.x) / deep, y: (d.y - a.y) / deep };
          const out = deep / 2 + font * 0.35 + (Math.abs(n.x) * wide + Math.abs(n.y) * font) / 2;
          at = { x: p.x + n.x * out, y: p.y + n.y * out };
        } else if (labelSize < wide) {
          // Square to the side it is nearest.
          const { minX, minY, maxX, maxY } = region.box;
          const dx = (minX + maxX) / 2 - p.x;
          const dy = (minY + maxY) / 2 - p.y;
          const out = (font + labelSize) / 2 + font * 0.4;
          at = Math.min(p.x - minX, maxX - p.x) < Math.min(p.y - minY, maxY - p.y) ? { x: p.x + Math.sign(dx) * (out + (wide - font) / 2), y: p.y } : { x: p.x, y: p.y + (Math.sign(dy) || -1) * out };
        }
        return kept.some((k) => Math.abs(k.x - at.x) < wide * 1.3 && Math.abs(k.y - at.y) < font * 1.2) ? kept : [...kept, at];
      }, [])
    : row.pieces.map((p) => p.labelAt);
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
          <polygon key={`o${i}`} points={polygonPoints(o)} fill="#f5f5f4" />
        ))}
        {job.drawing.tiles.map((t, i) => (
          <polygon key={`t${i}`} points={polygonPoints(t)} fill="#ffffff" stroke="#a3a3a3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {job.drawing.holes.map((h, i) => (
          <polygon key={`h${i}`} points={polygonPoints(h)} fill="#d4d4d4" stroke="#525252" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {row.pieces.map((p, i) => (
          <polygon key={`p${i}`} data-testid="locate-piece" points={polygonPoints(p.poly)} fill="#f59e0b" stroke={region ? '#b45309' : '#000'} strokeWidth={region ? 1 : 2} vectorEffect="non-scaling-stroke" />
        ))}
        {job.drawing.outlines.map((o, i) => (
          <polygon key={`w${i}`} points={polygonPoints(o)} fill="none" stroke="#000" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        ))}
        {letters.map((p, i) => (
          <text
            key={`l${i}`}
            x={p.x}
            y={p.y}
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
        {row.steps !== undefined
          ? `${row.steps > 1 ? `: ${row.pieces.length} on each of ${row.steps} steps` : ''}, in orange. One step is drawn: the tread with its nose at the bottom, the riser under it.`
          : row.pieces.length === 0 ? `: ${row.walls ?? 'not on this drawing'}. The set-out sheet draws the ${row.walls?.startsWith('Bench') ? 'bench' : row.walls?.startsWith('Curb') ? 'curb' : row.walls?.startsWith('Cap') ? 'cap' : 'inside'} unfolded.` : `, in orange${job.scope === 'run' ? ' (walls unfolded, left to right)' : ''}${row.pieces.length < row.count ? '; the rest are not face on' : ''}.`}
      </figcaption>
    </figure>
  );
}
