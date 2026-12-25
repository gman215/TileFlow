import { useMemo } from 'react';
import { Group, Line, Text } from 'react-konva';
import type { BaseLayout } from '@tileflow/geometry';

/**
 * 041 — a tile baseboard from above: a light line along the walls that have
 * one, as thick as the tile (never too thin to see), broken at every joint.
 * `names`: what the lists call each wall (W1, W2 …), written beside it.
 */
export default function BaseLine({ base, scale, x = 0, y = 0, opacity = 1, names }: { base: BaseLayout | undefined; scale: number; x?: number; y?: number; opacity?: number; names?: (edge: number) => string }) {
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
  const tags = (names ? base?.walls ?? [] : []).flatMap((w, i) => {
    if (w.island !== undefined || w.length * scale < 60) return [];
    const u = { x: (w.b.x - w.a.x) / w.length, y: (w.b.y - w.a.y) / w.length };
    const off = 15 / scale;
    const at = w.length * 0.2; // clear of a plan's lengths, at the middle
    return [{ i, text: [...new Set(w.walls.map(names!))].map((t) => t.replace('wall ', '')).join(' + '), x: w.a.x + u.x * at - u.y * off, y: w.a.y + u.y * at + u.x * off }];
  });
  if (!base?.walls.length) return null;
  return (
    <Group x={x} y={y} opacity={opacity} listening={false} name="baseboard">
      {lines.map((l) => <Line key={`o${l.key}`} points={l.points} stroke="rgba(28,25,23,0.55)" strokeWidth={thick + 1.6 / scale} perfectDrawEnabled={false} listening={false} />)}
      {lines.map((l) => <Line key={l.key} points={l.points} stroke="#FFF1D6" strokeWidth={thick} perfectDrawEnabled={false} listening={false} />)}
      {tags.map((t) => (
        <Text key={t.i} x={t.x - 40 / scale} y={t.y - 6 / scale} width={80 / scale} height={12 / scale} align="center" verticalAlign="middle" text={t.text} fontSize={11 / scale} fontStyle="bold" fill="#FFFFFF" stroke="#1C1917" strokeWidth={3 / scale} fillAfterStrokeEnabled lineJoin="round" listening={false} perfectDrawEnabled={false} />
      ))}
    </Group>
  );
}
