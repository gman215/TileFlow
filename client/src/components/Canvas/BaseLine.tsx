import { useMemo } from 'react';
import { Group, Line } from 'react-konva';
import type { BaseLayout } from '@tileflow/geometry';

/**
 * 041 — a tile baseboard from above: a light line along the walls that have
 * one, as thick as the tile (never too thin to see), broken at every joint.
 */
export default function BaseLine({ base, scale, x = 0, y = 0, opacity = 1 }: { base: BaseLayout | undefined; scale: number; x?: number; y?: number; opacity?: number }) {
  const thick = Math.max(base?.thickness ?? 0, 4 / scale);
  const lines = useMemo(
    () =>
      (base?.walls ?? []).flatMap((w, i) => {
        const u = { x: (w.b.x - w.a.x) / w.length, y: (w.b.y - w.a.y) / w.length };
        const at = (s: number) => [w.a.x + u.x * s - (u.y * thick) / 2, w.a.y + u.y * s + (u.x * thick) / 2];
        return w.runs.flatMap((r, j) =>
          r.pieces.map((p, k) => {
            // A joint shows as a gap a pixel wide at least, unless the pieces themselves are only a few.
            const gap = Math.min(0.6 / scale, (p.to - p.from) / 4);
            return { key: `${i}:${j}:${k}`, points: [...at(Math.max(0, p.from) + gap), ...at(Math.min(w.length, p.to) - gap)] };
          })
        );
      }),
    [base, thick, scale]
  );
  if (!lines.length) return null;
  return (
    <Group x={x} y={y} opacity={opacity} listening={false} name="baseboard">
      {lines.map((l) => <Line key={`o${l.key}`} points={l.points} stroke="rgba(28,25,23,0.55)" strokeWidth={thick + 1.6 / scale} perfectDrawEnabled={false} listening={false} />)}
      {lines.map((l) => <Line key={l.key} points={l.points} stroke="#FFF1D6" strokeWidth={thick} perfectDrawEnabled={false} listening={false} />)}
    </Group>
  );
}
