import React, { useEffect, useState } from 'react';
import { useLocalStore } from '../../offline/localProject';
import { useProjects } from '../../offline/projects';
import { useUpdates } from '../../offline/updates';
import { useProposalStore } from '../../store/proposalStore';
import { useSiteStore } from '../../store/siteStore';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { announce } from './Announcer';
import { isIOSSafariTab } from './InstallHint';
import { reloadSafely } from './PartBoundary';
import { useNoteSpot } from './sheetStore';

/**
 * 036 R4 — one small note over the stage, with Reload: a layout file that did not
 * load, a proposal this version cannot read, or a newer version. In that order:
 * the first two are why the third matters.
 */
export default function UpdateNotice() {
  const { ready, dismissed, workerFailed } = useUpdates();
  const unread = useProposalStore((s) => s.unread);
  const [seen, setSeen] = useState<unknown>(null);
  // A reload would end what is being drawn, or cut a save short.
  const drawing = useTileFlowStore((s) => s.draft !== null);
  const busy = useProjects((s) => s.saving || s.switching);
  const restored = useLocalStore((s) => s.restored);
  const tip = !useSiteStore((s) => s.installHintDismissed) && isIOSSafariTab();
  const spot = useNoteSpot(tip ? 112 : 12, 64, true);

  const note = workerFailed
    ? { text: 'Part of the layout could not be loaded.', close: () => useUpdates.setState({ workerFailed: false }) }
    : unread !== null && unread !== seen
      ? { text: 'This project’s proposal cannot be read by this version of TileFlow. It is kept as it is.', close: () => setSeen(unread) }
      : ready !== null && ready !== dismissed && !drawing
        ? { text: 'New version ready', close: () => useUpdates.setState({ dismissed: ready }) }
        : null;
  // "Restored from this device" stands in the same place, for ten seconds.
  const text = note && !restored ? note.text : null;
  useEffect(() => {
    if (text) announce(text);
  }, [text]);
  if (!note || !text || spot.wait) return null;
  return (
    // Clear of the stats card: above it on a phone or tablet, in the free corner beside it on a desktop. It may stay up for hours,
    // so there it goes under the cut list and the brief when they open.
    <div
      role="note"
      data-testid="update-notice"
      style={spot.style}
      className={`absolute bottom-[212px] left-1/2 ${spot.lifted ? 'z-[46]' : 'z-30'} flex w-max max-w-[min(420px,calc(100%-24px))] -translate-x-1/2 sm:bottom-44 lg:bottom-3 lg:left-auto lg:z-10 lg:right-3 lg:max-w-[300px] lg:translate-x-0 items-center gap-1 rounded-2xl bg-white py-1 pl-4 pr-1 text-[13px] font-medium text-ink shadow-xl`}
    >
      <span className="min-w-0">{text}</span>
      <button onClick={() => void reloadSafely()} disabled={busy} title="The project is kept. Undo, the assistant’s chat and tiles nudged by hand start afresh." className="h-8 shrink-0 rounded-lg px-3 font-semibold underline hover:bg-[#F0EFEB] disabled:opacity-50 coarse:h-12">
        Reload
      </button>
      <button onClick={note.close} aria-label="Dismiss" className="h-8 w-8 shrink-0 rounded-full text-[16px] text-ink-muted hover:bg-[#F0EFEB] coarse:h-12 coarse:w-12">
        ×
      </button>
    </div>
  );
}
