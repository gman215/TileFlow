import type { CutSpot, LayoutQuality } from '@tileflow/geometry';
import { formatWaste, formatWithUnit, type MeasurementSystem } from './measurements';

/**
 * 023 — the five steps, the hint line that follows them, and the plain words
 * for a layout's check. Pure: every number worded here comes from the engine
 * (`layoutQuality`, Constitution I).
 */
export type StepId = 1 | 2 | 3 | 4 | 5;
/** What the steps are about: one floor, a floor plan, a wall run, or a flight of stairs (042). */
export type SpaceKind = 'room' | 'plan' | 'walls' | 'stairs';

export const STEP_IDS: StepId[] = [1, 2, 3, 4, 5];

export function stepTitle(step: StepId, kind: SpaceKind): string {
  switch (step) {
    case 1:
      return 'What are you tiling?';
    case 2:
      return kind === 'stairs' ? 'The stairs' : kind === 'walls' ? 'The walls' : kind === 'plan' ? 'The floor plan' : 'The space';
    case 3:
      return 'The tile';
    case 4:
      return 'Where the tiles start';
    case 5:
      return 'Check & take it to the job';
  }
}

/** One word per step for the rail. */
export function stepShort(step: StepId, kind: SpaceKind): string {
  return ['What', kind === 'stairs' ? 'Stairs' : kind === 'walls' ? 'Walls' : kind === 'plan' ? 'Plan' : 'Space', 'Tile', 'Start', 'Check'][step - 1];
}

/** The one sentence at the top of a step: what to do here. */
export function stepDo(step: StepId, kind: SpaceKind, touch: boolean): string {
  switch (step) {
    case 1:
      return 'Pick what you are tiling — one room, several rooms, walls, stairs, or an example to change.';
    case 2:
      if (kind === 'stairs') return 'Set the width, how many risers, and the size of one step. Every step is the same.';
      if (kind === 'walls') return 'Set each wall’s width and height, and add any window, niche or valve.';
      if (kind === 'plan')
        return touch
          ? 'Tap Room and drag a rectangle to add a room; tap a wall to change it.'
          : 'Press R and drag a rectangle to add a room; click a wall to change it.';
      // 026 AC-5.1 — the sketch photo, and Walk the walls for an L, are named here.
      return touch
        ? 'Type the room size, or measure it from a photo of your sketch. For an L-shape tap Walk the walls; for an island or tub add a cut-out.'
        : 'Type the room size, or measure it from a photo of your sketch. For an L-shape walk the walls or draw it (D); for an island or tub add a cut-out (C).';
    case 3:
      return 'Pick the tile size, the grout joint and the pattern.';
    case 4:
      if (kind === 'stairs') return 'Pick what goes in the middle of each step. Each picture is one step of this flight, worked out tile by tile.';
      return kind === 'walls'
        ? 'Pick how the tiles line up along the walls and where the rows start. Each picture is these walls, worked out tile by tile.'
        : 'Pick where the first full tile goes. Each picture is this room, worked out tile by tile.';
    case 5:
      return 'Check the cuts, then print the set-out sheet or open Job mode for the saw.';
  }
}

/** The step as the hint line says it, short enough for a phone. */
export function stepLine(step: StepId, kind: SpaceKind, touch: boolean, shaped = false): string {
  const what = (() => {
    switch (step) {
      case 1:
        return 'pick what you are tiling';
      case 2:
        if (kind === 'stairs') return 'set the size of the steps';
        if (kind === 'walls') return 'set each wall’s size';
        if (kind === 'plan') return touch ? 'drag to add a room' : 'R and drag to add a room';
        // Once the outline is drawn, the next thing is a cut-out or the tile.
        if (shaped) return touch ? 'drag a corner or add a cut-out, then Next' : 'drag a corner · C adds a cut-out · then Next';
        return touch ? 'type the room size or draw its shape' : 'type the room size · D draws a shape · C adds a cut-out';
      case 3:
        return 'pick a tile size and pattern';
      case 4:
        return 'pick where the tiles start';
      case 5:
        return 'check the cuts, then print or open Job mode';
    }
  })();
  return `Step ${step} of 5 · ${stepTitle(step, kind)} — ${what}`;
}

/** The hint line's step lines all start this way; anything else is a tool hint. */
export const isStepLine = (text: string) => /^Step [1-5] of 5 · /.test(text);

export function nextLabel(step: StepId, kind: SpaceKind): string | null {
  return step < 5 ? `Next: ${stepTitle((step + 1) as StepId, kind)}` : null;
}

// ─── The check, in words ──────────────────────────────────────────────────────

/** A cut length as a tiler reads it: fractions of an inch, or cm. */
export function formatCut(mm: number, system: MeasurementSystem): string {
  return system === 'imperial'
    ? formatWithUnit(mm, { unit: 'inches', imperialFormat: 'fraction-inches' })
    : formatWithUnit(mm, { unit: 'cm', imperialFormat: 'decimal' });
}

/**
 * Where a cut falls, in words. In a floor plan the layout room lists free-
 * standing walls (islands) before the cut-outs the user drew, and the benches
 * (039), from number `until`, after them.
 */
export function spotText(spot: CutSpot, islands = 0, until = Infinity): string {
  if (spot.kind === 'cutout' && spot.index >= until) return 'the bench';
  if (spot.kind === 'cutout') return spot.index < islands ? 'a free-standing wall' : `cut-out ${spot.index - islands + 1}`;
  return spot.side ? `the ${spot.side} wall` : `wall W${spot.index + 1}`;
}

export type Tone = 'good' | 'warn' | 'bad';
export interface CheckRow {
  id: 'waste' | 'smallest' | 'thin' | 'centred';
  tone: Tone;
  text: string;
}

const WASTE_OK = 10;
const WASTE_HIGH = 20;

function joinSpots(spots: CutSpot[], islands: number, until?: number): string {
  const names = [...new Set(spots.map((s) => spotText(s, islands, until)))];
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

export function checkRows(q: LayoutQuality, system: MeasurementSystem, islands = 0, until?: number): CheckRow[] {
  const rows: CheckRow[] = [];
  rows.push({
    id: 'waste',
    tone: q.wastePct <= WASTE_OK ? 'good' : q.wastePct <= WASTE_HIGH ? 'warn' : 'bad',
    text: `Waste ${formatWaste(q.wastePct)} — ${
      q.wastePct <= WASTE_OK ? 'normal' : q.wastePct <= WASTE_HIGH ? 'on the high side' : 'high'
    }`,
  });
  rows.push(
    q.smallestCut
      ? {
          id: 'smallest',
          tone: q.thin.count > 0 ? 'warn' : 'good',
          text: `Smallest cut ${formatCut(q.smallestCut.mm, system)}, at ${spotText(q.smallestCut.at, islands, until)}${q.thin.count > 0 ? '' : ' — fine'}`,
        }
      : { id: 'smallest', tone: 'good', text: 'No cut tiles at all' }
  );
  rows.push(
    q.thin.count > 0
      ? {
          id: 'thin',
          tone: 'bad',
          text: `${q.thin.count} thin cut${q.thin.count === 1 ? '' : 's'} (under a third of a tile), as small as ${formatCut(q.thin.smallestMm, system)}, at ${joinSpots(q.thin.at, islands, until)}`,
        }
      : { id: 'thin', tone: 'good', text: 'No thin cuts' }
  );
  if (q.centred && q.sides) {
    const s = q.sides;
    const len = (mm: number | null) => (mm === null ? 'full tiles' : formatCut(mm, system));
    if (q.centred.x && q.centred.y) {
      rows.push({ id: 'centred', tone: 'good', text: 'Cuts match at opposite walls — the layout looks centred' });
    } else {
      const parts: string[] = [];
      if (!q.centred.x) parts.push(`left wall ${len(s.left)}, right wall ${len(s.right)}`);
      if (!q.centred.y) parts.push(`top wall ${len(s.top)}, bottom wall ${len(s.bottom)}`);
      const text = parts.join('; ');
      rows.push({ id: 'centred', tone: 'warn', text: `${text.charAt(0).toUpperCase()}${text.slice(1)} — looks off-centre` });
    }
  }
  return rows;
}

export function checkHeadline(q: LayoutQuality, islands = 0, until?: number): { tone: Tone; text: string } {
  if (q.thin.count > 0) return { tone: 'warn', text: `Worth a look: thin cuts at ${joinSpots(q.thin.at, islands, until)}` };
  if (q.centred && !(q.centred.x && q.centred.y)) return { tone: 'warn', text: 'Worth a look: the cuts don’t match at opposite walls' };
  if (q.wastePct > WASTE_HIGH) return { tone: 'warn', text: 'Worth a look: high waste' };
  return { tone: 'good', text: 'Good to go' };
}

/** The one line under a set-out card's picture. */
export function cardVerdict(q: LayoutQuality, system: MeasurementSystem, islands = 0, until?: number): { tone: Tone; text: string } {
  if (q.thin.count > 0) {
    return { tone: 'warn', text: `Thin cuts (${formatCut(q.thin.smallestMm, system)}) at ${spotText(q.thin.at[0], islands, until)}` };
  }
  if (!q.smallestCut) return { tone: 'good', text: 'No cut tiles' };
  return { tone: 'good', text: `Smallest cut ${formatCut(q.smallestCut.mm, system)} — fine` };
}
