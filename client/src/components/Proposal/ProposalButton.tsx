import React, { Suspense, lazy, useState } from 'react';

// The panel, its pictures and its document load on first open, not with the app.
const ProposalPanel = lazy(() => import('./ProposalPanel'));

/** 022 — the one entry point in the app bar (desktop; at touch size in the tablet bar, 018). */
export default function ProposalButton({ large = false }: { large?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} title="Options, prices and a page for your client" className={large ? 'btn-secondary min-h-12 shrink-0 px-4 text-[15px]' : 'btn-secondary py-1.5'} data-testid="open-proposal">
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
