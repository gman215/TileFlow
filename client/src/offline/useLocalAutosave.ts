import { useEffect } from 'react';
import { useTileFlowStore } from '../store/tileFlowStore';
import { useOrderStore } from '../store/orderStore';
import { useProposalStore } from '../store/proposalStore';
import { keep, sendWaiting, startProjects } from './projects';

const DEBOUNCE_MS = 1000;

/**
 * 018 R5 — keep the open project on this device, and bring it back.
 *
 * On start the last project is opened through `applyProject` — the loader a
 * server project goes through — and flagged so the app can say "Restored from
 * this device". After that every change is written (debounced; `keep` writes
 * only when the saved payload differs: a layout recompute is not a change) to
 * the project's own entry (030). A Save that could not reach the server is
 * sent again when the browser comes back online or the page is shown again
 * (no Background Sync: iOS lacks it).
 */
export function useLocalAutosave(): void {
  useEffect(() => {
    let alive = true;
    let ready = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let askedPersist = false;

    const save = async () => {
      clearTimeout(timer);
      if (!ready) return;
      if ((await keep()) && !askedPersist) {
        askedPersist = true;
        // Ask once that the browser not evict it under storage pressure (AC-5.4).
        navigator.storage?.persist?.().catch(() => undefined);
      }
    };
    const schedule = () => {
      if (!ready) return;
      clearTimeout(timer);
      timer = setTimeout(() => void save(), DEBOUNCE_MS);
    };

    void startProjects().then(() => {
      if (!alive) return;
      ready = true;
      schedule();
      // A Save made offline last time.
      void sendWaiting();
    });

    // The proposal is part of the project too: prices typed and nothing else were not kept (030).
    const unsubs = [useTileFlowStore.subscribe(schedule), useOrderStore.subscribe(schedule), useProposalStore.subscribe(schedule)];

    const send = () => void sendWaiting();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') send();
      // Leaving within the debounce second must not lose it.
      else void save();
    };
    const onHide = () => void save();
    window.addEventListener('online', send);
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      alive = false;
      clearTimeout(timer);
      unsubs.forEach((u) => u());
      window.removeEventListener('online', send);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
