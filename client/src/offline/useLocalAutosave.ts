import { useEffect } from 'react';
import { useTileFlowStore } from '../store/tileFlowStore';
import { useOrderStore } from '../store/orderStore';
import { api } from '../api/client';
import { applyProject, projectPayload } from '../hooks/useProjectActions';
import {
  markSynced,
  payloadKey,
  readRecord,
  shouldSync,
  statusOf,
  useLocalStore,
  withPayload,
  writeRecord,
} from './localProject';

const DEBOUNCE_MS = 1000;

/**
 * 018 R5 — keep the open project on this device, and bring it back.
 *
 * On start the last record is opened through `applyProject` — the loader a
 * server project goes through — and flagged so the app can say "Restored from
 * this device". After that every change is written (debounced, and only when
 * the saved payload actually differs: a layout recompute is not a change).
 * A Save that could not reach the server is sent again when the browser comes
 * back online or the page is shown again (no Background Sync: iOS lacks it).
 */
export function useLocalAutosave(): void {
  useEffect(() => {
    let alive = true;
    let ready = false;
    let lastKey: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let askedPersist = false;

    const save = async () => {
      const payload = projectPayload();
      const key = payloadKey(payload);
      if (key === lastKey) return;
      lastKey = key;
      const prev = await readRecord();
      const ok = await writeRecord(withPayload(prev, payload, useTileFlowStore.getState().projectId, Date.now()));
      if (ok && !askedPersist) {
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

    (async () => {
      const rec = await readRecord();
      if (!alive) return;
      if (rec && applyProject({ ...rec.payload, id: rec.projectId }).ok) {
        // Opening normalises a little (plan upgrade, pruned order settings):
        // what is open now is the record, so a synced record stays synced.
        const cur = projectPayload();
        const key = payloadKey(cur);
        lastKey = key;
        const wasSynced = statusOf(rec) === 'synced';
        const next = { ...rec, payload: cur, syncedKey: wasSynced ? key : rec.syncedKey };
        await writeRecord(next);
        useLocalStore.setState({ restored: true, status: statusOf(next) });
      } else {
        // Nothing kept yet: the untouched starting project is not worth keeping —
        // the first real change is (and a later visit is still a first run).
        lastKey = payloadKey(projectPayload());
      }
      ready = true;
      schedule();
    })();

    const unsubs = [useTileFlowStore.subscribe(schedule), useOrderStore.subscribe(schedule)];

    // ─── Sync a Save that was made offline (AC-5.6) ───
    let syncing = false;
    const sync = async () => {
      if (syncing || !ready) return;
      const rec = await readRecord();
      const open = useTileFlowStore.getState().projectId;
      if (!shouldSync(rec, navigator.onLine) || rec!.projectId !== open) return;
      syncing = true;
      try {
        const payload = projectPayload();
        await api.updateProject(open!, payload);
        await markSynced(payload, open!);
      } catch {
        /* still offline, or the server said no: stays waiting */
      } finally {
        syncing = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      alive = false;
      clearTimeout(timer);
      unsubs.forEach((u) => u());
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}
