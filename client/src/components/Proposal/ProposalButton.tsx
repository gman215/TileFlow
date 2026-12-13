import React, { Suspense, lazy } from 'react';
import { create } from 'zustand';

// The panel, its pictures and its document load on first open, not with the app.
const ProposalPanel = lazy(() => import('./ProposalPanel'));

/**
 * Whether the proposal panel is open. Kept outside the button: 018 swaps the
 * whole shell (desktop ↔ tablet ↔ phone) when the window crosses a breakpoint —
 * an iPad turned from landscape to portrait — and the open panel must survive it.
 */
/** The step the panel opens on (027: job mode opens it on the supplier order). */
export type ProposalTab = 'options' | 'mine' | 'prices' | 'terms' | 'business' | 'preview' | 'shared' | 'supplier';

const TABS: ProposalTab[] = ['options', 'mine', 'prices', 'terms', 'business', 'preview', 'shared', 'supplier'];

const usePanel = create<{ open: boolean; tab: ProposalTab; setOpen: (open: boolean, tab?: ProposalTab) => void }>()((set) => ({
  open: false,
  tab: 'options',
  setOpen: (open, tab = 'options') => set({ open, tab }),
}));

/** Open the panel from anywhere — the compact shells' menu (018), job mode's order button (027). */
export const openProposal = (tab?: ProposalTab | unknown) =>
  // Callers pass it straight to onClick, so it may get a click event: anything but a tab name is the first step.
  usePanel.getState().setOpen(true, typeof tab === 'string' && TABS.includes(tab as ProposalTab) ? (tab as ProposalTab) : 'options');

/** 022 — the entry point in the app bar (desktop; at touch size in a tablet bar wide enough for it, 018). */
export default function ProposalButton({ large = false }: { large?: boolean }) {
  const setOpen = usePanel((s) => s.setOpen);
  return (
    <button onClick={() => setOpen(true)} title="Options, prices and a page for your client" className={large ? 'btn-secondary hidden min-h-12 shrink-0 px-4 text-[15px] md:inline-flex md:items-center' : 'btn-secondary py-1.5'} data-testid="open-proposal">
      Proposal
    </button>
  );
}

/** The panel itself, rendered once by App above whichever shell is showing. */
export function ProposalHost() {
  const open = usePanel((s) => s.open);
  const tab = usePanel((s) => s.tab);
  const setOpen = usePanel((s) => s.setOpen);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <ProposalPanel onClose={() => setOpen(false)} initialTab={tab} />
    </Suspense>
  );
}
