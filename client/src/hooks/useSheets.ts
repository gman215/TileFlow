import { useMemo } from 'react';
import { captureSurfaces } from '../components/Proposal/capture';
import { captureStateNow, useCurrentCapture } from '../components/Proposal/useCapture';
import { useOrderStore } from '../store/orderStore';
import { useTileFlowStore } from '../store/tileFlowStore';
import { sheetBoxSizes, sheetLines } from '../utils/sheets';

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
    const surfaces = job.some((s) => mine(s.id)) || !Object.keys(settings ?? {}).length
      ? job
      : captureSurfaces({ ...captureStateNow(), floorOff: false, wallRuns: [] }, useOrderStore.getState()).surfaces;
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
