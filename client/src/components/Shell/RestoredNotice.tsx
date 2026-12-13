import React, { useEffect, useRef } from 'react';
import { useLocalStore } from '../../offline/localProject';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useNoteSpot } from './sheetStore';
import { isIOSSafariTab } from './InstallHint';
import { useSiteStore } from '../../store/siteStore';

/** 018 AC-5.3 — the project on screen came back from this device; say so, once. */
export default function RestoredNotice() {
  const restored = useLocalStore((s) => s.restored);
  const dismiss = useLocalStore((s) => s.dismissRestored);
  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(dismiss, 10000);
    return () => clearTimeout(t);
  }, [restored, dismiss]);
  // Another project put on screen (an example, a Load): the notice is about the old one.
  const epoch = useTileFlowStore((s) => s.viewEpoch);
  const shownAt = useRef<number | null>(null);
  useEffect(() => {
    if (!restored) shownAt.current = null;
    else if (shownAt.current === null) shownAt.current = epoch;
    else if (epoch !== shownAt.current) dismiss();
  }, [restored, epoch, dismiss]);
  // 028 AC-1.4 — clear of the phone's sheet and the tablet's drawer, like the
  // install tip, and above that tip when both show (as bottom-28 is over bottom-3).
  const tip = !useSiteStore((s) => s.installHintDismissed) && isIOSSafariTab();
  const spot = useNoteSpot(tip ? 112 : 12, 64, true);
  if (!restored || spot.wait) return null;
  return (
    // Read out by the app's one live region (028 R5), not by this box.
    <div
      role="note"
      data-testid="restored-notice"
      style={spot.style}
      className={`absolute bottom-28 left-1/2 ${spot.lifted ? 'z-[46]' : 'z-30'} flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-white py-1 pl-4 pr-1 text-[13px] font-medium text-ink shadow-xl`}
    >
      Restored from this device
      <button onClick={dismiss} aria-label="Dismiss" className="h-8 w-8 rounded-full text-[16px] text-ink-muted hover:bg-[#F0EFEB] coarse:h-12 coarse:w-12">
        ×
      </button>
    </div>
  );
}
