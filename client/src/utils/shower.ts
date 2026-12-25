import type { CurbLayout, CurbTile, PatternType, PlanShower, ShowerDrain, ShowerFloor, WallRef } from '@tileflow/geometry';
import { SLOPE_RANGE } from '@tileflow/geometry';
import type { MovementJoints, ShowerFlag, ShowerSlope, TileSuitability } from '@tileflow/geometry';
import { BAG_WEIGHT_LB, BAG_YIELD_MM3, EJ171 } from '@tileflow/geometry';
import { formatArea, formatImperialInchesFraction, formatWithUnit, tileDisplay, type MeasurementSystem } from './measurements';

/**
 * 016 — shower floor helpers for the client. Pure. Every number worded here
 * comes from the engine (`showerSlope`, `tileSuitability`, `movementJoints`).
 */

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const pt = (v: unknown): v is { x: number; y: number } =>
  !!v && typeof v === 'object' && num((v as { x: unknown }).x, -1e6, 1e6) && num((v as { y: unknown }).y, -1e6, 1e6);

/** A shower whose walls are `W`: an edge index, or a plan's wall reference. */
interface StoredShower<W> {
  drain: Extract<ShowerDrain, { kind: 'centre' }> | (Omit<Extract<ShowerDrain, { kind: 'linear' }>, 'wall'> & { wall: W });
  slope: number;
  curb: { wall: W; height: number } | null;
  maxRise?: number;
}

/** A stored shower is outside input: keep it only when well formed (else the floor is flat). */
export function validShower(raw: unknown): ShowerFloor | null {
  return shape(raw, (w) => (Number.isInteger(w) && num(w, 0, 499) ? (w as number) : undefined));
}

/** 031 — the same for a plan room's, whose walls are references. A lost wall (null) stays lost: it is not a curbless pan. */
export function validPlanShower(raw: unknown): PlanShower | null {
  return shape(raw, (w): WallRef | null | undefined => {
    if (w === null) return null;
    const r = w as { id?: unknown; near?: unknown } | undefined;
    return r && typeof r === 'object' && typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 40 && pt(r.near) ? { id: r.id, near: { x: r.near.x, y: r.near.y } } : undefined;
  });
}

const PATTERNS: Record<PatternType, true> = {
  grid: true, 'offset-1/2': true, 'offset-1/3': true, 'offset-1/4': true, herringbone: true, 'diagonal-45': true, basketweave: true,
  hexagon: true, checkerboard: true, chevron: true, windmill: true, versailles: true, 'random-plank': true,
};
/** 039 — a stored curb tile is outside input too: kept only when well formed. */
export function validCurbTile(raw: unknown): CurbTile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.on !== 'boolean' || !num(r.width, 1, 1000)) return null;
  const out: CurbTile = { on: r.on, width: r.width };
  if (num(r.length, 1, 1e5)) out.length = r.length;
  const t = r.tile as Record<string, unknown> | undefined;
  if (t && typeof t === 'object' && num(t.width, 1, 1e4) && num(t.height, 1, 1e4) && num(t.grout, 0, 100) && typeof t.pattern === 'string' && Object.hasOwn(PATTERNS, t.pattern))
    out.tile = { width: t.width, height: t.height, grout: t.grout, pattern: t.pattern as PatternType, ...(num(t.angle, -360, 360) ? { angle: t.angle } : {}), ...(num(t.seed, 0, 1e9) ? { seed: t.seed } : {}) };
  return out;
}

/** `wallOf` reads a wall; undefined for one that is malformed. */
function shape<W>(raw: unknown, wallOf: (w: unknown) => W | undefined): StoredShower<W> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const d = r.drain as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object') return null;
  if (!num(r.slope, SLOPE_RANGE.min - 1e-9, SLOPE_RANGE.max + 1e-9)) return null;
  let drain: StoredShower<W>['drain'];
  if (d.kind === 'centre' && pt(d.at) && num(d.size, 10, 1000)) {
    const setOut = d.setOut === 'tile' || d.setOut === 'joint' ? d.setOut : 'free';
    drain = { kind: 'centre', at: { x: d.at.x, y: d.at.y }, size: d.size, setOut };
  } else if (d.kind === 'linear' && wallOf(d.wall) !== undefined && num(d.offset, 0, 1e5) && num(d.length, 10, 1e5) && num(d.width, 10, 1000)) {
    drain = { kind: 'linear', wall: wallOf(d.wall) as W, offset: d.offset, length: d.length, width: d.width };
  } else return null;
  const c = r.curb as Record<string, unknown> | null | undefined;
  const curb = c && typeof c === 'object' && wallOf(c.wall) !== undefined && num(c.height, 0, 1000) ? { wall: wallOf(c.wall) as W, height: c.height } : null;
  const out: StoredShower<W> = { drain, slope: r.slope as number, curb };
  if (num(r.maxRise, 1, 1000)) out.maxRise = r.maxRise;
  return out;
}

// ─── Words ────────────────────────────────────────────────────────────────────


export type ShowerTone = 'good' | 'warn' | 'bad';

/** A small height: 5/8 in, or 16 mm. */
export function riseText(mm: number, system: MeasurementSystem): string {
  return system === 'imperial' ? formatImperialInchesFraction(mm / 25.4) : `${Math.round(mm)} mm`;
}

/** A length along the floor: 2 ft 6 in, or 0.76 m. */
export function lengthText(mm: number, system: MeasurementSystem): string {
  if (system === 'metric') return `${(mm / 1000).toFixed(2)} m`;
  const inches = mm / 25.4;
  const ft = Math.floor((inches + 1 / 32) / 12);
  // 95.9999 in is 8 ft, not 8 ft −0 in.
  const rest = formatImperialInchesFraction(Math.max(0, inches - ft * 12));
  return ft > 0 ? `${ft} ft${rest === '0 in' ? '' : ` ${rest}`}` : rest;
}

/** A fall: 1/4 in per ft, or 2.1 %. */
export function slopeText(slope: number, system: MeasurementSystem): string {
  if (system === 'metric') return `${(slope * 100).toFixed(1)} %`;
  return `${formatImperialInchesFraction(slope * 12)} per ft`;
}

/** How walls are named: true for a rectangle's sides, false for W1… by edge, or a plan's own names (031). */
export type WallNames = boolean | ((edge: number) => string);

/** A wall by name: the four sides of a rectangle, W1… for a drawn outline (the canvas labels). */
export function wallName(i: number, rect: WallNames): string {
  if (typeof rect === 'function') return rect(i);
  return rect ? `the ${['top', 'right', 'bottom', 'left'][i] ?? `W${i + 1}`} wall` : `wall W${i + 1}`;
}

export function flagText(f: ShowerFlag, system: MeasurementSystem, rect: WallNames): { tone: ShowerTone; text: string } {
  switch (f.kind) {
    case 'steep':
      return { tone: 'warn', text: `Steep toward ${wallName(f.wall, rect)}: ${slopeText(f.slope, system)}, over the ${slopeText(f.max, system)} codes allow. Move the drain away from that wall.` };
    case 'rise':
      return { tone: 'warn', text: `The floor rises ${riseText(f.rise, system)} at the walls, over your ${riseText(f.limit, system)} limit. A thick bed: consider a linear drain or a second drain.` };
    case 'curb-low':
      return { tone: 'bad', text: `The curb top is only ${riseText(f.aboveDrain, system)} above the drain; codes want at least ${riseText(f.min, system)}. Raise the curb.` };
    case 'curbless':
      return { tone: 'good', text: `Curbless: recess the subfloor ${riseText(f.recess, system)} at the entry so the floor meets the room level.` };
    case 'outside':
      return { tone: 'bad', text: 'The drain is outside the floor. Drag it back in, or tap Centre the drain.' };
    case 'not-star':
      return { tone: 'bad', text: 'From here the drain cannot slope to every wall: this shape needs a linear drain (or the drain moved into the open part).' };
    case 'holes':
      return { tone: 'warn', text: `The slope ignores ${f.count === 1 ? 'the cut-out' : `${f.count} cut-outs`} on this floor (a bench or seat is not sloped here).` };
    case 'bad-wall':
      return { tone: 'bad', text: `The ${f.what === 'curb' ? 'curb' : 'linear drain'} names a wall this floor no longer has. Pick its wall again.` };
  }
}

/** Common mosaic sizes, largest first: what the advice names (it must follow the slope per the engine). */
const MOSAICS_IN = [3, 2, 1.5, 1];
const MOSAICS_MM = [75, 50, 25];

/** The largest common mosaic that follows this slope uncut, or null when none does (then: a linear drain). */
export function followSize(maxFollowing: number, system: MeasurementSystem): string | null {
  if (system === 'metric') {
    const mm = MOSAICS_MM.find((m) => m <= maxFollowing + 1e-6);
    return mm ? `${mm} × ${mm} mm` : null;
  }
  const inch = MOSAICS_IN.find((i) => i * 25.4 <= maxFollowing + 1e-6);
  return inch ? `${inch} × ${inch} in` : null;
}

export function suitabilityText(s: TileSuitability, system: MeasurementSystem): { tone: ShowerTone; text: string } {
  const size = followSize(s.maxFollowing, system);
  const instead = size ? `a ${size} mosaic (or smaller) follows this slope uncut, or use a linear drain so the floor is one plane` : 'at this slope even a 1 in mosaic would lip — use a linear drain so the floor is one plane';
  switch (s.fit) {
    case 'planar':
      return { tone: 'good', text: s.largeFormat ? 'Linear drain: the floor is one flat plane, so large tiles lie flat — no cuts on slope lines.' : 'Linear drain: the floor is flat planes — no cuts on slope lines.' };
    case 'mosaic':
      return { tone: 'good', text: `Small enough to follow the four-way slope (it rocks ${riseText(s.step, system)} at most, within the ${system === 'imperial' ? '1/32 in' : '0.8 mm'} lippage allowance) — no cuts on the slope lines.` };
    case 'cut':
      return { tone: 'warn', text: `Too big to bend over the slope lines (it would stand ${riseText(s.step, system)} proud). Cut each tile on the lines from the drain to the corners — or: ${instead}.` };
    case 'large':
      return { tone: 'bad', text: `Large-format tile on a four-way slope: it would stand ${riseText(s.step, system)} proud and lip at the slope lines. Instead, ${instead}.` };
  }
}

/** Dry-pack mortar: volume and 60 lb bags (an estimate from a typical ½ ft³ yield). */
export function mortarText(volumeMM3: number, system: MeasurementSystem): { bags: number; text: string } {
  const bags = Math.max(1, Math.ceil(volumeMM3 / BAG_YIELD_MM3));
  const vol = system === 'imperial' ? `${(volumeMM3 / 304.8 ** 3).toFixed(1)} ft³` : `${(volumeMM3 / 1e9 * 1000).toFixed(0)} L`;
  return { bags, text: `${vol} of deck mud — about ${bags} × ${BAG_WEIGHT_LB} lb bag${bags === 1 ? '' : 's'}` };
}

/** The movement-joint note (AC-4.3). */
export function jointsNote(j: MovementJoints, system: MeasurementSystem): string {
  const rule = EJ171[j.exposure];
  const range = `${Math.round(rule.range[0] / 304.8)}–${Math.round(rule.range[1] / 304.8)} ft`;
  const perimeter = 'Leave a perimeter joint at every wall and change of plane, filled with sealant, not grout.';
  if (j.field.length === 0) return `${rule.label}: EJ171 calls for field joints every ${range} each way — this floor is smaller, so none are needed. ${perimeter}`;
  const through = j.field.filter((f) => f.throughTiles).length;
  return (
    `${rule.label}: EJ171 field joints every ${range} each way — here ${j.bays.x} × ${j.bays.y} bays, about ${lengthText(j.spacing.x, system)} × ${lengthText(j.spacing.y, system)}, ` +
    `on grout lines${through ? ` (${through} line${through === 1 ? '' : 's'} cannot follow a grout line in this pattern and cross tiles — saw-cut those)` : ''}. ` +
    `${perimeter} ${lengthText(j.length.field + j.length.perimeter, system)} of joint in all.`
  );
}

export interface ShowerRow {
  id: 'rise' | 'slope' | 'curb' | 'tile' | 'cuts' | 'flag';
  tone: ShowerTone;
  text: string;
}

/** 023-style rows for step 5 (AC-5.3). */
export function showerCheckRows(
  slope: ShowerSlope,
  suit: TileSuitability | null,
  split: { foldTiles: number; drainTiles: number } | null,
  system: MeasurementSystem,
  rect: WallNames
): ShowerRow[] {
  const rows: ShowerRow[] = [];
  if (slope.ok) {
    rows.push({
      id: 'rise',
      tone: 'good',
      text: `Floor rises ${riseText(slope.rise, system)} from the drain to the walls, at ${slopeText(slope.minSlope, system)}${slope.maxSlope > slope.minSlope + 1e-9 ? ` to ${slopeText(slope.maxSlope, system)}` : ''}`,
    });
    if (slope.curb) rows.push({ id: 'curb', tone: slope.flags.some((f) => f.kind === 'curb-low') ? 'bad' : 'good', text: `Curb top ${riseText(slope.curb.aboveDrain, system)} above the drain` });
  }
  for (const f of slope.flags) {
    if (f.kind === 'curb-low') continue;
    const t = flagText(f, system, rect);
    rows.push({ id: 'flag', ...t });
  }
  if (suit) rows.push({ id: 'tile', ...suitabilityText(suit, system) });
  if (split && (split.foldTiles > 0 || split.drainTiles > 0)) {
    const parts = [split.foldTiles > 0 ? `${split.foldTiles} cut along the slope lines` : '', split.drainTiles > 0 ? `${split.drainTiles} round the drain` : ''].filter(Boolean);
    rows.push({ id: 'cuts', tone: 'good', text: `Shower cuts: ${parts.join(', ')} — lettered in the cut list` });
  }
  return rows;
}

/** 039 — "5 ft long, 4 in high, 5 in wide: 12 tiles in 15 pieces, 5.4 ft²." */
export function curbText(c: CurbLayout, system: MeasurementSystem): string {
  const f = (mm: number) => formatWithUnit(mm, tileDisplay(system));
  const tiles = c.result.fullTileCount + c.result.cutTileCount;
  const pieces = c.result.fullTileCount + c.pieces;
  return `${lengthText(c.length, system)} long, ${f(c.height)} high, ${f(c.width)} wide; top and both faces: ${tiles} tiles${pieces !== tiles ? ` in ${pieces} pieces` : ''}, ${formatArea(c.result.roomArea, system)}.`;
}

/** 016 AC-5.5 — what a shower adds to the order: the drain, the mortar, and sealant for the joints. */
export function showerOrderText(slope: ShowerSlope, joints: MovementJoints | null, system: MeasurementSystem): string {
  const parts: string[] = [];
  if ('at' in slope.drain) parts.push('1 centre drain');
  else parts.push(`linear drain, ${lengthText(Math.hypot(slope.drain.line[1].x - slope.drain.line[0].x, slope.drain.line[1].y - slope.drain.line[0].y), system)}`);
  const m = mortarText(slope.volume, system);
  parts.push(`${m.bags} × ${BAG_WEIGHT_LB} lb deck mud`);
  if (joints) parts.push(`${lengthText(joints.length.field + joints.length.perimeter, system)} of joint sealant`);
  return parts.join(' · ');
}
