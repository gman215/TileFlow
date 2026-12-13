import React from 'react';
import { useSiteStore } from '../../store/siteStore';
import { useNoteSpot } from './sheetStore';

/** iOS Safari, not already opened from the home screen (it never shows an install prompt itself). */
export function isIOSSafariTab(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  return ios && !standalone;
}

/** 018 AC-5.8 — how to put TileFlow on an iPhone's home screen, until dismissed. */
export default function InstallHint() {
  const dismissed = useSiteStore((s) => s.installHintDismissed);
  const set = useSiteStore((s) => s.set);
  // 028 R1 — clear of the phone's sheet or the tablet's drawer when one is open
  // (in front of it in z, beside it in space); at the sheet's top stop there is
  // no room: it waits, not dismissed.
  const spot = useNoteSpot(12, 120);
  if (dismissed || !isIOSSafariTab() || spot.wait) return null;
  return (
    <div
      role="note"
      data-testid="install-hint"
      style={spot.style}
      className={`absolute inset-x-3 bottom-3 ${spot.lifted ? 'z-[46]' : 'z-30'} flex items-center gap-3 rounded-xl bg-white p-3 text-[13px] leading-snug text-ink shadow-xl`}
    >
      <span className="flex-1">
        <b>Use it on site, offline:</b> tap <span aria-label="Share">Share ⬆︎</span>, then <b>Add to Home Screen</b>.
      </span>
      <button onClick={() => set({ installHintDismissed: true })} aria-label="Dismiss" className="h-12 w-12 shrink-0 rounded-full text-[18px] text-ink-muted">
        ×
      </button>
    </div>
  );
}
