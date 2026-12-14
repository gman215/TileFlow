import type { ShowerFloor } from '@tileflow/geometry';
import { SLOPE_RANGE } from '@tileflow/geometry';

/**
 * 016 — shower floor helpers for the client. Pure. Every number worded here
 * comes from the engine (`showerSlope`, `tileSuitability`, `movementJoints`).
 */

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const pt = (v: unknown): v is { x: number; y: number } =>
  !!v && typeof v === 'object' && num((v as { x: unknown }).x, -1e6, 1e6) && num((v as { y: unknown }).y, -1e6, 1e6);

/** A stored shower is outside input: keep it only when well formed (else the floor is flat). */
export function validShower(raw: unknown): ShowerFloor | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const d = r.drain as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object') return null;
  if (!num(r.slope, SLOPE_RANGE.min - 1e-9, SLOPE_RANGE.max + 1e-9)) return null;
  let drain: ShowerFloor['drain'];
  if (d.kind === 'centre' && pt(d.at) && num(d.size, 10, 1000)) {
    const setOut = d.setOut === 'tile' || d.setOut === 'joint' ? d.setOut : 'free';
    drain = { kind: 'centre', at: { x: d.at.x, y: d.at.y }, size: d.size, setOut };
  } else if (d.kind === 'linear' && Number.isInteger(d.wall) && num(d.wall, 0, 499) && num(d.offset, 0, 1e5) && num(d.length, 10, 1e5) && num(d.width, 10, 1000)) {
    drain = { kind: 'linear', wall: d.wall as number, offset: d.offset as number, length: d.length as number, width: d.width as number };
  } else return null;
  const c = r.curb as Record<string, unknown> | null | undefined;
  const curb = c && typeof c === 'object' && Number.isInteger(c.wall) && num(c.wall, 0, 499) && num(c.height, 0, 1000) ? { wall: c.wall as number, height: c.height as number } : null;
  const out: ShowerFloor = { drain, slope: r.slope as number, curb };
  if (num(r.maxRise, 1, 1000)) out.maxRise = r.maxRise;
  return out;
}
