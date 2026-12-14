/**
 * 016 — the numbers a shower floor and its movement joints are checked
 * against, as data. Sources and how firmly each is known are in
 * `.claude/specs/016-shower-floors/design.md` ("Rules and sources").
 */
import { MM_PER_FOOT, MM_PER_INCH } from '../types';

/** ¼ in per foot — IRC P2709 / IPC 417 minimum fall to the drain (2 %). */
export const DEFAULT_SHOWER_SLOPE = 0.25 / 12;
/** ½ in per foot — the same codes' maximum. A facet steeper than this is flagged. */
export const MAX_SHOWER_SLOPE = 0.5 / 12;
/** The range the slope field accepts: ⅛ to 1 in per foot. */
export const SLOPE_RANGE = { min: 0.125 / 12, max: 1 / 12 } as const;
/** Top of the curb at least this far above the drain (UPC; local codes). */
export const CURB_ABOVE_DRAIN_MIN = 2 * MM_PER_INCH;
/** Perimeter rise above which the bed is flagged as thick — a TileFlow default, editable. */
export const DEFAULT_MAX_RISE = 1.5 * MM_PER_INCH;
/** Allowable lippage for joints under ¼ in (ANSI A108.02). */
export const LIPPAGE_LIMIT = MM_PER_INCH / 32;
/** Large-format tile: any side this long or longer (ANSI A108.02). */
export const LARGE_FORMAT_SIDE = 15 * MM_PER_INCH;
/** Minimum mortar bed under the tile at the drain (ANSI A108.1A, as commonly quoted). */
export const MIN_BED = 0.75 * MM_PER_INCH;
/** A typical 60 lb bag of deck / sand-topping mix yields about ½ ft³ — an estimate. */
export const BAG_YIELD_MM3 = 0.5 * MM_PER_FOOT ** 3;
export const BAG_WEIGHT_LB = 60;
/** Default grate and channel sizes. */
export const DEFAULT_GRATE = 4 * MM_PER_INCH;
export const DEFAULT_CHANNEL_WIDTH = 2.5 * MM_PER_INCH;
export const DEFAULT_CURB_HEIGHT = 4 * MM_PER_INCH;

/** Where the tile is, for movement-joint spacing (TCNA EJ171). */
export type Exposure = 'interior' | 'wet' | 'exterior';

/**
 * EJ171 field-joint spacing each way. `range` is what EJ171 gives; the engine
 * lays the fewest equal bays no longer than `max`.
 */
export const EJ171: Record<Exposure, { label: string; range: [number, number]; max: number }> = {
  interior: { label: 'Interior', range: [20 * MM_PER_FOOT, 25 * MM_PER_FOOT], max: 25 * MM_PER_FOOT },
  wet: { label: 'Interior, wet or in direct sun', range: [8 * MM_PER_FOOT, 12 * MM_PER_FOOT], max: 12 * MM_PER_FOOT },
  exterior: { label: 'Exterior', range: [8 * MM_PER_FOOT, 12 * MM_PER_FOOT], max: 12 * MM_PER_FOOT },
};
