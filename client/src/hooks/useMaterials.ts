import { useMemo } from 'react';
import { captureStateNow, useCurrentCapture } from '../components/Proposal/useCapture';
import type { OptionSurface } from '../components/Proposal/types';
import { effectiveList, usePriceListStore } from '../store/priceListStore';
import { useProposalStore } from '../store/proposalStore';
import { SINGLE_ROOM, useOrderStore } from '../store/orderStore';
import { useJointPrefs } from '../store/showerPrefs';
import { useTileFlowStore } from '../store/tileFlowStore';
import { captureSurfaces, geometrySig, REGION_SUFFIX } from '../components/Proposal/capture';
import { materialLines, type JobExtras } from '../utils/materials';
import { needsPlaces, settingPlaces } from '../utils/setting';

/**
 * 040 — what the job has on beside tile, and its geometry; null with nothing on.
 * For a proposal option, give its surfaces: rooms that have changed since are
 * not its geometry.
 */
export function jobExtras(option?: OptionSurface[]): JobExtras | null {
  const order = useOrderStore.getState();
  const { setting } = order;
  if (!setting || !Object.keys(setting).length) return null;
  const now = captureStateNow();
  const same = !option || geometrySig(option) === geometrySig(captureSurfaces(now, order).surfaces);
  return { setting, places: !needsPlaces(setting) && !now.stairs?.length ? [] : same ? settingPlaces(now, useJointPrefs.getState().exposure) : null };
}

/** `jobExtras`, kept up to date. */
export function useJobExtras(option?: OptionSurface[]): JobExtras | null {
  const { surfaces } = useCurrentCapture();
  const setting = useOrderStore((s) => s.setting);
  const exposure = useJointPrefs((s) => s.exposure);
  const room = useTileFlowStore((s) => s.room);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => jobExtras(option), [surfaces, option, setting, exposure, room]);
}

/** 040 — the job's sealant is counted in tubes for this floor (the one on screen), so its length is not a second thing to buy. */
export function useSealantCounted(roomId?: string): boolean {
  const here = useTileFlowStore((s) => (s.plan ? s.activeRoomId : SINGLE_ROOM));
  return useOrderStore((s) => Boolean(s.setting?.sealant?.places.includes(roomId ?? here ?? '')));
}

/**
 * 029 — thinset, grout and My prices' materials for the job, or for one room or
 * run (its border and rug with it). 040's items are bought for the job, so a
 * room's or run's own list leaves them out.
 */
export function useMaterialLines(only?: string) {
  const { surfaces: all, skipped } = useCurrentCapture();
  const system = useTileFlowStore((s) => s.system);
  const settings = useOrderStore((s) => s.materials);
  const extras = useJobExtras();
  // Both may hold the list `effectiveList` picks.
  const own = usePriceListStore((s) => s.list);
  const project = useProposalStore((s) => s.priceList);
  return useMemo(() => {
    const surfaces = only === undefined ? all : all.filter((s) => s.id === only || s.id.startsWith(`${only}:`));
    // More than one room or run in the job (a border is part of its room).
    const several = new Set(all.map((s) => s.id.replace(REGION_SUFFIX, ''))).size > 1;
    const lines = materialLines(surfaces, settings ?? {}, effectiveList(), system, extras);
    return { several, surfaces, skipped, lines: only === undefined ? lines : lines.filter((l) => !l.item) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, only, skipped, settings, extras, own, project, system]);
}
