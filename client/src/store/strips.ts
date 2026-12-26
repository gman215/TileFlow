import { STRIP_KINDS, type DoorStrip, type StripKind } from '@tileflow/geometry';
import { num, obj } from '../utils/parse';

/** 045 — the strips at the job's doorways: what a new one is, and what a saved one may be. Pure. */

export const MAX_STRIPS = 30;
/** mm; the server's too */
export const STRIP_LENGTH = [100, 10000] as const;

export function withStrip(s: DoorStrip, patch: Partial<Pick<DoorStrip, 'kind' | 'length'>>): DoorStrip {
  const next = { ...s, ...patch };
  if (next.length !== undefined) next.length = Math.min(STRIP_LENGTH[1], Math.max(STRIP_LENGTH[0], next.length));
  else {
    delete next.length;
    // Without a door to follow, it keeps the length it had.
    if (next.openingId === undefined && s.length !== undefined) next.length = s.length;
  }
  return next;
}

/** Saved strips are outside input: one that is malformed is left out. A door has one strip. */
export function parseStrips(raw: unknown): DoorStrip[] {
  const out: DoorStrip[] = [];
  for (const v of Array.isArray(raw) ? raw.slice(0, MAX_STRIPS) : []) {
    if (!obj(v) || typeof v.id !== 'string' || !v.id || !STRIP_KINDS.includes(v.kind as StripKind)) continue;
    const openingId = typeof v.openingId === 'string' && v.openingId ? v.openingId : undefined;
    const length = num(v.length, ...STRIP_LENGTH) ? v.length : undefined;
    if ((openingId === undefined && length === undefined) || out.some((s) => s.id === v.id || (openingId && s.openingId === openingId))) continue;
    out.push({ id: v.id.slice(0, 40), kind: v.kind as StripKind, ...(length !== undefined ? { length } : {}), ...(openingId ? { openingId } : {}) });
  }
  return out;
}
