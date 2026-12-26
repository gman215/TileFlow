import { useMemo } from 'react';
import {
  movementJoints,
  patternFrameFor,
  showerSlope,
  splitShowerLayout,
  tileSuitability,
  type LayoutResult,
  type MovementJoints,
  type Room,
  type ShowerSlope,
  type ShowerSplit,
  type TileConfig,
  type TileSuitability,
} from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { closerJoints, exposureFor, useJointPrefs } from '../store/showerPrefs';
import { ownFloor, planWallNames } from '../store/planFeatures';
import type { WallNames } from '../utils/shower';

/**
 * 016 — the shower and the movement joints of the floor on screen, from the
 * engine: the single room's, or the active room's in a plan (031).
 */
export interface ShowerView {
  slope: ShowerSlope;
  suit: TileSuitability | null;
  split: ShowerSplit | null;
}

export function showerView(room: Room, tile: TileConfig, layout: LayoutResult | null): ShowerView | null {
  const slope = showerSlope(room);
  if (!slope) return null;
  const angle = patternFrameFor(room)?.angle ?? 0;
  const suit = slope.ok ? tileSuitability(slope, tile, angle) : null;
  const split = layout && slope.ok ? splitShowerLayout(layout, slope, suit?.cutOnLines ?? false) : null;
  return { slope, suit, split };
}

export function useShower(): ShowerView | null {
  const room = useTileFlowStore((s) => s.room);
  const tile = useTileFlowStore((s) => s.tileConfig);
  const layout = useTileFlowStore((s) => s.layout);
  return useMemo(() => (room.shower ? showerView(room, tile, layout) : null), [room, tile, layout]);
}

/** The joints overlay for the floor on screen, or null when it is off (or in a pattern group, whose grout lines are the group's). */
export function useMovementJoints(): MovementJoints | null {
  const on = useJointPrefs((s) => s.joints);
  const exposure = useJointPrefs((s) => s.exposure);
  const room = useTileFlowStore((s) => (s.plan && !ownFloor(s) ? null : s.room));
  const tile = useTileFlowStore((s) => s.tileConfig);
  const layout = useTileFlowStore((s) => s.layout);
  return useMemo(
    () => (on && room ? movementJoints(room, layout, tile, exposureFor(exposure, closerJoints(room))) : null),
    [on, exposure, room, tile, layout]
  );
}

/** What the walls of the floor on screen are called: by side for a rectangle, else W1… (a plan's numbers in a plan). */
export function useWallNames(): WallNames {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const rect = useTileFlowStore((s) => !s.room.shape);
  return useMemo(() => (plan ? planWallNames(plan, activeRoomId ? derived?.rooms.get(activeRoomId) : undefined) : rect), [plan, derived, activeRoomId, rect]);
}
