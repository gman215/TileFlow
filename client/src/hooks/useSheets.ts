import { useMemo } from 'react';
import { captureSurfaces } from '../components/Proposal/capture';
import type { OptionSurface } from '../components/Proposal/types';
import { captureStateNow, useCurrentCapture } from '../components/Proposal/useCapture';
import { useOrderStore } from '../store/orderStore';
import { useTileFlowStore } from '../store/tileFlowStore';
import { sheetBoxSizes, sheetLines } from '../utils/sheets';

/** The surfaces a room's or run's own card counts with: the job's, or its floor alone when 029 R4 leaves it out. */
export function cardSurfaces(job: OptionSurface[], only: string): OptionSurface[] {
  return job.some((s) => s.id === only || s.id.startsWith(`${only}:`))
    ? job
    : captureSurfaces({ ...captureStateNow(), floorOff: false, wallRuns: [], stairs: [] }, useOrderStore.getState()).surfaces;
}

/**
 * 035 — the job's sheets, or those of one room or run (its border, rug and
 * niches with it). `all`: everything it lays is on sheets, so they are its order.
 */
export function useSheets(only?: string) {
  const { surfaces: job } = useCurrentCapture();
  const settings = useOrderStore((s) => s.sheets);
  const boxSizes = useTileFlowStore((s) => s.boxSizes);
  return useMemo(() => {
    const mine = (id: string) => only === undefined || id === only || id.startsWith(`${only}:`);
    // 029 R4 — a floor left out of the job still has its own card.
    const surfaces = only === undefined || !Object.keys(settings ?? {}).length ? job : cardSurfaces(job, only);
    const own = surfaces.filter((s) => mine(s.id));
    return {
      lines: sheetLines(surfaces, mine),
      /** One surface's: 'room', 'room:border' … */
      of: (id: string) => sheetLines(surfaces, (x) => x === id),
      all: own.length > 0 && own.every((s) => s.sheets),
      settings: settings ?? {},
      boxes: sheetBoxSizes(boxSizes, settings),
    };
  }, [job, only, settings, boxSizes]);
}
export type Sheets = ReturnType<typeof useSheets>;
