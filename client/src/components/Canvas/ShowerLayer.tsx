import React from 'react';
import { Arrow, Circle, Group, Line, Rect, Text } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { curbPoint, isShowerRoom, polygonCentroid, showerSlope, toLayoutRoom, type CurbLayout, type Vec2 } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useMovementJoints, useShower } from '../../hooks/useShower';
import { riseText } from '../../utils/shower';
import { TOUCH } from '../../utils/device';

const LINE = '#38BDF8';
const DRAIN = '#1F2937';
const BAD = '#F87171';
const CURB = '#A78BFA';
const JOINT = '#E879F9';

const flat = (pts: Vec2[]) => pts.flatMap((p) => [p.x, p.y]);

/**
 * 016 AC-5.1 — the shower on the plan: the envelope lines from the drain to the
 * corners, arrows down each plane, the rise at each wall, the curb, and the
 * drain itself, which can be dragged (it snaps to the floor's centre, and with
 * a free grate to tile centres and joint crossings). Nothing here blocks the
 * tiles or the outline: only the drain listens.
 */
export default function ShowerLayer({ scale, interactive }: { scale: number; interactive: boolean }) {
  const view = useShower();
  const room = useTileFlowStore((s) => s.room);
  const layout = useTileFlowStore((s) => s.layout);
  const system = useTileFlowStore((s) => s.system);
  const moveDrain = useTileFlowStore((s) => s.moveDrain);
  if (!view || !room.shower) return null;
  const { slope } = view;
  const v = slope.outline.vertices;
  const n = v.length;
  const px = (k: number) => k / scale;
  const bad = !slope.ok;

  const snap = (p: Vec2): Vec2 => {
    const centre = polygonCentroid(slope.outline);
    const tol = px(14);
    if (Math.hypot(p.x - centre.x, p.y - centre.y) <= tol) return centre;
    const d = room.shower!.drain;
    if (d.kind === 'centre' && (d.setOut ?? 'free') === 'free' && layout) {
      let best: Vec2 | null = null;
      let bestD = tol;
      for (const t of layout.tiles) {
        if (t.isOutside) continue;
        const o = t.original.vertices;
        const c = { x: o.reduce((s, q) => s + q.x, 0) / o.length, y: o.reduce((s, q) => s + q.y, 0) / o.length };
        for (const q of [c, ...o]) {
          const dd = Math.hypot(q.x - p.x, q.y - p.y);
          if (dd < bestD) {
            bestD = dd;
            best = q;
          }
        }
      }
      if (best) return best;
    }
    return p;
  };

  const onDragEnd = (e: KonvaEventObject<DragEvent>) => {
    const p = snap({ x: e.target.x(), y: e.target.y() });
    moveDrain(p);
    // Where the store put it, read after the move: this render's drain is the old one.
    const d = useTileFlowStore.getState().room.shower?.drain;
    if (d?.kind === 'centre') e.target.position(d.at);
  };

  // A label inside each wall, at its middle: how high the floor is there.
  const wallLabels = v.map((a, i) => {
    const b = v[(i + 1) % n];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const sgn = signed(v) >= 0 ? 1 : -1;
    const nIn = { x: (-(b.y - a.y) / len) * sgn, y: ((b.x - a.x) / len) * sgn };
    return { at: { x: mid.x + nIn.x * px(26), y: mid.y + nIn.y * px(26) }, rise: slope.wallRise[i], i };
  });

  return (
    <Group>
      <Group listening={false}>
        {/* Envelope lines: where the planes meet, drain to corner */}
        {slope.lines.map((l) => (
          <Line key={`env-${l.corner}`} points={flat([l.from, l.to])} stroke={LINE} strokeWidth={px(2)} dash={[px(8), px(5)]} opacity={0.95} perfectDrawEnabled={false} />
        ))}
        {/* Downhill arrows, one per plane */}
        {slope.ok &&
          slope.facets.map((f, i) => {
            const c = polygonCentroid(f.region);
            const g = Math.hypot(f.grad.x, f.grad.y) || 1;
            const u = { x: -f.grad.x / g, y: -f.grad.y / g };
            const L = px(34);
            return (
              <Arrow
                key={`arr-${i}`}
                points={[c.x - u.x * L * 0.5, c.y - u.y * L * 0.5, c.x + u.x * L * 0.5, c.y + u.y * L * 0.5]}
                stroke="#FFFFFF"
                fill="#FFFFFF"
                strokeWidth={px(2)}
                pointerLength={px(8)}
                pointerWidth={px(8)}
                opacity={0.85}
              />
            );
          })}
        {/* 039 — a tiled curb, seen from above: its top, outside the pan */}
        {layout?.curb && <CurbTop curb={layout.curb} scale={scale} />}
        {/* The curb */}
        {slope.curb &&
          (() => {
            const a = v[slope.curb.wall];
            const b = v[(slope.curb.wall + 1) % n];
            return <Line points={flat([a, b])} stroke={CURB} strokeWidth={px(7)} opacity={0.9} lineCap="round" />;
          })()}
        {/* Rise at each wall */}
        {slope.ok &&
          wallLabels.map((w) => (
            <Text
              key={`rise-${w.i}`}
              x={w.at.x}
              y={w.at.y}
              offsetX={px(40)}
              offsetY={px(7)}
              width={px(80)}
              align="center"
              text={`↑ ${riseText(w.rise, system)}${slope.curb?.wall === w.i ? ' · curb' : ''}`}
              fontSize={px(12)}
              fontStyle="bold"
              fill="#FFFFFF"
              shadowColor="#000"
              shadowBlur={px(3)}
              shadowOpacity={0.8}
            />
          ))}
        {/* A linear drain's channel */}
        {slope.kind === 'linear' && slope.footprint.vertices.length >= 3 && (
          <Line points={flat(slope.footprint.vertices)} closed fill={bad ? BAD : DRAIN} stroke="#E5E7EB" strokeWidth={px(1.5)} opacity={0.95} />
        )}
      </Group>
      {/* A centre drain: the grate, draggable */}
      {room.shower.drain.kind === 'centre' &&
        (() => {
          const d = room.shower.drain;
          // AC-5.7 — 48 px under a finger (the canvas handles elsewhere use 44).
          const r = Math.max(d.size / 2, px(TOUCH ? 24 : 14));
          return (
            <Group
              x={d.at.x}
              y={d.at.y}
              draggable={interactive}
              onDragEnd={onDragEnd}
              onMouseEnter={(e) => {
                const c = e.target.getStage()?.container();
                if (c && interactive) c.style.cursor = 'move';
              }}
              onMouseLeave={(e) => {
                const c = e.target.getStage()?.container();
                if (c) c.style.cursor = '';
              }}
              name="shower-drain"
            >
              <Circle radius={r} fill="transparent" />
              <Rect x={-d.size / 2} y={-d.size / 2} width={d.size} height={d.size} fill={bad ? BAD : DRAIN} stroke="#E5E7EB" strokeWidth={px(1.5)} cornerRadius={px(2)} />
              {[-0.25, 0, 0.25].map((k) => (
                <Line key={k} points={[-d.size * 0.32, d.size * k, d.size * 0.32, d.size * k]} stroke="#9CA3AF" strokeWidth={px(1.5)} listening={false} />
              ))}
            </Group>
          );
        })()}
    </Group>
  );
}

/** 039 — the top of a tiled curb where it stands, room coordinates. */
function CurbTop({ curb, scale }: { curb: CurbLayout; scale: number }) {
  const at = (x: number, y: number) => curbPoint(curb, x, y);
  const [y0, y1] = [curb.height, curb.height + curb.width];
  const outline = [at(0, y0), at(curb.length, y0), at(curb.length, y1), at(0, y1)];
  return (
    <Group name="curb-top">
      <Line points={flat(outline)} closed fill="#26241F" />
      {curb.result.tiles
        .flatMap((t) => (t.pieces.length ? t.pieces : [t.clipped]).map((p, k) => ({ key: `${t.id}:${k}`, p, full: t.isFull })))
        .filter(({ p }) => p.vertices.every((q) => q.y >= y0 - 0.01 && q.y <= y1 + 0.01))
        .map(({ key, p, full }) => (
          <Line key={key} points={flat(p.vertices.map((q) => at(q.x, q.y)))} closed fill={full ? '#8FB3D9' : '#E0A074'} stroke="#3A3A36" strokeWidth={0.5 / scale} perfectDrawEnabled={false} />
        ))}
      <Line points={flat(outline)} closed stroke={CURB} strokeWidth={1.5 / scale} />
    </Group>
  );
}

function signed(v: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s;
}

/** 031 — a plan's other shower rooms: fold lines, curb and drain, faint and not listening, so they read as showers. */
export function OtherShowers({ scale }: { scale: number }) {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const px = (k: number) => k / scale;
  return (
    <Group listening={false} opacity={0.6}>
      {plan?.rooms.map((r) => {
        const d = derived?.rooms.get(r.id);
        const lr = r.id !== activeRoomId && isShowerRoom(r) && d ? toLayoutRoom(d, r) : null;
        const s = lr && showerSlope(lr.room);
        if (!lr || !s) return null;
        const v = s.outline.vertices;
        return (
          <Group key={r.id} x={lr.origin.x} y={lr.origin.y}>
            {s.lines.map((l) => (
              <Line key={l.corner} points={flat([l.from, l.to])} stroke={LINE} strokeWidth={px(2)} dash={[px(8), px(5)]} perfectDrawEnabled={false} />
            ))}
            {s.curb && <Line points={flat([v[s.curb.wall], v[(s.curb.wall + 1) % v.length]])} stroke={CURB} strokeWidth={px(7)} lineCap="round" />}
            {s.footprint.vertices.length >= 3 && <Line points={flat(s.footprint.vertices)} closed fill={s.ok ? DRAIN : BAD} stroke="#E5E7EB" strokeWidth={px(1.5)} />}
          </Group>
        );
      })}
    </Group>
  );
}

/** 016 R4 — movement joints on the plan: the perimeter, and field joints (dashed where they cross tiles). */
export function MovementJointLayer({ scale }: { scale: number }) {
  const mj = useMovementJoints();
  if (!mj) return null;
  const px = (k: number) => k / scale;
  return (
    <Group listening={false}>
      {mj.perimeter.map((p, i) => (
        <Line key={`per-${i}`} points={flat(p.vertices)} closed stroke={JOINT} strokeWidth={px(3)} dash={[px(2), px(4)]} opacity={0.9} perfectDrawEnabled={false} />
      ))}
      {mj.field.map((f, i) =>
        f.segments.map(([a, b], j) => (
          <Line key={`f-${i}-${j}`} points={[a.x, a.y, b.x, b.y]} stroke={JOINT} strokeWidth={px(3)} dash={f.throughTiles ? [px(10), px(6)] : undefined} opacity={0.95} perfectDrawEnabled={false} />
        ))
      )}
    </Group>
  );
}
