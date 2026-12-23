import { create } from 'zustand';

/**
 * 036 — whether a newer version than this tab's is installed, and whether part of
 * this one failed to load. Shown by `Shell/UpdateNotice`. Knows nothing of projects.
 */
interface UpdatesState {
  /** The installed version, when it is not this tab's. */
  ready: string | null;
  /** The version the user sent away: said once each. */
  dismissed: string | null;
  /** A layout worker's script did not load: nothing in React would notice. */
  workerFailed: boolean;
}
export const useUpdates = create<UpdatesState>(() => ({ ready: null, dismissed: null, workerFailed: false }));

/** For a worker's `error` event. One without a message is a script that did not load; the rest are logged where they happen. */
export function workerFailed(e: Event): void {
  if (!(e as ErrorEvent).message) useUpdates.setState({ workerFailed: true });
}

const ANSWER_MS = 3000;

/** The version a service worker says it is; null from one that does not answer (before 036). */
export function versionOf(worker: Pick<ServiceWorker, 'postMessage'>): Promise<string | null> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const done = (v: string | null) => {
      clearTimeout(t);
      port1.close();
      resolve(v);
    };
    const t = setTimeout(() => done(null), ANSWER_MS);
    port1.onmessage = (e) => done(typeof e.data === 'string' ? e.data : null);
    worker.postMessage('version', [port2]);
  });
}

/** How often an open tab asks the host for a new version, at most (AC-4.2). */
export const LOOK_EVERY_MS = 30 * 60_000;

/**
 * Watch for a newer version. The worker that controlled the page from the start is
 * never asked: a page comes from the network first, so after a deploy that worker is
 * older than the page, not newer. Each one that takes over later is.
 */
export function watchUpdates(sw: ServiceWorkerContainer, mine: string, look: () => unknown, now: () => number = Date.now): void {
  const first = sw.controller;
  const compare = async () => {
    const worker = sw.controller;
    if (!worker || worker === first) return;
    const v = await versionOf(worker);
    if (v !== null && worker === sw.controller) useUpdates.setState({ ready: v === mine ? null : v });
  };
  sw.addEventListener('controllerchange', () => void compare());
  let looked = now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // A page asleep in the background may not have been told.
    void compare();
    if (now() - looked < LOOK_EVERY_MS) return;
    looked = now();
    look();
  });
}
