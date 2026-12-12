import React, { useEffect } from 'react';

/**
 * 018 R1 — the tablet's panels: a drawer over the full-width canvas. A tap on
 * the scrim or Esc closes it. Kept mounted while closed (just off screen), so
 * the panels' own state survives closing and reopening.
 */
export default function Drawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      {open && <div className="absolute inset-0 z-[44] bg-black/35" onClick={onClose} data-testid="drawer-scrim" />}
      <aside
        aria-label="Controls"
        aria-hidden={!open}
        data-testid="drawer"
        className={`absolute inset-y-0 left-0 z-[45] w-[min(400px,88%)] divide-y divide-divider overflow-y-auto overscroll-contain border-r border-hairline bg-white shadow-2xl transition-transform duration-200 ${
          open ? 'translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        {children}
      </aside>
    </>
  );
}
