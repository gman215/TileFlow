import React from 'react';
import { Group, Line, Rect, Shape, Text } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { heatChoices, toLayoutRoom, type HeatPlan, type HeatSpec, type KeepOut } from '@tileflow/geometry';
import { useHeat } from '../../hooks/useHeat';
import { MAX_KEEP_OUTS, offFloor, snap } from '../../store/heat';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { KEEP_OUT_NAMES, roomHeat } from '../../utils/heat';

const HEAT = '#F97316';
const KEEP = '#334155';

/** Where heat can go: every part, its holes left open. */
function Zone({ plan, scale }: { plan: HeatPlan; scale: number }) {
  if (!plan.zone.parts.length) return null;
  return (
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(ctx) => {
        const c = ctx._context;
        c.beginPath();
        for (const p of plan.zone.parts) {
          for (const ring of [p.outline, ...p.holes]) {
            ring.vertices.forEach((v, i) => (i ? c.lineTo(v.x, v.y) : c.moveTo(v.x, v.y)));
            c.closePath();
          }
        }
        c.fillStyle = 'rgba(249, 115, 22, 0.28)';
        c.fill('evenodd');
        c.strokeStyle = HEAT;
        c.lineWidth = 2 / scale;
        c.stroke();
      }}
    />
  );
}

/**
 * 044 — heating on the plan: the floor that can be heated, and what it stays
 * clear of, each to be dragged (it takes hold of the walls and of the others).
 * It is a zone, not the route of a cable.
 */
export default function HeatLayer({ scale, interactive }: { scale: number; interactive: boolean }) {
  const room = useTileFlowStore((s) => s.room);
  const setHeat = useTileFlowStore((s) => s.setHeat);
  const plan = useHeat();
  const heat = room.heat;
  if (!heat?.on || !plan) return null;
  const keepOuts = (heat.keepOuts ?? []).slice(0, MAX_KEEP_OUTS);
  const { clearance } = heatChoices(heat);
  const px = (k: number) => k / scale;
  /** The clearance round it, as far as the room's box; from its own corner. */
  const clear = (k: KeepOut) => {
    const [x, y] = [Math.max(0, k.x - clearance), Math.max(0, k.y - clearance)];
    return { x: x - k.x, y: y - k.y, width: Math.min(room.width, k.x + k.width + clearance) - x, height: Math.min(room.height, k.y + k.height + clearance) - y };
  };

  const drop = (i: number, e: KonvaEventObject<DragEvent>) => {
    const to = snap({ ...keepOuts[i], x: e.target.x(), y: e.target.y() }, room, keepOuts.filter((_, k) => k !== i), px(14));
    setHeat({ keepOuts: keepOuts.map((k, n) => (n === i ? to : k)) });
    // Where the store has it: this render's is the old one, and a refused move leaves it there.
    const now = useTileFlowStore.getState().room.heat?.keepOuts?.[i];
    if (now) e.target.position({ x: now.x, y: now.y });
  };

  return (
    <Group name="heat-layer">
      <Zone plan={plan} scale={scale} />
      {keepOuts.map((k, i) => {
        const small = Math.min(k.width, k.height) * scale < 26;
        return (
          <Group
            key={i}
            name="heat-keep-out"
            x={k.x}
            y={k.y}
            listening={interactive}
            draggable={interactive}
            onDragEnd={(e) => drop(i, e)}
            onMouseEnter={(e) => {
              const c = e.target.getStage()?.container();
              if (c && interactive) c.style.cursor = 'move';
            }}
            onMouseLeave={(e) => {
              const c = e.target.getStage()?.container();
              if (c) c.style.cursor = '';
            }}
          >
            {!offFloor(k, room) && <Rect listening={false} {...clear(k)} stroke={HEAT} strokeWidth={px(1)} dash={[px(5), px(4)]} opacity={0.8} />}
            {/* 48 px to take hold of, however small it is drawn */}
            <Rect width={k.width} height={k.height} fill={KEEP} opacity={0.6} stroke="#F8FAFC" strokeWidth={px(1.5)} hitStrokeWidth={Math.max(px(1.5), px(48) - Math.min(k.width, k.height))} />
            <Line listening={false} points={[0, 0, k.width, k.height]} stroke="#F8FAFC" strokeWidth={px(1)} opacity={0.5} />
            <Line listening={false} points={[k.width, 0, 0, k.height]} stroke="#F8FAFC" strokeWidth={px(1)} opacity={0.5} />
            {!small && (
              <Text listening={false} width={k.width} height={k.height} align="center" verticalAlign="middle" text={KEEP_OUT_NAMES[k.kind]} fontSize={px(12)} fontStyle="bold" fill="#FFFFFF" shadowColor="#000" shadowBlur={px(3)} shadowOpacity={0.8} wrap="none" ellipsis />
            )}
          </Group>
        );
      })}
    </Group>
  );
}

/** A plan's other heated rooms: the zone and keep-outs, faint and not listening. */
export function OtherHeat({ scale }: { scale: number }) {
  const s = useTileFlowStore();
  if (!s.plan?.rooms.some((r) => r.id !== s.activeRoomId && r.heat?.on)) return null;
  return (
    <Group listening={false} opacity={0.6}>
      {s.plan.rooms.map((r) => {
        const d = r.id !== s.activeRoomId && r.heat?.on ? s.derived?.rooms.get(r.id) : undefined;
        const lr = d && toLayoutRoom(d, r);
        const plan = lr && roomHeat(s, lr.room, r.id, lr.origin);
        if (!lr || !plan) return null;
        return (
          <Group key={r.id} x={lr.origin.x} y={lr.origin.y}>
            <Zone plan={plan} scale={scale} />
            {((lr.room.heat as HeatSpec).keepOuts ?? []).map((k, i) => (
              <Rect key={i} x={k.x} y={k.y} width={k.width} height={k.height} fill={KEEP} opacity={0.6} />
            ))}
          </Group>
        );
      })}
    </Group>
  );
}
