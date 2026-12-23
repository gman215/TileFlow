import { create } from 'zustand';
import { ApiError, NoBackendError } from '../api/client';
import type { ProjectPayload } from '../hooks/useProjectActions';

/**
 * 018 R5 / D12–D13, 030 — projects kept on this device: the records and the
 * storage under them. What the app does with them is in `projects.ts`.
 *
 * `current` is the project to open next time (018). 030 adds one record per
 * project beside it, and a light line per project for the list. Storage sits
 * behind a small adapter so the logic is tested without a browser.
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
  /** 030 — the project's id in the list on this device; null in an 018 record and while untouched. */
  localId: string | null;
  /** 030 — changes with every write of the project, so a tab can tell another tab wrote it. */
  rev: string | null;
  /** 030 — the starting room or an example, as it came: kept for next time, not listed. */
  untouched: boolean;
  /** 030 — the name an untouched project came with: another one is the user's. */
  given: string | null;
}

/** One line of the list; the project itself (with its photos) is read only when opened. */
export interface ProjectMeta {
  id: string;
  name: string;
  savedAt: number;
  projectId: string | null;
  status: SyncStatus;
  rev: string | null;
}

export interface KV {
  get(key: string): Promise<unknown>;
  /** Every value whose key starts with `prefix`. */
  list(prefix: string): Promise<unknown[]>;
  /**
   * All or nothing. With a `guard`, the write only happens if `ok(value at key)`,
   * looked up in the same transaction; false when it refused.
   */
  write(puts: [key: string, value: unknown][], dels?: string[], guard?: { key: string; ok: (value: unknown) => boolean }): Promise<boolean>;
}

/** `failed`: the last write did not go through — the work is only in this tab. */
export type SyncStatus = 'none' | 'local' | 'synced' | 'pending' | 'failed';

export const RECORD_KEY = 'current';
export const projectKey = (id: string) => `project:${id}`;
export const metaKey = (id: string) => `meta:${id}`;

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

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);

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
    syncedKey: text(r.syncedKey),
    pending: r.pending === true,
    localId: text(r.localId),
    rev: text(r.rev),
    untouched: r.untouched === true,
    given: text(r.given),
  };
}

const STATUSES: SyncStatus[] = ['local', 'synced', 'pending'];

export function parseMeta(raw: unknown): ProjectMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'string' || typeof m.name !== 'string' || typeof m.savedAt !== 'number') return null;
  return { id: m.id, name: m.name, savedAt: m.savedAt, projectId: text(m.projectId), status: STATUSES.includes(m.status as SyncStatus) ? (m.status as SyncStatus) : 'local', rev: text(m.rev) };
}

export function metaOf(rec: LocalRecord & { localId: string }): ProjectMeta {
  return { id: rec.localId, name: rec.payload.name, savedAt: rec.savedAt, projectId: rec.projectId, status: statusOf(rec), rev: rec.rev };
}

/** A project nobody has kept or sent anywhere yet. */
export function newRecord(payload: ProjectPayload, now: number): LocalRecord {
  return { v: 1, payload, projectId: null, savedAt: now, syncedKey: null, pending: false, localId: null, rev: null, untouched: false, given: null };
}

/** The server has this payload now. What is on screen may have moved on: only the bookkeeping changes. */
export const asSynced = (rec: LocalRecord, projectId: string, sentKey: string): LocalRecord => ({ ...rec, projectId, syncedKey: sentKey, pending: false });

/** The payload could not be sent: later, if the server already knows the project (AC-5.6). */
export const asPending = (rec: LocalRecord): LocalRecord => ({ ...rec, pending: rec.projectId !== null });

/** Its own project again, unknown to the server. */
export const detached = (rec: LocalRecord): LocalRecord => ({ ...rec, projectId: null, syncedKey: null, pending: false });

// ─── Storage ────────────────────────────────────────────────────────────────

export function memoryKV(): KV {
  const m = new Map<string, unknown>();
  return {
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
    list: async (prefix) => [...m].filter(([k]) => k.startsWith(prefix)).map(([, v]) => structuredClone(v)),
    write: async (puts, dels = [], guard) => {
      if (guard && !guard.ok(structuredClone(m.get(guard.key)))) return false;
      for (const k of dels) m.delete(k);
      for (const [k, v] of puts) m.set(k, structuredClone(v));
      return true;
    },
  };
}

/** An open that never answers (seen in some browsers) must not leave the app waiting. */
const OPEN_TIMEOUT_MS = 5000;

/**
 * IndexedDB, database `tileflow`, store `projects`. Still version 1 (030): a
 * cached older bundle could not open a newer one.
 */
export function idbKV(): KV {
  let db: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    const p = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('tileflow', 1);
      const t = setTimeout(() => reject(new Error('storage did not answer')), OPEN_TIMEOUT_MS);
      req.onupgradeneeded = () => req.result.createObjectStore('projects');
      req.onsuccess = () => {
        clearTimeout(t);
        const d = req.result;
        // Closed under us (site data cleared, another version): the next use opens it again.
        d.onclose = () => (db = null);
        d.onversionchange = () => {
          d.close();
          db = null;
        };
        resolve(d);
      };
      req.onerror = () => {
        clearTimeout(t);
        reject(req.error);
      };
    });
    // A failed open is tried again next time, not remembered.
    p.catch(() => (db = null));
    return p;
  };
  const tx = async <T>(mode: IDBTransactionMode, run: (s: IDBObjectStore, t: IDBTransaction) => () => T): Promise<T> => {
    db ??= open();
    const d = await db;
    return new Promise((resolve, reject) => {
      let t: IDBTransaction;
      try {
        t = d.transaction('projects', mode);
      } catch (err) {
        db = null;
        reject(err);
        return;
      }
      const result = run(t.objectStore('projects'), t);
      t.oncomplete = () => resolve(result());
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  return {
    get: (k) =>
      tx('readonly', (s) => {
        const req = s.get(k);
        return () => req.result as unknown;
      }),
    list: (prefix) =>
      tx('readonly', (s) => {
        const req = s.getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
        return () => req.result as unknown[];
      }),
    write: (puts, dels = [], guard) =>
      tx('readwrite', (s, t) => {
        let done = false;
        const go = () => {
          done = true;
          for (const k of dels) s.delete(k);
          for (const [k, v] of puts) s.put(v, k);
        };
        if (guard) {
          const req = s.get(guard.key);
          req.onsuccess = () => {
            try {
              if (guard.ok(req.result)) go();
            } catch {
              t.abort(); // all or nothing: reported as a failed write
            }
          };
        } else go();
        return () => done;
      }),
  };
}

/** A browser with no storage: every write fails, so the app can say so. */
const noKV: KV = {
  get: () => Promise.reject(new Error('no storage')),
  list: () => Promise.reject(new Error('no storage')),
  write: () => Promise.reject(new Error('no storage')),
};

let kv: KV | null = null;
/** The storage in use; tests swap in `memoryKV()`. */
export function storage(): KV {
  kv ??= typeof indexedDB !== 'undefined' ? idbKV() : typeof window === 'undefined' ? memoryKV() : noKV;
  return kv;
}
export function setStorage(next: KV): void {
  kv = next;
}

// ─── The badge's state ───────────────────────────────────────────────────────

interface LocalState {
  status: SyncStatus;
  /** 030 — the open project's id in the list; null while it is untouched. */
  localId: string | null;
  /** Set once, when the open project came back from this device (AC-5.3). */
  restored: boolean;
  dismissRestored: () => void;
}

export const useLocalStore = create<LocalState>((set) => ({
  status: 'none',
  localId: null,
  restored: false,
  dismissRestored: () => set({ restored: false }),
}));

/** A failure that means "no network", as opposed to the server saying no. */
export function isNetworkFailure(err: unknown): boolean {
  // The server answered: offline or not by now, that answer is what happened.
  if (err instanceof ApiError || err instanceof NoBackendError) return false;
  if (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')) return true;
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || err instanceof TypeError;
}
