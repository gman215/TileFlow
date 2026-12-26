import type { HeatSpec, HeatSystemId, HeatVolts, KeepOut, KeepOutKind } from '@tileflow/geometry';
import { HEAT_SYSTEMS, heatSystem } from '@tileflow/geometry';

/** 044 — heating under the floor: what a new one is, an edit of it, and what a saved one may hold. Pure. */

export const MAX_KEEP_OUTS = 30;
export const MAX_SIZES = 20;

export const newHeat = (): HeatSpec => ({ on: true, system: 'cable-schluter', volts: 120 });

/** The heat with a patch, made to agree with itself; an `undefined` in the patch takes the field off. */
export function withHeat(heat: HeatSpec, patch: Partial<HeatSpec>): HeatSpec {
  const next = { ...heat, ...patch };
  const s = heatSystem(next.system);
  if (!s.volts.includes(next.volts)) next.volts = s.volts[0];
  if (next.spacing && !s.spacings.includes(next.spacing)) delete next.spacing;
  if (next.keepOuts) next.keepOuts = next.keepOuts.slice(0, MAX_KEEP_OUTS);
  if (next.sizes) next.sizes = next.sizes.slice(0, MAX_SIZES);
  for (const k of ['spacing', 'clearance', 'keepOuts', 'shower', 'one', 'spare', 'sizes'] as const) if (!next[k] || (Array.isArray(next[k]) && !(next[k] as unknown[]).length)) delete next[k];
  return next;
}

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const KINDS: KeepOutKind[] = ['vanity', 'toilet', 'tub', 'island', 'other'];

/** Stored heat is outside input: malformed, the room opens without it; one bad keep-out, without that one. */
export function parseHeat(raw: unknown): HeatSpec | null {
  if (!obj(raw) || typeof raw.on !== 'boolean') return null;
  const s = HEAT_SYSTEMS.find((x) => x.id === raw.system);
  if (!s || !s.volts.includes(raw.volts as HeatVolts)) return null;
  const keepOuts = (Array.isArray(raw.keepOuts) ? raw.keepOuts : []).slice(0, MAX_KEEP_OUTS).flatMap((k): KeepOut[] =>
    obj(k) && KINDS.includes(k.kind as KeepOutKind) && num(k.x, -1e6, 1e6) && num(k.y, -1e6, 1e6) && num(k.width, 1, 100000) && num(k.height, 1, 100000)
      ? [{ kind: k.kind as KeepOutKind, x: k.x, y: k.y, width: k.width, height: k.height }]
      : []
  );
  const sizes = (Array.isArray(raw.sizes) ? raw.sizes : []).slice(0, MAX_SIZES).flatMap((z) => (obj(z) && num(z.areaMm2, 1000, 1e9) && num(z.watts, 1, 100000) ? [{ areaMm2: z.areaMm2, watts: z.watts }] : []));
  const spacing = s.spacings.find((x) => x === raw.spacing);
  return {
    on: raw.on,
    system: s.id as HeatSystemId,
    volts: raw.volts as HeatVolts,
    ...(spacing ? { spacing } : {}),
    ...(num(raw.clearance, 0, 1000) ? { clearance: raw.clearance } : {}),
    ...(keepOuts.length ? { keepOuts } : {}),
    ...(raw.shower === true ? { shower: true } : {}),
    ...(raw.one === true ? { one: true } : {}),
    ...(raw.spare === true ? { spare: true } : {}),
    ...(sizes.length ? { sizes } : {}),
  };
}
