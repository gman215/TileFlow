import { useMemo } from 'react';
import { useCurrentCapture } from '../components/Proposal/useCapture';
import { effectiveList, usePriceListStore } from '../store/priceListStore';
import { useProposalStore } from '../store/proposalStore';
import { useOrderStore } from '../store/orderStore';
import { useTileFlowStore } from '../store/tileFlowStore';
import { REGION_SUFFIX } from '../components/Proposal/capture';
import { materialLines } from '../utils/materials';

/** 029 — thinset, grout and My prices' materials for the job, or for one room or run (its border and rug with it). */
export function useMaterialLines(only?: string) {
  const { surfaces: all, skipped } = useCurrentCapture();
  const system = useTileFlowStore((s) => s.system);
  const settings = useOrderStore((s) => s.materials);
  // Both may hold the list `effectiveList` picks.
  const own = usePriceListStore((s) => s.list);
  const project = useProposalStore((s) => s.priceList);
  return useMemo(() => {
    const surfaces = only === undefined ? all : all.filter((s) => s.id === only || s.id.startsWith(`${only}:`));
    // More than one room or run in the job (a border is part of its room).
    const several = new Set(all.map((s) => s.id.replace(REGION_SUFFIX, ''))).size > 1;
    return { several, surfaces, skipped, lines: materialLines(surfaces, settings ?? {}, effectiveList(), system) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, only, skipped, settings, own, project, system]);
}
