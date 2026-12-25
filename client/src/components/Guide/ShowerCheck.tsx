import React from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useMovementJoints, useShower, useWallNames } from '../../hooks/useShower';
import { useSealantCounted } from '../../hooks/useMaterials';
import { jointsNote, showerCheckRows, showerOrderText, type ShowerTone } from '../../utils/shower';

const DOT: Record<ShowerTone, string> = { good: 'bg-green-600', warn: 'bg-amber-500', bad: 'bg-red-600' };

/**
 * 016 AC-5.3 — step 5 for a shower floor: the slope, the curb, the tile and the
 * cuts in plain words, as 023's rows; the movement joints when they are shown;
 * and what the shower adds to the order (AC-5.5).
 */
export default function ShowerCheck() {
  const view = useShower();
  const joints = useMovementJoints();
  const system = useTileFlowStore((s) => s.system);
  const rect = useWallNames();
  const inTubes = useSealantCounted();
  if (!view && !joints) return null;
  const rows = view
    ? showerCheckRows(view.slope, view.suit, view.split ? { foldTiles: view.split.foldTiles.length, drainTiles: view.split.drainTiles.length } : null, system, rect)
    : [];
  return (
    <section className="space-y-2 px-4 py-4" aria-label="Shower check" data-testid="shower-check">
      {view && <h3 className="section-header">Shower floor</h3>}
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-[12px] leading-snug text-ink" data-testid={`shower-check-${r.id}`}>
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${DOT[r.tone]}`} aria-hidden />
            <span>{r.text}</span>
          </li>
        ))}
        {joints && (
          <li className="flex items-start gap-2 text-[12px] leading-snug text-ink" data-testid="shower-check-joints">
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-fuchsia-500" aria-hidden />
            <span>{jointsNote(joints, system)}</span>
          </li>
        )}
      </ul>
      {view && view.slope.ok && (
        <p className="text-[11px] text-ink-secondary" data-testid="shower-order">
          Also order: {showerOrderText(view.slope, inTubes ? null : joints, system)}
        </p>
      )}
    </section>
  );
}
