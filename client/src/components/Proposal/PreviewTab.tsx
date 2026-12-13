import React, { useMemo, useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { draftOf, useProposalStore } from '../../store/proposalStore';
import type { MeasurementSystem } from '../../utils/measurements';
import { buildSnapshot } from './capture';
import { useCurrentCapture } from './useCapture';
import ProposalDocument, { defaultOption, defaultTicks } from './ProposalDocument';
import type { Business, ProposalSnapshot } from './types';

/**
 * The snapshot the client would get if this were shared now — for the preview.
 * Sharing builds its own at the click (`buildSnapshot` with a fresh date).
 */
export function useSnapshotNow(system: MeasurementSystem, business: Business): ProposalSnapshot | null {
  const draft = useProposalStore();
  const projectName = useTileFlowStore((s) => s.projectName);
  const { geometry } = useCurrentCapture();
  return useMemo(() => {
    const d = draftOf(draft);
    if (d.options.length === 0) return null;
    return buildSnapshot(d, business, { projectName, system, geometry: geometry ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.options, draft.recommended, draft.extras, draft.currency, draft.areaUnit, draft.client, draft.taxPct, draft.depositPct, draft.included, draft.excluded, draft.allowances, draft.timeline, draft.validUntil, draft.notes, draft.before, projectName, system, geometry, business]);
}

/**
 * 022 AC-3.5 — "Preview as client": the client's page, exactly, before it is
 * shared. Print / Save PDF prints it (AC-3.4).
 */
export default function PreviewTab({ snapshot, actions }: { snapshot: ProposalSnapshot | null; actions?: React.ReactNode }) {
  const [width, setWidth] = useState<'phone' | 'desktop'>('desktop');
  const [selected, setSelected] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string> | null>(null);
  if (!snapshot) return <p className="text-[12px] text-ink-muted">Capture an option first — the client’s page shows your options side by side.</p>;
  const sel = selected && snapshot.options.some((o) => o.id === selected) ? selected : defaultOption(snapshot);
  const ticks = ticked ?? defaultTicks(snapshot);
  return (
    <div className="space-y-3">
      <div className="print-chrome flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-white px-3 py-2">
        <span className="text-[12px] text-ink-secondary">This is what your client sees.</span>
        <div className="flex gap-1">
          {(['phone', 'desktop'] as const).map((w) => (
            <button key={w} onClick={() => setWidth(w)} className={`seg px-2 py-0.5 text-[11px] ${width === w ? 'seg-active' : 'seg-idle'}`} aria-pressed={width === w}>
              {w === 'phone' ? 'Phone' : 'Desktop'}
            </button>
          ))}
        </div>
        <button onClick={() => window.print()} className="btn-secondary ml-auto py-1 text-[12px]" data-testid="print-proposal">
          Print / Save PDF
        </button>
        {actions}
      </div>
      <div className={`mx-auto overflow-hidden rounded-lg border border-hairline bg-white shadow-sm print:max-w-none print:overflow-visible print:border-0 print:shadow-none ${width === 'phone' ? 'max-w-[390px]' : ''}`} data-testid="preview-frame">
        <ProposalDocument
          snapshot={snapshot}
          selected={sel}
          onSelect={setSelected}
          ticked={ticks}
          onToggle={(id) => {
            const next = new Set(ticks);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            setTicked(next);
          }}
        />
      </div>
    </div>
  );
}
