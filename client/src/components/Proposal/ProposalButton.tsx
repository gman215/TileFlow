import React, { Suspense, lazy, useState } from 'react';

// The panel, its pictures and its document load on first open, not with the app.
const ProposalPanel = lazy(() => import('./ProposalPanel'));

/** 022 — the one entry point in the app bar. */
export default function ProposalButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} title="Options, prices and a page for your client" className="btn-secondary py-1.5" data-testid="open-proposal">
        Proposal
      </button>
      {open && (
        <Suspense fallback={null}>
          <ProposalPanel onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
