import React, { useEffect } from 'react';
import { create } from 'zustand';
import { useGuideStore } from '../../store/guideStore';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectStairsView, selectWallsView } from '../../store/tileTarget';
import { useLocalStore } from '../../offline/localProject';
import { stepLine } from '../../utils/guide';
import { TOUCH } from '../../utils/device';
import { SAVE_TEXT } from './SaveBadge';

/**
 * 028 R5 — the app's one live region. Two `role="status"` elements (the hint
 * pill and the save badge) competed: a screen reader read both, in no useful
 * order. Now those show text only, and what is worth hearing is said here.
 */
const useAnnouncer = create<{ message: string }>(() => ({ message: '' }));

let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Say `text` politely. The region is emptied first and filled a moment later,
 * so the same words twice in a row are read twice; a newer message replaces
 * one not yet shown.
 */
export function announce(text: string): void {
  clearTimeout(timer);
  useAnnouncer.setState({ message: '' });
  timer = setTimeout(() => useAnnouncer.setState({ message: text }), 60);
}

/** What changes is said: the guided step, the save status, a restored project (AC-5.2). */
function useAnnouncements() {
  useEffect(() => {
    const offStep = useGuideStore.subscribe((g, prev) => {
      if (g.mode !== 'guided' || (g.step === prev.step && g.mode === prev.mode)) return;
      const s = useTileFlowStore.getState();
      const kind = selectStairsView(s) ? 'stairs' : selectWallsView(s) ? 'walls' : s.plan ? 'plan' : 'room';
      announce(stepLine(g.step, kind, TOUCH, Boolean(s.room.shape)));
    });
    const offLocal = useLocalStore.subscribe((l, prev) => {
      if (l.restored && !prev.restored) announce('Restored from this device');
      // A change between known states; its first appearance on load is not news.
      else if (l.status !== prev.status && l.status !== 'none' && prev.status !== 'none') announce(SAVE_TEXT[l.status].long);
    });
    return () => {
      offStep();
      offLocal();
      clearTimeout(timer);
    };
  }, []);
}

/** Mounted once, above the shell split, empty from the first render (AC-5.1, 5.3). */
export default function Announcer() {
  useAnnouncements();
  const message = useAnnouncer((s) => s.message);
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="announcer">
      {message}
    </div>
  );
}
