import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAiAvailability } from '../../hooks/useAiAvailability';
import { useTileFlowStore } from '../../store/tileFlowStore';
import BriefPanel from './BriefPanel';

/**
 * 037 AC-2.2 — the wall card's Brief button and its drawer. The drawer goes into
 * the stage beside the card, not inside it: the card's blur would clip it.
 */
export default function RunBriefButton({ runId, className }: { runId: string; className: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const { configured, loading, reason } = useAiAvailability();
  const blocked = isComputing ? 'Wait for the walls to finish computing.' : loading ? 'Checking whether AI is available…' : !configured ? reason : null;
  const stage = ref.current?.closest('[data-testid="run-stats"]')?.parentElement;
  return (
    <>
      <button ref={ref} onClick={() => setOpen(true)} disabled={blocked !== null} className={className} title={blocked ?? 'A setting-out brief for these walls, from these figures'}>
        Brief
      </button>
      {open && stage && createPortal(<BriefPanel key={runId} runId={runId} onClose={() => setOpen(false)} />, stage)}
    </>
  );
}
