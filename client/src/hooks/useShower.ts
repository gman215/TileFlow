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
import { exposureFor, useJointPrefs } from '../store/showerPrefs';

/**
 * 016 — the shower and the movement joints of the floor on screen, from the
 * engine. Single room only: a floor plan has no shower (out of scope).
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
  const room = useTileFlowStore((s) => (s.plan ? null : s.room));
  const tile = useTileFlowStore((s) => s.tileConfig);
  const layout = useTileFlowStore((s) => s.layout);
  return useMemo(() => (room?.shower ? showerView(room, tile, layout) : null), [room, tile, layout]);
}

/** The joints overlay for the floor on screen, or null when it is off (or in a plan). */
export function useMovementJoints(): MovementJoints | null {
  const on = useJointPrefs((s) => s.joints);
  const exposure = useJointPrefs((s) => s.exposure);
  const room = useTileFlowStore((s) => (s.plan ? null : s.room));
  const tile = useTileFlowStore((s) => s.tileConfig);
  const layout = useTileFlowStore((s) => s.layout);
  return useMemo(
    () => (on && room ? movementJoints(room, layout, tile, exposureFor(exposure, !!room.shower)) : null),
    [on, exposure, room, tile, layout]
  );
}
