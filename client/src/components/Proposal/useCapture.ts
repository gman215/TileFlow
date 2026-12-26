import { useMemo } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useOrderStore } from '../../store/orderStore';
import { floorLeftOut, useFloorLeftOut } from '../../store/floorCount';
import { captureSurfaces, geometrySig, type CaptureState } from './capture';
import type { PictureState } from './picture';

/** The store fields a capture and its pictures read, now. */
export function captureStateNow(): CaptureState & PictureState {
  const s = useTileFlowStore.getState();
  return {
    plan: s.plan,
    derived: s.derived,
    layout: s.layout,
    room: s.room,
    tileConfig: s.tileConfig,
    roomLayouts: s.roomLayouts,
    roomOrigins: s.roomOrigins,
    wallRuns: s.wallRuns,
    runLayouts: s.runLayouts,
    stairs: s.stairs,
    strips: s.strips,
    boxSizes: s.boxSizes,
    finishes: s.finishes,
    // 024 AC-7.3 — the floor room a 3D floor picture shows
    activeRoomId: s.activeRoomId,
    alignment: s.alignment,
    weights: s.optimizationConfig.weights,
    floorOff: floorLeftOut(s, useOrderStore.getState().floor),
  };
}

/**
 * What a capture would take right now, and the design's geometry signature —
 * null while a layout is computing, so an option is never called stale
 * against a half-finished design (AC-1.5).
 */
export function useCurrentCapture() {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const layout = useTileFlowStore((s) => s.layout);
  const tileConfig = useTileFlowStore((s) => s.tileConfig);
  const roomLayouts = useTileFlowStore((s) => s.roomLayouts);
  const wallRuns = useTileFlowStore((s) => s.wallRuns);
  const runLayouts = useTileFlowStore((s) => s.runLayouts);
  const stairs = useTileFlowStore((s) => s.stairs);
  const boxSizes = useTileFlowStore((s) => s.boxSizes);
  const finishes = useTileFlowStore((s) => s.finishes);
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const rooms = useOrderStore((s) => s.rooms);
  const runs = useOrderStore((s) => s.runs);
  const fallback = useOrderStore((s) => s.fallback);
  const sheets = useOrderStore((s) => s.sheets);
  const floorOff = useFloorLeftOut();
  return useMemo(() => {
    const { surfaces, skipped } = captureSurfaces(
      { plan, derived, layout, tileConfig, roomLayouts, wallRuns, runLayouts, stairs, boxSizes, finishes, floorOff },
      { rooms, runs, attic: {}, sheets, fallback }
    );
    return { surfaces, skipped, isComputing, geometry: isComputing ? null : geometrySig(surfaces) };
  }, [plan, derived, layout, tileConfig, roomLayouts, wallRuns, runLayouts, stairs, boxSizes, finishes, floorOff, isComputing, rooms, runs, sheets, fallback]);
}
