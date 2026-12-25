import { useCallback } from 'react';
import { create } from 'zustand';
import { isNotch, MAX_SHEET_PIECES, MAX_SHEETS_PER_BOX, SHEET_SIDE_MM, type JobSetting, type MaterialSetting, type PatternType, type SheetSetting } from '@tileflow/geometry';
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
  /** 035 — products sold on mesh-backed sheets, by product key; absent is by the piece */
  sheets?: Record<string, SheetSetting>;
  /** 040 — board, waterproofing, primer, spacers, clips, sealant and trim for this job; absent: none is on */
  setting?: JobSetting;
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
  /** 035 — null: sold by the piece */
  setSheet: (key: string, sheet: SheetSetting | null) => void;
  setFloor: (count: boolean) => void;
  /** 040 — turn an item on, change it, or off with null */
  setSetting: <K extends keyof JobSetting>(key: K, value: JobSetting[K] | null) => void;
  load: (s: OrderSettings) => void;
  /**
   * A new project (an example, an empty plan): overrides and an old project's
   * 10 % pin are that project's and go, and what it needed beside tile (040). Attic stock, materials and sheets stay, like box sizes, as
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

/** 035 — well formed or nothing; a size needs both sides. */
export const validSheet = (raw: unknown): SheetSetting | null => {
  if (!raw || typeof raw !== 'object') return null;
  const { pieces, width, height, perBox } = raw as Record<string, unknown>;
  const whole = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= max;
  const side = (n: unknown): n is number => typeof n === 'number' && n >= SHEET_SIDE_MM.min && n <= SHEET_SIDE_MM.max;
  if (!whole(pieces, MAX_SHEET_PIECES)) return null;
  return { pieces, ...(side(width) && side(height) ? { width, height } : {}), ...(whole(perBox, MAX_SHEETS_PER_BOX) ? { perBox } : {}) };
};

/** 040 — item by item, well formed or not on. */
export function validSetting(raw: unknown): JobSetting {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as Record<string, unknown>;
  const item = (k: string) => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? (o[k] as Record<string, unknown>) : null);
  const places = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 40))].slice(0, MAX_SETTING_PLACES) : []);
  const pack = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_PACK ? { pack: v as number } : {});
  const [board, membrane, primer, spacers, clips, sealant, trim] = ['board', 'membrane', 'primer', 'spacers', 'clips', 'sealant', 'trim'].map(item);
  return {
    ...(board ? { board: { places: places(board.places), sheet: board.sheet === 'large' ? 'large' : 'small', ...pack(board.pack) } } : {}),
    ...(membrane ? { membrane: { places: places(membrane.places), kind: membrane.kind === 'sheet' ? 'sheet' : 'liquid' } } : {}),
    ...(primer ? { primer: { places: places(primer.places) } } : {}),
    ...(spacers ? { spacers: pack(spacers.pack) } : {}),
    ...(clips ? { clips: pack(clips.pack) } : {}),
    ...(sealant ? { sealant: { places: places(sealant.places) } } : {}),
    ...(trim ? { trim: { stock: trim.stock === 'long' ? 'long' : 'short' } } : {}),
  };
}
/** Most rooms and runs an item names (200 rooms, 50 runs), and most pieces in a pack: the server's caps. */
export const MAX_SETTING_PLACES = 250;
export const MAX_PACK = 10_000;

/** 040 — without the rooms and runs that are gone. */
export function prunedSetting(s: JobSetting, ids: string[]): JobSetting {
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, 'places' in v ? { ...v, places: (v.places as string[]).filter((id) => ids.includes(id)) } : v]));
}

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
  setSheet: (key, sheet) => set((s) => ({ sheets: put(s.sheets ?? {}, key, validSheet(sheet)) })),
  setFloor: (floor) => set({ floor }),
  setSetting: (key, value) => set((s) => ({ setting: validSetting({ ...s.setting, [key]: value }) })),
  load: (o) => set({ rooms: { ...o.rooms }, runs: { ...o.runs }, attic: { ...o.attic }, materials: { ...o.materials }, sheets: { ...o.sheets }, setting: { ...o.setting }, floor: o.floor, fallback: o.fallback }),
  newProject: () => set({ rooms: {}, runs: {}, setting: {}, floor: undefined, fallback: undefined }),
}));

export type BufferOf = (kind: 'room' | 'run', id: string, pattern: PatternType) => number;

/** The buffer for a room or run — the resolver every surface uses (AC-3.1). */
export function bufferOf(s: OrderSettings, kind: 'room' | 'run', id: string, pattern: PatternType): number {
  return bufferFor(pattern, (kind === 'room' ? s.rooms : s.runs)[id], s.fallback);
}

/** Only the settings — what is saved. */
export function orderSettingsOf(s: OrderSettings): OrderSettings {
  const materials = s.materials && Object.keys(s.materials).length ? { materials: s.materials } : {};
  const sheets = s.sheets && Object.keys(s.sheets).length ? { sheets: s.sheets } : {};
  const setting = s.setting && Object.keys(s.setting).length ? { setting: s.setting } : {};
  return { rooms: s.rooms, runs: s.runs, attic: s.attic, ...materials, ...sheets, ...setting, ...(s.floor !== undefined ? { floor: s.floor } : {}), ...(s.fallback !== undefined ? { fallback: s.fallback } : {}) };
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
  const sheets: Record<string, SheetSetting> = {};
  if (o.sheets && typeof o.sheets === 'object') {
    for (const [k, v] of Object.entries(o.sheets)) {
      const sheet = validSheet(v);
      if (/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/.test(k) && sheet) sheets[k] = sheet;
    }
  }
  const setting = validSetting(o.setting);
  return { rooms: pcts(o.rooms), runs: pcts(o.runs), attic, ...(Object.keys(sheets).length ? { sheets } : {}), ...(Object.keys(materials).length ? { materials } : {}), ...(Object.keys(setting).length ? { setting } : {}), ...(typeof o.floor === 'boolean' ? { floor: o.floor } : {}), ...(validBuffer(o.fallback) ? { fallback: o.fallback } : {}) };
}
