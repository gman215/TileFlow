import { useMemo } from 'react';
import { boundingBox } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';

/**
 * 031 — the box "from the left wall" and "from the top wall" are measured from,
 * in the active floor's own coordinates: a plan room's finished faces (its
 * layout box also holds the doorways), or the single room itself.
 */
export function useFinishBox(): { x: number; y: number; width: number; height: number } {
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const room = useTileFlowStore((s) => s.room);
  const finish = useTileFlowStore((s) => (s.activeRoomId ? s.derived?.rooms.get(s.activeRoomId)?.finishBoundary : undefined));
  const origin = useTileFlowStore((s) => (s.activeRoomId ? s.roomOrigins[s.activeRoomId] : undefined));
  return useMemo(() => {
    if (!inPlan || !finish || !origin) return { x: 0, y: 0, width: room.width, height: room.height };
    const b = boundingBox(finish);
    return { x: b.minX - origin.x, y: b.minY - origin.y, width: b.maxX - b.minX, height: b.maxY - b.minY };
  }, [inPlan, finish, origin, room.width, room.height]);
}
