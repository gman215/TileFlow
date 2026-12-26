import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocalStore } from '../../offline/localProject';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useJobData, type JobScope } from './useJobData';
import { ticksKey, useTicks } from './ticks';
import CutRows from './CutRows';
import MarksView from './MarksView';
import PhoneSheet from './PhoneSheet';
import PartBoundary from '../Shell/PartBoundary';
import { openProposal } from '../Proposal/ProposalButton';
import type { MeasurementSystem } from '../../utils/measurements';

type Tab = 'cuts' | 'marks' | 'sheet';
const TABS: { id: Tab; label: string }[] = [
  { id: 'cuts', label: 'Cuts' },
  { id: 'marks', label: 'Marks' },
  { id: 'sheet', label: 'Sheet' },
];

/**
 * 021 — Job mode: the layout on screen, for the saw and the floor. A
 * full-screen, high-contrast view (black on white reads in daylight), built
 * mobile-first: one column on a phone, the locate drawing beside the list on
 * a tablet. Three tabs — the cuts to tick off, the joint marks for a story
 * pole, and the set-out essentials. Every figure is the engine's.
 */
function JobModeView({ scope, onClose }: { scope: JobScope; onClose: () => void }) {
  const job = useJobData(scope);
  const system = useTileFlowStore((s) => s.system) as MeasurementSystem;
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const projectId = useTileFlowStore((s) => s.projectId);
  const localId = useLocalStore((s) => s.localId);
  const projectName = useTileFlowStore((s) => s.projectName);
  const [tab, setTab] = useState<Tab>('cuts');
  // 034 — the field's cuts, then each region's under a key of its own.
  const sections = useMemo(() => {
    const at = job?.scopeKey ?? scope;
    const key = (k: string) => ticksKey({ id: projectId ?? localId, name: projectName }, k, system);
    return [{ key: key(at), rows: job?.rows ?? [] }, ...(job?.regions ?? []).map((g) => ({ key: key(`${at}:${g.id}`), rows: g.rows }))];
  }, [job, scope, projectId, localId, projectName, system]);
  const ticks = useTicks(sections);
  const { done, total } = ticks;
  const exitRef = useRef<HTMLButtonElement>(null);

  // While Job mode is up, the app's single-key shortcuts must not fire
  // underneath it; Esc leaves. Ctrl/⌘ combos (zoom, print) pass through.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  useEffect(() => exitRef.current?.focus(), []);

  // The app behind is desk-sized; on a phone it is wider than the screen, and
  // a mobile browser widens the layout viewport to fit it — taking this
  // `fixed inset-0` view with it, off the right edge. Taking the app out of
  // layout while Job mode is up keeps the view at the device's width.
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    const before = root.style.display;
    root.style.display = 'none';
    // The canvases re-measure through their own ResizeObservers on the way back.
    return () => {
      root.style.display = before;
    };
  }, []);

  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Job mode"
      data-testid="job-mode"
      className="fixed inset-0 z-[100] flex flex-col bg-white text-[16px] text-black"
    >
      <header className="shrink-0 border-b-2 border-black bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2 md:px-6">
          <button
            ref={exitRef}
            onClick={onClose}
            className="min-h-12 min-w-12 rounded-lg border-2 border-black px-3 text-[16px] font-bold hover:bg-black hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            Exit
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[18px] font-bold leading-tight">{job?.title ?? 'Job'}</div>
            <div className="truncate text-[13px] text-neutral-700">Job mode{scope === 'run' ? ' · walls' : scope === 'stair' ? ' · stairs' : ''}</div>
          </div>
          {/* 027 R3 — the supplier order for what is on screen, in the proposal panel */}
          <button
            onClick={() => {
              onClose();
              openProposal('supplier');
            }}
            className="min-h-12 shrink-0 rounded-lg border-2 border-black px-3 text-[15px] font-semibold hover:bg-black hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
            data-testid="job-order"
          >
            Order
          </button>
          <div className="shrink-0 text-right" aria-live="polite" data-testid="job-progress">
            <div className="font-mono text-[22px] font-bold leading-none">
              {ticks.stale ? '–' : done} / {total}
            </div>
            <div className="text-[13px] text-neutral-700">cut</div>
          </div>
        </div>
        <div className="mx-auto h-2 max-w-5xl bg-neutral-200" aria-hidden>
          <div className="h-2 bg-green-700 transition-[width]" style={{ width: `${ticks.stale ? 0 : pct}%` }} />
        </div>
        <nav role="tablist" aria-label="Job mode views" className="mx-auto flex max-w-5xl gap-1 px-3 pt-2 md:px-6">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-12 flex-1 rounded-t-lg border-2 border-b-0 px-3 text-[16px] font-semibold md:flex-none md:px-6 ${
                tab === t.id ? 'border-black bg-black text-white' : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-5xl px-3 py-3 md:px-6">
          {!job ? (
            <p className="py-8 text-center text-[18px]">{isComputing ? 'Computing the layout…' : 'No layout yet.'}</p>
          ) : tab === 'cuts' ? (
            <CutRows job={job} system={system} ticks={ticks} busy={isComputing} />
          ) : tab === 'marks' ? (
            <MarksView job={job} system={system} />
          ) : (
            <PhoneSheet job={job} system={system} />
          )}
        </div>
      </main>
    </div>,
    document.body
  );
}

/** 036 — on its own: if it fails, the app under it goes on. */
export default function JobMode(props: { scope: JobScope; onClose: () => void }) {
  return (
    <PartBoundary what="Job mode" onClose={props.onClose} overlay>
      <JobModeView {...props} />
    </PartBoundary>
  );
}
