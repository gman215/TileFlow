import React, { Suspense, lazy } from 'react';
import { create } from 'zustand';

// The panel, its pictures and its document load on first open, not with the app.
const ProposalPanel = lazy(() => import('./ProposalPanel'));

/**
 * Whether the proposal panel is open. Kept outside the button: 018 swaps the
 * whole shell (desktop ↔ tablet ↔ phone) when the window crosses a breakpoint —
 * an iPad turned from landscape to portrait — and the open panel must survive it.
 */
const usePanel = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** Open the panel from anywhere — the compact shells' menu (018). */
export const openProposal = () => usePanel.getState().setOpen(true);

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
  const setOpen = usePanel((s) => s.setOpen);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <ProposalPanel onClose={() => setOpen(false)} />
    </Suspense>
  );
}
