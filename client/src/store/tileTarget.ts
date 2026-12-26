import { useMemo } from 'react';
import type { WallRun, ResolvedRun } from '@tileflow/geometry';
import { resolveRun } from '@tileflow/geometry';
import { activeStair, alignmentOf, stairKind, stairTile } from './stairs';
import { useTileFlowStore, type TileFlowState } from './tileFlowStore';

/**
 * What the Tile and Layout steps show and edit (014): the active wall run's
 * settings while the walls view is up, otherwise the floor's. The setters
 * route the same way (`patchRun` in the store), so these panels serve both
 * without knowing runs exist — the seam plan mode already uses for rooms.
 *
 * Each selector returns an existing object, so components re-render only
 * when that object changes.
 */
const activeRun = (s: TileFlowState) =>
  s.view === 'walls' ? s.wallRuns.find((r) => r.id === s.activeRunId) : undefined;

export const selectTile = (s: TileFlowState) => stairTile(s) ?? activeRun(s)?.tileConfig ?? s.tileConfig;
export const selectAlignment = (s: TileFlowState) => {
  const f = activeStair(s);
  return f ? alignmentOf(f) : activeRun(s)?.alignment ?? s.alignment;
};
export const selectWeights = (s: TileFlowState) => activeRun(s)?.weights ?? s.optimizationConfig.weights;
export const selectWallsView = (s: TileFlowState) => s.view === 'walls' && Boolean(activeRun(s));
export const selectActiveRun = activeRun;
/** 042 — the open flight of stairs. */
export const selectActiveStair = activeStair;
export const selectStairsView = (s: TileFlowState) => Boolean(activeStair(s));
/** Which looks the tile on screen has: a wall's or a floor's (019). */
export const selectSurface = (s: TileFlowState): 'floor' | 'wall' => (activeStair(s) ? stairKind(s) : selectWallsView(s) ? 'wall' : 'floor');

/**
 * 014 R5 — the open run as the engine lays it: linked panels take their width
 * and openings from the plan. `lost` lists linked panels whose wall is gone.
 */
export function useResolvedActiveRun(): (ResolvedRun & { stored: WallRun }) | null {
  const stored = useTileFlowStore(selectActiveRun);
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  return useMemo(() => (stored ? { ...resolveRun(stored, plan, derived), stored } : null), [stored, plan, derived]);
}
