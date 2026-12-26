import { useMemo } from 'react';
import type { StairFlight } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { finishKey, resolveFinish, type FinishState, type ResolvedFinish } from '../../utils/finish';

/** The looks of the treads and of the risers, as counted: one tile, one look. */
export function stairLooks(f: StairFlight, finishes: FinishState): { tread: ResolvedFinish; riser: ResolvedFinish } {
  const tread = resolveFinish(finishes, finishKey(f.tileConfig, f.treads ? 'floor' : 'wall'));
  return { tread, riser: f.riserTile ? resolveFinish(finishes, finishKey(f.riserTile, 'wall')) : tread };
}

export function useStairLooks(f: StairFlight | undefined, on: boolean): { tread: ResolvedFinish | null; riser: ResolvedFinish | null } {
  const finishes = useTileFlowStore((s) => s.finishes);
  return useMemo(() => (f && on ? stairLooks(f, finishes) : { tread: null, riser: null }), [f, finishes, on]);
}
