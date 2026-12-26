/**
 * 017 R6 — what a single room saves beyond the TileConfig table's columns: the
 * border, the rug, the chevron's angle and the random plank's shuffle. A stored
 * value is still outside input, so it is checked here on load; anything
 * malformed is dropped (the room opens without it) rather than trusted.
 */
import { parseBaseboard } from '../store/baseboard';
import { parseHeat } from '../store/heat';
import type { BandSpec, Baseboard, BorderSpec, HeatSpec, InlaySpec, PatternType, RoomMix, StairFlight, TileConfig } from '@tileflow/geometry';

export interface MixPayload extends RoomMix {
  angle?: number;
  seed?: number;
  /** 041 — the single room's tile baseboard */
  baseboard?: Baseboard;
  /** 044 — the heating under the single room's floor */
  heat?: HeatSpec;
  /** 042 — the job's stairs: the one part of this that a plan has too */
  stairs?: StairFlight[];
}

const PATTERNS: PatternType[] = [
  'grid', 'offset-1/2', 'offset-1/3', 'herringbone', 'diagonal-45', 'offset-1/4', 'basketweave',
  'checkerboard', 'hexagon', 'chevron', 'windmill', 'versailles', 'random-plank',
];

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const pos = (v: unknown, hi: number): v is number => num(v, 1e-6, hi);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function band(v: unknown): BandSpec | null {
  if (!obj(v)) return null;
  if (!pos(v.width, 2000) || !pos(v.height, 2000)) return null;
  if (!(Number.isInteger(v.rows) && num(v.rows, 1, 4))) return null;
  if (v.corners !== 'mitre' && v.corners !== 'butt') return null;
  return { width: v.width, height: v.height, rows: v.rows as number, corners: v.corners };
}

function options(v: Record<string, unknown>): { angle?: number; seed?: number } {
  return {
    ...(num(v.angle, 20, 70) ? { angle: v.angle } : {}),
    ...(Number.isInteger(v.seed) && num(v.seed, 0, 1_000_000) ? { seed: v.seed as number } : {}),
  };
}

/** 042 — a whole saved tile, or null. */
export function validTile(t: unknown): TileConfig | null {
  if (!obj(t) || !pos(t.width, 10000) || !pos(t.height, 10000) || !num(t.grout, 0, 100) || !PATTERNS.includes(t.pattern as PatternType)) return null;
  return { width: t.width, height: t.height, grout: t.grout, pattern: t.pattern as PatternType, ...options(t) };
}

/** A saved mix, checked; null for none or nothing usable. `reach`: how far from 0,0 a rug may be (a plan is larger than a room). */
export function parseMix(raw: unknown, reach = 100000): MixPayload | null {
  if (!obj(raw)) return null;
  const out: MixPayload = { ...options(raw) };
  const b = band(raw.border);
  if (b && obj(raw.border) && num(raw.border.inset, 0, 100000)) out.border = { ...b, inset: raw.border.inset } as BorderSpec;
  const i = raw.inlay;
  if (obj(i) && obj(i.tile) && num(i.x, -reach, reach) && num(i.y, -reach, reach) && pos(i.width, 100000) && pos(i.height, 100000)) {
    const t = i.tile;
    if (pos(t.width, 10000) && pos(t.height, 10000) && PATTERNS.includes(t.pattern as PatternType) && (i.alignment === 'center-tile' || i.alignment === 'center-grout')) {
      const frame = i.frame === undefined ? null : band(i.frame);
      out.inlay = {
        x: i.x,
        y: i.y,
        width: i.width,
        height: i.height,
        tile: { width: t.width, height: t.height, pattern: t.pattern as PatternType, ...options(t) },
        alignment: i.alignment,
        ...(frame ? { frame } : {}),
      } as InlaySpec;
    }
  }
  const base = parseBaseboard(raw.baseboard, false);
  if (base) out.baseboard = base;
  const heat = parseHeat(raw.heat);
  if (heat) out.heat = heat;
  return Object.keys(out).length ? out : null;
}

/** The single room's mix to save; null when there is nothing beyond the TileConfig columns. */
export function mixPayload(tile: Pick<TileConfig, 'angle' | 'seed'>, mix: RoomMix | null, baseboard: Baseboard | null = null, heat: HeatSpec | null = null): MixPayload | null {
  const out: MixPayload = {
    ...(tile.angle !== undefined ? { angle: tile.angle } : {}),
    ...(tile.seed !== undefined ? { seed: tile.seed } : {}),
    ...(mix?.border ? { border: mix.border } : {}),
    ...(mix?.inlay ? { inlay: mix.inlay } : {}),
    ...(baseboard ? { baseboard } : {}),
    ...(heat ? { heat } : {}),
  };
  return Object.keys(out).length ? out : null;
}
