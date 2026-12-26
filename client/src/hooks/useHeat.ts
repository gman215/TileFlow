import { useMemo } from 'react';
import type { HeatPlan } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { SINGLE_ROOM } from '../store/orderStore';
import { roomHeat } from '../utils/heat';

/** 044 — what fits under the floor being edited; null with no heating on, or no floor. */
export function useHeat(): HeatPlan | null {
  const room = useTileFlowStore((s) => s.room);
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const layout = useTileFlowStore((s) => s.layout);
  const roomLayouts = useTileFlowStore((s) => s.roomLayouts);
  const id = useTileFlowStore((s) => s.activeRoomId);
  const origin = useTileFlowStore((s) => (s.activeRoomId ? s.roomOrigins[s.activeRoomId] : undefined));
  return useMemo(() => {
    if (plan && (!id || !origin)) return null;
    return roomHeat({ plan, derived, layout, roomLayouts, room }, room, id ?? SINGLE_ROOM, origin);
  }, [room, plan, derived, layout, roomLayouts, id, origin]);
}
