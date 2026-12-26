import React from 'react';
import { useFloorLeftOut } from '../../store/floorCount';
import { useOrderStore } from '../../store/orderStore';
import { useTileFlowStore } from '../../store/tileFlowStore';

/** 029 R4 — whether a job with tiled walls or stairs tiles its floor too. Nothing to ask without them, or in a plan. */
export default function CountFloor({ className = 'text-[12px] text-ink-secondary' }: { className?: string }) {
  const asks = useTileFlowStore((s) => s.plan === null && (s.wallRuns.length > 0 || s.stairs.length > 0));
  const out = useFloorLeftOut();
  const setFloor = useOrderStore((s) => s.setFloor);
  if (!asks) return null;
  return (
    <label className={`flex cursor-pointer items-center gap-1.5 coarse:min-h-12 ${className}`} title="Off when only the walls or stairs are tiled: the floor is then left out of the order, the materials, the proposal and the sheet">
      <input type="checkbox" checked={!out} onChange={(e) => setFloor(e.target.checked)} data-testid="count-floor" />
      Count the floor too
    </label>
  );
}
