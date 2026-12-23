import { useCallback } from 'react';
import { create } from 'zustand';
import { isNotch, type MaterialSetting, type PatternType } from '@tileflow/geometry';
import { bufferFor, validAttic, validBuffer, LEGACY_BUFFER, type AtticStock } from '../utils/order';

/**
 * 015 — what the user chose about ordering: a buffer per room or run, attic
 * stock per product, and whether this is a pre-015 project pinned at 10 %.
 *
 * Its own small store rather than fields on plan rooms and runs: the buffer is
 * not a layout input (AC-1.6), so the worker never sees it, and the layout
 * store, plan schema and `loadPlan` stay untouched. Not in shape history —
 * like box sizes, it is not an edit of the drawing (AC-5.3).
 */

/** The single-room project's key — also the set-out sheet's id for it. */
export const SINGLE_ROOM = 'room';

export interface OrderSettings {
  /** Buffer override, whole %, by plan room id (or SINGLE_ROOM) */
  rooms: Record<string, number>;
  /** Buffer override by wall-run id */
  runs: Record<string, number>;
  /** By product key ("300x600"), plus "|0"/"|1" for a checkerboard colour */
  attic: Record<string, AtticStock>;
  /** 029 — tile thickness and trowel notch by product key; absent is the default for its size */
  materials?: Record<string, MaterialSetting>;
  /** 029 — count the floor of a job with wall runs; absent: only once it is changed (`floorLeftOut`) */
  floor?: boolean;
  /** A pre-015 project: rooms and runs without an override use this, not the pattern's default */
  fallback?: number;
}

export const EMPTY_ORDER: OrderSettings = { rooms: {}, runs: {}, attic: {} };
/** What a project saved before 015 loads as (AC-5.2). */
export const LEGACY_ORDER: OrderSettings = { ...EMPTY_ORDER, fallback: LEGACY_BUFFER };

interface OrderState extends OrderSettings {
  setRoomBuffer: (id: string, pct: number | null) => void;
  setRunBuffer: (id: string, pct: number | null) => void;
  setAttic: (key: string, stock: AtticStock | null) => void;
  /** 029 — an undefined field goes back to the default */
  setMaterial: (key: string, patch: MaterialSetting) => void;
  setFloor: (count: boolean) => void;
  load: (s: OrderSettings) => void;
  /**
   * A new project (an example, an empty plan): overrides and an old project's
   * 10 % pin are that project's and go. Attic stock and materials stay, like box sizes, as
   * a fact about the product.
   */
  newProject: () => void;
}

/** Thinnest and thickest tile the Materials panel takes, mm. */
export const THICKNESS_MM = { min: 2, max: 50 };
const validMaterial = (raw: unknown): MaterialSetting | null => {
  if (!raw || typeof raw !== 'object') return null;
  const { thickness: t, notch } = raw as Record<string, unknown>;
  const out: MaterialSetting = {
    ...(typeof t === 'number' && t >= THICKNESS_MM.min && t <= THICKNESS_MM.max ? { thickness: t } : {}),
    ...(isNotch(notch) ? { notch } : {}),
  };
  return Object.keys(out).length ? out : null;
};

const put = <T,>(rec: Record<string, T>, key: string, v: T | null): Record<string, T> => {
  const next = { ...rec };
  if (v === null) delete next[key];
  else next[key] = v;
  return next;
};

export const useOrderStore = create<OrderState>()((set) => ({
  ...EMPTY_ORDER,
  setRoomBuffer: (id, pct) => set((s) => ({ rooms: put(s.rooms, id, pct !== null && validBuffer(pct) ? pct : null) })),
  setRunBuffer: (id, pct) => set((s) => ({ runs: put(s.runs, id, pct !== null && validBuffer(pct) ? pct : null) })),
  setAttic: (key, stock) => set((s) => ({ attic: put(s.attic, key, stock && validAttic(stock) ? stock : null) })),
  setMaterial: (key, patch) => set((s) => ({ materials: put(s.materials ?? {}, key, validMaterial({ ...s.materials?.[key], ...patch })) })),
  setFloor: (floor) => set({ floor }),
  load: (o) => set({ rooms: { ...o.rooms }, runs: { ...o.runs }, attic: { ...o.attic }, materials: { ...o.materials }, floor: o.floor, fallback: o.fallback }),
  newProject: () => set({ rooms: {}, runs: {}, floor: undefined, fallback: undefined }),
}));

export type BufferOf = (kind: 'room' | 'run', id: string, pattern: PatternType) => number;

/** The buffer for a room or run — the resolver every surface uses (AC-3.1). */
export function bufferOf(s: OrderSettings, kind: 'room' | 'run', id: string, pattern: PatternType): number {
  return bufferFor(pattern, (kind === 'room' ? s.rooms : s.runs)[id], s.fallback);
}

/** Only the settings — what is saved. */
export function orderSettingsOf(s: OrderSettings): OrderSettings {
  const materials = s.materials && Object.keys(s.materials).length ? { materials: s.materials } : {};
  return { rooms: s.rooms, runs: s.runs, attic: s.attic, ...materials, ...(s.floor !== undefined ? { floor: s.floor } : {}), ...(s.fallback !== undefined ? { fallback: s.fallback } : {}) };
}

/** `bufferOf` bound to the current settings; changes identity when they do, so memos recompute. */
export function useBufferOf(): BufferOf {
  const rooms = useOrderStore((s) => s.rooms);
  const runs = useOrderStore((s) => s.runs);
  const fallback = useOrderStore((s) => s.fallback);
  return useCallback<BufferOf>((kind, id, pattern) => bufferOf({ rooms, runs, attic: {}, fallback }, kind, id, pattern), [rooms, runs, fallback]);
}

/** Attic key for a product, per colour for a checkerboard. */
export const atticKey = (productKey: string, colour?: number) => (colour === undefined ? productKey : `${productKey}|${colour}`);

/**
 * A stored value is outside input: keep only well-formed entries (AC-5.1).
 * Null or absent is a pre-015 project (AC-5.2).
 */
export function parseOrderSettings(raw: unknown): OrderSettings {
  if (raw === null || raw === undefined || typeof raw !== 'object') return { ...LEGACY_ORDER };
  const o = raw as Record<string, unknown>;
  const pcts = (v: unknown) => {
    const out: Record<string, number> = {};
    if (v && typeof v === 'object') for (const [k, n] of Object.entries(v)) if (k.length <= 40 && validBuffer(n)) out[k] = n;
    return out;
  };
  const attic: Record<string, AtticStock> = {};
  if (o.attic && typeof o.attic === 'object') {
    for (const [k, a] of Object.entries(o.attic)) {
      if (/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)(\|[01])?$/.test(k) && validAttic(a)) attic[k] = { count: a.count, unit: a.unit };
    }
  }
  const materials: Record<string, MaterialSetting> = {};
  if (o.materials && typeof o.materials === 'object') {
    for (const [k, m] of Object.entries(o.materials)) {
      const v = validMaterial(m);
      if (/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/.test(k) && v) materials[k] = v;
    }
  }
  return { rooms: pcts(o.rooms), runs: pcts(o.runs), attic, ...(Object.keys(materials).length ? { materials } : {}), ...(typeof o.floor === 'boolean' ? { floor: o.floor } : {}), ...(validBuffer(o.fallback) ? { fallback: o.fallback } : {}) };
}
