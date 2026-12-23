import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTileFlowStore } from '../../store/tileFlowStore';
import type { MeasurementSystem } from '../../utils/measurements';
import OptionsTab from './OptionsTab';
import PricesTab from './PricesTab';
import MyPricesTab from './MyPricesTab';
import SupplierTab from './SupplierTab';
import { BusinessTab, TermsTab } from './TermsTab';
import PreviewTab, { useSnapshotNow } from './PreviewTab';
import SharedTab, { ShareButton } from './SharedTab';
import { useCurrentCapture } from './useCapture';
import { fingerprint } from './capture';
import { draftOf, useProposalStore } from '../../store/proposalStore';
import { readBusiness } from './business';
import type { Business } from './types';
import { exportProject } from '../../offline/projectFile';
import { reloadSafely } from '../Shell/PartBoundary';

export type Tab = 'options' | 'mine' | 'prices' | 'terms' | 'business' | 'preview' | 'shared' | 'supplier';
const TABS: { id: Tab; label: string }[] = [
  { id: 'options', label: 'Options' },
  { id: 'mine', label: 'My prices' },
  { id: 'prices', label: 'Prices' },
  { id: 'terms', label: 'Client & terms' },
  { id: 'business', label: 'Your business' },
  { id: 'preview', label: 'Preview as client' },
  { id: 'shared', label: 'Shared & status' },
  { id: 'supplier', label: 'Order from supplier' },
];

/**
 * 022 — the customer proposal, written over the app like the set-out sheet
 * (012): options captured from the canvas, prices, terms, the installer's own
 * details. Saved with the project by the usual Save.
 */
export default function ProposalPanel({ onClose, initialTab = 'options' }: { onClose: () => void; initialTab?: Tab }) {
  const system = useTileFlowStore((s) => s.system) as MeasurementSystem;
  const [tab, setTab] = useState<Tab>(initialTab);
  // The business details live in this browser; held here so the preview follows an edit.
  const [business, setBusiness] = useState<Business>(() => readBusiness());
  const snapshot = useSnapshotNow(system, business);
  const [shares, setShares] = useState(0);
  // The fingerprint of what would be shared now; null while a layout computes,
  // so nothing is called "an earlier version" against a half-finished design.
  const { geometry } = useCurrentCapture();
  const draft = useProposalStore();
  const fingerprintNow = useMemo(() => (geometry === null ? null : fingerprint(draftOf(draft), geometry)), [draft, geometry]);

  // 036 — the draft in the store is only a stand-in then: nothing here may edit or share it.
  const unread = draft.unread !== null;

  // As the sheet: the app's single-key shortcuts must not fire underneath; Esc closes.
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

  return createPortal(
    <div className="print-root fixed inset-0 z-[100] flex flex-col bg-shell" role="dialog" aria-label="Customer proposal">
      <div className="print-chrome flex flex-wrap items-center gap-2 border-b border-hairline bg-white px-4 py-2">
        <span className="mr-2 text-[14px] font-semibold">Customer proposal</span>
        <nav className="flex flex-wrap gap-1" aria-label="Proposal steps">
          {!unread && TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined} className={`seg px-3 py-1 text-[12px] ${tab === t.id ? 'seg-active' : 'seg-idle'}`}>
              {t.label}
            </button>
          ))}
        </nav>
        <span className="ml-auto text-[10px] text-ink-muted">{!unread && 'Saved with the project when you Save.'}</span>
        <button onClick={onClose} aria-label="Close proposal" className="rounded px-2 text-[20px] text-ink-muted hover:text-ink coarse:min-h-12 coarse:min-w-12">
          ×
        </button>
      </div>
      <div className="flex-1 overflow-auto print:overflow-visible">
        <div className="mx-auto max-w-5xl p-4 print:max-w-none print:p-0">
          {unread ? <Unread /> : <>
          {tab === 'options' && <OptionsTab system={system} />}
          {tab === 'mine' && <MyPricesTab system={system} />}
          {tab === 'prices' && <PricesTab system={system} />}
          {tab === 'terms' && <TermsTab />}
          {tab === 'business' && <BusinessTab value={business} onChange={setBusiness} />}
          {tab === 'preview' && <PreviewTab snapshot={snapshot} actions={<ShareButton ready={snapshot !== null} waiting={geometry === null} geometry={geometry} onShared={() => setShares((n) => n + 1)} />} />}
          {tab === 'supplier' && <SupplierTab system={system} />}
          {tab === 'shared' && <SharedTab fingerprintNow={fingerprintNow} refreshKey={shares} />}
          </>}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** 036 R5 — the saved proposal is one this version cannot read. It is kept as it is until the user gives it up. */
function Unread() {
  const [asked, setAsked] = useState(false);
  const button = 'min-h-10 px-4 text-[14px] coarse:min-h-12';
  return (
    <section className="mx-auto max-w-lg rounded-xl border border-hairline bg-white p-5" data-testid="proposal-unread">
      <h2 className="text-[16px] font-semibold">This proposal cannot be shown here</h2>
      <p className="mt-2 text-[14px] text-ink-secondary">
        It was most likely made with a newer version of TileFlow. It is kept as it is with the project, and saving the project does not change it. Reload to get the latest version. If it still cannot be shown then, save the project to a file before you start a new proposal.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => void reloadSafely()} className={`btn-primary ${button}`}>
          Reload
        </button>
        <button onClick={() => void exportProject(null)} className={`btn-secondary ${button}`}>
          Save to a file
        </button>
        {!asked && (
          <button onClick={() => setAsked(true)} className={`btn-secondary ${button}`}>
            Start a new proposal
          </button>
        )}
      </div>
      {asked && (
        <div className="mt-4 border-t border-hairline pt-4" role="alert">
          <p className="text-[14px]">Delete the options, prices and terms saved in this project, and start with an empty proposal? This cannot be undone.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button autoFocus onClick={() => setAsked(false)} className={`btn-secondary ${button}`}>
              Keep it
            </button>
            <button onClick={() => useProposalStore.getState().reset()} className={`btn bg-red-700 text-white hover:bg-red-800 ${button}`} data-testid="discard-unread">
              Delete it and start new
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
