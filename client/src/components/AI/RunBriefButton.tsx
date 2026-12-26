import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAiAvailability } from '../../hooks/useAiAvailability';
import { useTileFlowStore } from '../../store/tileFlowStore';
import BriefPanel from './BriefPanel';

/**
 * 037 AC-2.2 — the wall card's Brief button (042 — and the stairs') and its drawer. The drawer goes into
 * the stage beside the card, not inside it: the card's blur would clip it.
 */
export default function RunBriefButton({ runId, className }: { runId: string; className: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  /** The run it was opened for: opening another run closes it, rather than writing a brief nobody asked for. */
  const [openFor, setOpenFor] = useState<string | null>(null);
  useEffect(() => setOpenFor(null), [runId]);
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const { configured, loading, reason } = useAiAvailability();
  const blocked = isComputing ? 'Wait for the layout to finish computing.' : loading ? 'Checking whether AI is available…' : !configured ? reason : null;
  const stage = ref.current?.closest('[data-testid="run-stats"], [data-testid="stair-stats"]')?.parentElement;
  return (
    <>
      <button ref={ref} onClick={() => setOpenFor(runId)} disabled={blocked !== null} className={className} title={blocked ?? 'A setting-out brief, from these figures'}>
        Brief
      </button>
      {openFor === runId && stage && createPortal(<BriefPanel runId={runId} onClose={() => setOpenFor(null)} />, stage)}
    </>
  );
}
