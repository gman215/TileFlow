import type { HeatSpec, HeatSystemId, HeatVolts, KeepOut, KeepOutKind, Room } from '@tileflow/geometry';
import { HEAT_SYSTEMS, heatSystem, pointInPolygon } from '@tileflow/geometry';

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

/**
 * The room the tiles are laid on: the same with heating as without. The worker
 * lays this, and undo clears a layout only when this changed: were they not to
 * agree, a cleared layout would never come back.
 */
export const unheated = ({ heat: _heat, ...room }: Room): Room => room;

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

// ─── Keep-outs ────────────────────────────────────────────────────────────────

const IN = 25.4;
/** Usual sizes to start from, [along the wall, out from it], mm: ours, to be changed. */
const USUAL: Record<'imperial' | 'metric', Record<KeepOutKind, [number, number]>> = {
  imperial: { vanity: [48 * IN, 21 * IN], toilet: [20 * IN, 28 * IN], tub: [60 * IN, 30 * IN], island: [48 * IN, 24 * IN], other: [24 * IN, 24 * IN] },
  metric: { vanity: [1200, 550], toilet: [500, 700], tub: [1500, 750], island: [1200, 600], other: [600, 600] },
};
/** Kept against the room's box: it may stand past an L's inner corner, never out of reach. */
export function within(k: KeepOut, room: Pick<Room, 'width' | 'height'>): KeepOut {
  const to = (at: number, size: number, all: number) => Math.min(Math.max(0, at), Math.max(0, all - Math.min(size, all)));
  return { ...k, x: to(k.x, k.width, room.width), y: to(k.y, k.height, room.height) };
}

/** Left behind by a room that was made smaller. */
export const offFloor = (k: KeepOut, room: Pick<Room, 'width' | 'height'>): boolean => k.x >= room.width - 1 || k.y >= room.height - 1 || k.x + k.width <= 1 || k.y + k.height <= 1;

/** A new keep-out of this kind: in the first free corner of the floor, or in the middle. */
export function newKeepOut(kind: KeepOutKind, room: Room, system: 'imperial' | 'metric', others: KeepOut[] = []): KeepOut {
  const [w, h] = USUAL[system][kind];
  const [width, height] = [Math.min(w, room.width), Math.min(h, room.height)];
  const [right, low] = [room.width - width, room.height - height];
  const middle = { x: right / 2, y: low / 2 };
  const free = (p: { x: number; y: number }) => {
    const corners = [[1, 1], [width - 1, 1], [width - 1, height - 1], [1, height - 1]].map(([x, y]) => ({ x: p.x + x, y: p.y + y }));
    return (
      corners.every((c) => !room.shape || (pointInPolygon(c, room.shape.boundary) && !room.shape.holes.some((q) => pointInPolygon(c, q)))) &&
      others.every((o) => p.x + width <= o.x + 1 || o.x + o.width <= p.x + 1 || p.y + height <= o.y + 1 || o.y + o.height <= p.y + 1)
    );
  };
  const spots = [{ x: 0, y: 0 }, { x: right, y: 0 }, { x: right, y: low }, { x: 0, y: low }];
  const at = (kind === 'island' ? [middle, ...spots] : [...spots, middle]).find(free) ?? middle;
  return { kind, ...at, width, height };
}

/** Its edges on the room's, its corners' and the other keep-outs' lines, within `tol`; kept in the room's box. */
export function snap(k: KeepOut, room: Room, others: KeepOut[], tol: number): KeepOut {
  const v = room.shape ? [room.shape.boundary, ...room.shape.holes].flatMap((p) => p.vertices) : [{ x: 0, y: 0 }, { x: room.width, y: room.height }];
  const to = (at: number, size: number, lines: number[]) => {
    let best = at;
    let off = tol;
    for (const l of lines) {
      for (const c of [l, l - size]) {
        if (Math.abs(c - at) < off) {
          off = Math.abs(c - at);
          best = c;
        }
      }
    }
    return best;
  };
  return within(
    {
      ...k,
      x: to(k.x, k.width, [...v.map((p) => p.x), ...others.flatMap((o) => [o.x, o.x + o.width])]),
      y: to(k.y, k.height, [...v.map((p) => p.y), ...others.flatMap((o) => [o.y, o.y + o.height])]),
    },
    room
  );
}
