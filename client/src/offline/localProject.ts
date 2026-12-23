import { create } from 'zustand';
import { ApiError, NoBackendError } from '../api/client';
import type { ProjectPayload } from '../hooks/useProjectActions';

/**
 * 018 R5 / D12–D13 — the open project, kept on this device.
 *
 * One record ("current") in IndexedDB: the same payload a Save sends to the
 * server, plus what the badge needs — when it was last sent to the server and
 * whether a Save is waiting for the network. Storage sits behind a two-method
 * adapter so the logic is tested without a browser.
 */
export interface LocalRecord {
  v: 1;
  payload: ProjectPayload;
  projectId: string | null;
  savedAt: number;
  /** `payloadKey` of what the server last accepted; null if never. */
  syncedKey: string | null;
  /** A Save failed for want of a network: send it when the network is back. */
  pending: boolean;
}

export interface KV {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
}

export type SyncStatus = 'none' | 'local' | 'synced' | 'pending';

export const RECORD_KEY = 'current';

/** A stable identity for a payload: equal projects, equal keys. */
export function payloadKey(payload: unknown): string {
  return JSON.stringify(payload);
}

/** What the badge says about a record. */
export function statusOf(rec: LocalRecord | null): SyncStatus {
  if (!rec) return 'none';
  if (rec.syncedKey !== null && rec.syncedKey === payloadKey(rec.payload)) return 'synced';
  return rec.pending && rec.projectId ? 'pending' : 'local';
}

/** Whether a sync attempt should send this record: an update of a project the server already has. */
export function shouldSync(rec: LocalRecord | null, online: boolean): boolean {
  return Boolean(online && rec && rec.pending && rec.projectId && statusOf(rec) === 'pending');
}

/**
 * A stored record is outside input (another version of the app, a cleared
 * field, a hand edit): anything not shaped like one is ignored, never applied.
 */
export function parseRecord(raw: unknown): LocalRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const p = r.payload as Record<string, unknown> | undefined;
  if (r.v !== 1 || !p || typeof p !== 'object' || typeof p.name !== 'string') return null;
  if (p.room !== null && (typeof p.room !== 'object' || typeof (p.room as { width?: unknown }).width !== 'number')) return null;
  if (r.projectId !== null && typeof r.projectId !== 'string') return null;
  if (typeof r.savedAt !== 'number' || !Number.isFinite(r.savedAt)) return null;
  return {
    v: 1,
    payload: p as unknown as ProjectPayload,
    projectId: (r.projectId as string | null) ?? null,
    savedAt: r.savedAt,
    syncedKey: typeof r.syncedKey === 'string' ? r.syncedKey : null,
    pending: r.pending === true,
  };
}

/** The next record after a local change: same sync bookkeeping, new payload. */
export function withPayload(prev: LocalRecord | null, payload: ProjectPayload, projectId: string | null, now: number): LocalRecord {
  // A different project (another id) starts its own sync history.
  const same = prev && prev.projectId === projectId;
  return {
    v: 1,
    payload,
    projectId,
    savedAt: now,
    syncedKey: same ? prev!.syncedKey : null,
    pending: same ? prev!.pending : false,
  };
}

// ─── Storage ────────────────────────────────────────────────────────────────

export function memoryKV(): KV {
  const m = new Map<string, unknown>();
  return {
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
    put: async (k, v) => {
      m.set(k, structuredClone(v));
    },
  };
}

/** IndexedDB, database `tileflow`, store `projects`. Fails soft: no storage, no local copy. */
export function idbKV(): KV {
  const open = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open('tileflow', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('projects');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  let db: Promise<IDBDatabase> | null = null;
  const tx = async <T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    db ??= open();
    const d = await db;
    return new Promise((resolve, reject) => {
      const t = d.transaction('projects', mode);
      const req = run(t.objectStore('projects'));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  return {
    get: (k) => tx('readonly', (s) => s.get(k)),
    put: async (k, v) => {
      await tx('readwrite', (s) => s.put(v, k));
    },
  };
}

// ─── The badge's state ───────────────────────────────────────────────────────

interface LocalState {
  status: SyncStatus;
  /** Set once, when the open project came back from this device (AC-5.3). */
  restored: boolean;
  dismissRestored: () => void;
}

export const useLocalStore = create<LocalState>((set) => ({
  status: 'none',
  restored: false,
  dismissRestored: () => set({ restored: false }),
}));

let kv: KV | null = null;
/** The storage in use; tests swap in `memoryKV()`. */
export function storage(): KV {
  kv ??= typeof indexedDB === 'undefined' ? memoryKV() : idbKV();
  return kv;
}
export function setStorage(next: KV): void {
  kv = next;
}

export async function readRecord(): Promise<LocalRecord | null> {
  try {
    return parseRecord(await storage().get(RECORD_KEY));
  } catch {
    return null;
  }
}

export async function writeRecord(rec: LocalRecord): Promise<boolean> {
  try {
    await storage().put(RECORD_KEY, rec);
    useLocalStore.setState({ status: statusOf(rec) });
    return true;
  } catch {
    return false;
  }
}

/** After a Save the server accepted: this payload is the synced one. */
export async function markSynced(payload: ProjectPayload, projectId: string): Promise<void> {
  const rec = withPayload(await readRecord(), payload, projectId, Date.now());
  await writeRecord({ ...rec, syncedKey: payloadKey(payload), pending: false });
}

/** After a Save that could not reach the server: keep it here, send it later. */
export async function markPending(payload: ProjectPayload, projectId: string | null): Promise<void> {
  const rec = withPayload(await readRecord(), payload, projectId, Date.now());
  await writeRecord({ ...rec, pending: projectId !== null });
}

/** A failure that means "no network", as opposed to the server saying no. */
export function isNetworkFailure(err: unknown): boolean {
  // The server answered: offline or not by now, that answer is what happened.
  if (err instanceof ApiError || err instanceof NoBackendError) return false;
  if (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')) return true;
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || err instanceof TypeError;
}
