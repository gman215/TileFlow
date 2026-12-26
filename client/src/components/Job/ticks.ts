import { useMemo, useState } from 'react';

/**
 * 021 R1 — ticks: how many pieces of each lettered cut are done.
 *
 * Kept per browser, per project, per scope (the floor, a plan room, a wall
 * run) and per unit system — the letters depend on the grouping step (1 mm or
 * 1/16 in), so each system has its own ticks and switching back loses nothing.
 *
 * Ticks are bound to the cut list they were made on by a signature of every
 * row. A recompute that gives the same list keeps them; a different list
 * makes them *stale*: they are not shown, and the view offers to clear them —
 * never re-assigned to whatever now has that letter (AC-1.6).
 *
 * 034 — a border, rug and frame each have a key and a signature of their own,
 * so the field's ticks are read exactly as they were saved before them.
 */

/** What a row contributes to the signature: everything that makes it a different cut. */
export interface TickRow {
  id: string;
  kind: string;
  variant?: number;
  width: number;
  height: number;
  notch?: { width: number; height: number };
  /** 041 */
  mitre?: string;
  /** 043 */
  slant?: { angle: number; off: { corner: string; across: number; down: number }[] };
  count: number;
}

export interface TickState {
  sig: string;
  ticks: Record<string, number>;
}

/** FNV-1a, 32-bit — a short, stable fingerprint; collisions only cost a missed "stale". */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Sizes to 0.1 mm: the rows are already rounded to the marking step, so this is exact enough. */
const r = (mm: number) => Math.round(mm * 10);

export function cutListSignature(rows: TickRow[]): string {
  const text = rows
    .map((row) => [row.id, row.kind + (row.mitre ? ` ${row.mitre}` : '') + (row.slant ? ` ${row.slant.angle.toFixed(1)}${row.slant.off.map((c) => ` ${c.corner} ${r(c.across)}x${r(c.down)}`).join('')}` : ''), row.variant ?? '', r(row.width), r(row.height), row.notch ? `${r(row.notch.width)}x${r(row.notch.height)}` : '', row.count].join('|'))
    .join(';');
  return `${rows.length}-${fnv1a(text)}`;
}

/** Storage key: `tileflow.job.v1.<project>.<scope>.<system>`. */
export function ticksKey(project: { id: string | null; name: string }, scope: string, system: string): string {
  const p = project.id ?? `unsaved:${project.name}`;
  return `tileflow.job.v1.${encodeURIComponent(p)}.${encodeURIComponent(scope)}.${system}`;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * 030 — a project that gains an id (kept, then saved on the server) takes its
 * ticks along, and a deleted one leaves none behind.
 */
export function moveTicks(from: string, to: string | null, store: Storage | null = storage()): void {
  if (from === to) return;
  try {
    const prefix = `tileflow.job.v1.${encodeURIComponent(from)}.`;
    const keys = Array.from({ length: store?.length ?? 0 }, (_, i) => store!.key(i)).filter((k): k is string => k?.startsWith(prefix) ?? false);
    for (const k of keys) {
      if (to !== null) store!.setItem(`tileflow.job.v1.${encodeURIComponent(to)}.${k.slice(prefix.length)}`, store!.getItem(k)!);
      store!.removeItem(k);
    }
  } catch {
    /* preference only */
  }
}
export const removeTicks = (id: string, store: Storage | null = storage()) => moveTicks(id, null, store);

/** Stored ticks, or null when there are none or storage is unavailable or garbled. */
export function readTicks(key: string, store: Storage | null = storage()): TickState | null {
  try {
    const raw = store?.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object') return null;
    const { sig, ticks } = v as Partial<TickState>;
    if (typeof sig !== 'string' || !ticks || typeof ticks !== 'object') return null;
    const clean: Record<string, number> = {};
    for (const [k, n] of Object.entries(ticks)) if (Number.isInteger(n) && (n as number) > 0) clean[k] = n as number;
    return { sig, ticks: clean };
  } catch {
    return null;
  }
}

/** Saves; a full or blocked storage is not an error — ticks then last as long as the view. */
export function writeTicks(key: string, state: TickState, store: Storage | null = storage()): void {
  try {
    if (Object.keys(state.ticks).length === 0) store?.removeItem(key);
    else store?.setItem(key, JSON.stringify(state));
  } catch {
    /* preference only */
  }
}

/** Stale when the stored ticks were made on a different cut list and any piece was ticked. */
export function resolveTicks(stored: TickState | null, sig: string): { stale: boolean; ticks: Record<string, number> } {
  if (!stored || stored.sig === sig) return { stale: false, ticks: stored?.ticks ?? {} };
  const any = Object.values(stored.ticks).some((n) => n > 0);
  return { stale: any, ticks: {} };
}

/** One more (+1), one fewer (−1), all, or none — always within [0, count]. */
export function bump(ticks: Record<string, number>, row: { id: string; count: number }, change: number | 'all' | 'none'): Record<string, number> {
  const now = ticks[row.id] ?? 0;
  const next = change === 'all' ? row.count : change === 'none' ? 0 : Math.max(0, Math.min(row.count, now + change));
  const out = { ...ticks };
  if (next > 0) out[row.id] = next;
  else delete out[row.id];
  return out;
}

export function progress(rows: { id: string; count: number }[], ticks: Record<string, number>): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const row of rows) {
    total += row.count;
    done += Math.min(row.count, ticks[row.id] ?? 0);
  }
  return { done, total };
}

/** One cut list ticked on its own: the field's, or a border's, rug's or frame's (034). */
export interface TickSection {
  /** Its storage key: the scope's, then `<scope>:<region>` */
  key: string;
  rows: TickRow[];
}

/**
 * The ticks of a scope's cut lists, each kept and refused on its own: a new
 * rug tile does not throw away what was ticked for the field. `stale` → none
 * are shown and `clear()` is the way on; a change is refused while stale (it
 * would mix two lists).
 */
export function useTicks(sections: TickSection[]) {
  const keys = sections.map((x) => x.key).join('\n');
  const read = useMemo(() => new Map(keys.split('\n').map((k) => [k, readTicks(k)])), [keys]);
  // What was ticked in this view; it outlasts a storage that is full or blocked.
  const [edited, setEdited] = useState<Record<string, TickState>>({});
  const lists = useMemo(
    () =>
      sections.map(({ key, rows }) => {
        const sig = cutListSignature(rows);
        const { stale, ticks } = resolveTicks(edited[key] ?? read.get(key) ?? null, sig);
        // Without a cut there is nothing a tick could be wrong about.
        const list = { key, rows, stale: stale && rows.length > 0, ticks };
        const save = (next: Record<string, number>) => {
          const state = { sig, ticks: next };
          setEdited((prev) => ({ ...prev, [key]: state }));
          writeTicks(key, state);
        };
        return {
          ...list,
          change: (row: { id: string; count: number }, delta: number | 'all' | 'none') => {
            if (!stale) save(bump(ticks, row, delta));
          },
          clear: () => save({}),
        };
      }),
    [sections, read, edited]
  );
  return { lists, ...tally(lists) };
}

/** Progress over every list; a stale one's ticks do not count. `stale`: none of them can be read. */
export function tally(lists: { rows: { id: string; count: number }[]; ticks: Record<string, number>; stale: boolean }[]): { done: number; total: number; stale: boolean } {
  const each = lists.map((x) => progress(x.rows, x.stale ? {} : x.ticks));
  const withCuts = lists.filter((x) => x.rows.length > 0);
  return {
    done: each.reduce((a, p) => a + p.done, 0),
    total: each.reduce((a, p) => a + p.total, 0),
    stale: withCuts.length > 0 && withCuts.every((x) => x.stale),
  };
}
