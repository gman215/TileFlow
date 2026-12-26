import type { RunLayout, RunOption, RunQuality, RunSpot, RunVariant, TileConfig, WallFeatureKind, WallRun, WasteCause } from '@tileflow/geometry';
import { MM_PER_INCH, runQuality } from '@tileflow/geometry';
import { formatWaste, type MeasurementSystem } from './measurements';
import { formatCut, type Tone } from './guide';

/**
 * 025 — a wall run's check in plain words. Pure: every number worded here is
 * the engine's (`runQuality`, Constitution I); this file only picks words and
 * formats lengths in the user's units.
 */

const FEATURE_WORD: Record<WallFeatureKind | 'bench', string> = {
  niche: 'niche',
  valve: 'valve',
  window: 'window',
  outlet: 'outlet',
  'cut-out': 'cut-out',
  bench: 'bench',
};

const wall = (panel: number) => `wall ${panel + 1}`;

/** Where a cut falls, as a tiler says it: "the corner between walls 1 and 2", "round the niche on wall 2". */
export function spotWords(s: RunSpot): string {
  switch (s.kind) {
    case 'top':
      return `the top of ${wall(s.panel)}`;
    case 'bottom':
      return `the bottom of ${wall(s.panel)}`;
    case 'corner':
      return `the ${s.type === 'outside' ? 'outside ' : ''}corner between walls ${s.corner + 1} and ${s.corner + 2}`;
    case 'end':
      return `the ${s.side} end of ${wall(s.panel)}`;
    case 'feature':
      return `round the ${FEATURE_WORD[s.feature]} on ${wall(s.panel)}`;
    case 'band':
      return `the band on ${wall(s.panel)}`;
    case 'field':
      return `the middle of ${wall(s.panel)}`;
  }
}

/** "at X", "round Y" — a spot after a figure. */
const atSpot = (s: RunSpot) => (s.kind === 'feature' ? spotWords(s) : `at ${spotWords(s)}`);

function joinWords(words: string[], max = 2): string {
  const names = [...new Set(words)];
  if (names.length <= max) return names.join(' and ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

function joinSpots(spots: RunSpot[], more = true): string {
  // "at the corner … and round the niche …": each spot keeps its own preposition.
  const words = [...new Set(spots.map(atSpot))];
  return joinWords(more ? words : words.slice(0, 2));
}

/** "walls 1 and 3", "wall 2" */
function wallsList(panels: number[]): string {
  const n = [...new Set(panels)].sort((a, b) => a - b).map((p) => p + 1);
  if (n.length === 1) return `wall ${n[0]}`;
  return `walls ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** 1.4977 → "1½", 2.98 → "about 3": tiles across a wall, to the nearest quarter. */
export function tilesText(x: number): string {
  const q = Math.round(x * 4) / 4;
  const whole = Math.floor(q);
  const frac = ['', '¼', '½', '¾'][Math.round((q - whole) * 4)];
  const text = `${whole > 0 ? whole : ''}${frac}` || '0';
  return Math.abs(x - q) < 0.03 ? text : `about ${text}`;
}

/** A length in whole display units for a wall or a tile: "36 in", "90 cm". */
export function sizeText(mm: number, system: MeasurementSystem): string {
  return formatCut(mm, system);
}

/** "a 96 in wall", "an 18 in wall", "an 80 cm wall" — the article as the number is read. */
export function aOrAn(text: string): string {
  return /^(8|11(?!\d)|18(?!\d))/.test(text) ? `an ${text}` : `a ${text}`;
}

/** The sentence that says why a cause wastes tile, long (the check) or short (the stats card). */
function causeText(c: WasteCause, tile: TileConfig, system: MeasurementSystem, short: boolean): string {
  const f = (mm: number) => sizeText(mm, system);
  switch (c.kind) {
    case 'sides': {
      // Group walls of one width: "walls 1 and 3 are 36 in, 1½ tiles of 24 in".
      const groups = new Map<number, { panels: number[]; width: number; across: number }>();
      for (const w of c.walls) {
        const key = Math.round(w.width);
        const g = groups.get(key) ?? { panels: [], width: w.width, across: w.tilesAcross };
        g.panels.push(w.panel);
        groups.set(key, g);
      }
      const parts = [...groups.values()].map((g, i) => {
        const are = g.panels.length > 1 ? 'are' : 'is';
        const tiles = `${tilesText(g.across)} tile${g.across > 1.1 ? 's' : ''}${i === 0 ? ` of ${f(c.tileWidth)}` : ''}`;
        return short ? `${f(g.width)} is ${tiles}` : `${wallsList(g.panels)} ${are} ${f(g.width)} wide, ${tiles}`;
      });
      const wholeTiles = c.walls.every((w) => Math.abs(w.tilesAcross - Math.round(w.tilesAcross)) < 0.05);
      const offset = tile.pattern.startsWith('offset');
      if (short) {
        return `the row ends — ${parts.join(', ')}`;
      }
      const why = wholeTiles && offset ? ', and the offset moves the cut along every row' : ', so the rows end in cut tiles';
      const restart = c.restart ? ' The pattern restarts at the corners, so each wall starts and ends with a cut.' : '';
      return `cut off at the ends of the rows: ${parts.join('; ')}${why}.${restart}`;
    }
    case 'rows': {
      const rows =
        c.top !== null && c.bottom !== null && Math.abs(c.top - c.bottom) < 1
          ? `${f(c.top)} rows at the top and bottom`
          : [c.top !== null ? `a ${f(c.top)} row at the top` : null, c.bottom !== null ? `a ${f(c.bottom)} row at the bottom` : null]
              .filter(Boolean)
              .join(' and ');
      if (short) return `${rows} of ${aOrAn(f(c.wallHeight))} wall`;
      const by = c.ledger ? 'the ledger leaves' : `${aOrAn(f(c.tileHeight))} tile on ${aOrAn(f(c.wallHeight))} wall leaves`;
      return `in the cut rows: ${by} ${rows}, each a row of part tiles.`;
    }
    case 'features': {
      const names = joinWords(c.features.map((x) => `the ${FEATURE_WORD[x.kind]}`));
      return short ? `cutting round ${names}` : `cutting round ${names}.`;
    }
    case 'slope':
      return short ? 'the tiles cut to the slope' : 'the tiles cut to the slope, which no set-out avoids.';
    case 'band': {
      const to = c.lineUp !== undefined ? ` (${f(c.lineUp)} up leaves the course below it whole)` : '';
      return short ? `the tiles cut to meet the band${to}` : `the tiles cut to meet the band${to}.`;
    }
  }
}

/** Why the waste: "Most of the waste is cut off at the ends of the rows: …". Null when nothing is cut. */
export function wasteReason(q: RunQuality, tile: TileConfig, system: MeasurementSystem): string | null {
  const [first, second] = q.waste.causes;
  if (!first) return null;
  let text = `Most of the waste is ${causeText(first, tile, system, false)}`;
  if (second) {
    const more = causeText(second, tile, system, true);
    text += ` Also ${more}.`;
  }
  return text;
}

/** The stats card's line for a laid run: the reason when the waste is over 10 %, else null. */
export function runWhyLine(run: WallRun, layout: RunLayout | undefined, system: MeasurementSystem): string | null {
  if (!layout || layout.runId !== run.id || layout.total.wastePercentage <= RUN_WASTE_OK) return null;
  return wasteReasonShort(runQuality(run, layout), run.tileConfig, system);
}

/** The stats card's one line. */
export function wasteReasonShort(q: RunQuality, tile: TileConfig, system: MeasurementSystem): string | null {
  const first = q.waste.causes[0];
  return first ? `Most waste: ${causeText(first, tile, system, true)}` : null;
}

export const RUN_WASTE_OK = 10;
const RUN_WASTE_HIGH = 20;

export type RunRowId = 'waste' | 'smallest' | 'thin' | 'rows' | 'corners' | 'niche';
export interface RunCheckRow {
  id: RunRowId;
  tone: Tone;
  text: string;
  /** A second line: the waste's reason */
  detail?: string;
}

export function runRows(q: RunQuality, tile: TileConfig, system: MeasurementSystem, panels: number): RunCheckRow[] {
  const f = (mm: number) => formatCut(mm, system);
  const rows: RunCheckRow[] = [];
  const reason = q.wastePct > RUN_WASTE_OK ? wasteReason(q, tile, system) : null;
  rows.push({
    id: 'waste',
    tone: q.wastePct <= RUN_WASTE_OK ? 'good' : q.wastePct <= RUN_WASTE_HIGH ? 'warn' : 'bad',
    text: `Waste ${formatWaste(q.wastePct)} — ${q.wastePct <= RUN_WASTE_OK ? 'normal' : q.wastePct <= RUN_WASTE_HIGH ? 'on the high side' : 'high'}`,
    ...(reason ? { detail: reason } : {}),
  });
  rows.push(
    q.smallestCut
      ? {
          id: 'smallest',
          tone: q.thin.count > 0 ? 'warn' : 'good',
          text: `Smallest cut ${f(q.smallestCut.mm)}, ${atSpot(q.smallestCut.at)}${q.thin.count > 0 ? '' : ' — fine'}`,
        }
      : { id: 'smallest', tone: 'good', text: q.slope?.count ? 'The only cuts are along the slope' : 'No cut tiles at all' }
  );
  rows.push(
    q.thin.count > 0
      ? {
          id: 'thin',
          tone: 'bad',
          text: `${q.thin.count} thin cut${q.thin.count === 1 ? '' : 's'} (under a third of a tile), as small as ${f(q.thin.smallestMm)}, ${joinSpots(q.thin.at)}`,
        }
      : { id: 'thin', tone: 'good', text: 'No thin cuts' }
  );
  if (q.rows) {
    const { top, bottom, tileHeight } = q.rows;
    const thin = Boolean(top?.thin || bottom?.thin);
    let text: string;
    if (q.rows.noTop) text = bottom ? `Bottom row ${f(bottom.mm)} (of ${f(tileHeight)})${thin ? ' — a thin row' : ''}` : 'Full tiles at the bottom';
    else if (!top && !bottom) text = 'Full tiles at the top and the bottom';
    else {
      const t = top ? `top row ${f(top.mm)}` : 'full tiles at the top';
      const b = bottom ? `bottom row ${f(bottom.mm)}` : 'full tiles at the bottom';
      text = `${t.charAt(0).toUpperCase()}${t.slice(1)}, ${b} (of ${f(tileHeight)})${thin ? ' — a thin row' : ''}`;
    }
    rows.push({ id: 'rows', tone: thin ? 'warn' : 'good', text });
  }
  if (panels > 1) {
    const thinCorners = q.corners.filter((c) => c.thin);
    rows.push(
      thinCorners.length
        ? {
            id: 'corners',
            tone: 'warn',
            text: `Thin cuts at ${joinWords(
              thinCorners.map((c) => {
                const mm = Math.min(...[c.left, c.right].filter((v): v is number => v !== null));
                return `the ${c.type === 'outside' ? 'outside ' : ''}corner between walls ${c.index + 1} and ${c.index + 2} (${f(mm)})`;
              })
            )}`,
          }
        : { id: 'corners', tone: 'good', text: 'No thin cuts at the corners' }
    );
  }
  for (const w of q.warnings) {
    if (w.kind !== 'niche-off-joint') continue;
    rows.push({ id: 'niche', tone: 'warn', text: 'The niche is just off the grout lines — its edges would leave slivers' });
    break;
  }
  return rows;
}

export function runHeadline(q: RunQuality, tile: TileConfig, system: MeasurementSystem): { tone: Tone; text: string } {
  if (q.thin.count > 0) return { tone: 'warn', text: `Worth a look: thin cuts ${joinSpots(q.thin.at, false)}` };
  if (q.rows && (q.rows.top?.thin || q.rows.bottom?.thin))
    return { tone: 'warn', text: `Worth a look: a thin row at the ${q.rows.top?.thin ? 'top' : 'bottom'}` };
  if (q.warnings.some((w) => w.kind === 'niche-off-joint')) return { tone: 'warn', text: 'Worth a look: the niche is just off the grout lines' };
  if (q.wastePct > RUN_WASTE_HIGH) {
    const why = wasteReasonShort(q, tile, system);
    return { tone: 'warn', text: `Worth a look: high waste${why ? ` — ${why.replace(/^Most waste: /, '')}` : ''}` };
  }
  return { tone: 'good', text: 'Good to go' };
}

// ─── Cards and fixes ──────────────────────────────────────────────────────────

/** A card's or a fix's label and its one-line why. `tile`: the run's tile now (for the turn's wording). */
export function runCardText(v: RunVariant, tile: TileConfig, system: MeasurementSystem): { label: string; why: string } {
  switch (v.kind) {
    case 'centre-tile':
      return { label: 'Centred on the run', why: 'A whole tile in the middle of the run; the pattern wraps round the corners.' };
    case 'centre-joint':
      return { label: 'Joint down the middle', why: 'A grout line through the middle of the run; equal cuts at both ends.' };
    case 'best':
      return { label: 'Engine’s best fit', why: 'The engine slides the tiles to balance waste against small cuts.' };
    case 'best-each':
      return { label: 'Best fit on each wall', why: 'Each wall set out on its own: the pattern restarts at the corners.' };
    case 'feature': {
      const k = v.feature ? FEATURE_WORD[v.feature.kind] : 'feature';
      return {
        label: `Centred on the ${k}${v.feature ? ` (wall ${v.feature.panel + 1})` : ''}`,
        why: `A whole tile centred on the ${k}, where the eye goes first.`,
      };
    }
    case 'rows-auto':
      return { label: 'Rows from the set-out', why: 'No ledger: the rows follow the choice above.' };
    case 'ledger-floor':
      return { label: 'Full tiles from the floor', why: 'A ledger at the floor: whole tiles at the bottom, the cut row at the top.' };
    case 'ledger-top':
      return { label: 'Full row at the top', why: 'A ledger set so the top row is whole; the cut row goes to the bottom.' };
    case 'ledger-even':
      return { label: 'Even rows top and bottom', why: 'A ledger set so the top and bottom rows are cut the same.' };
    case 'continuity':
      return v.change.continuity === 'restart'
        ? { label: 'Restart at the corners', why: 'Each wall set out again on its own centre.' }
        : { label: 'Wrap round the corners', why: 'The joints carry on round the corners.' };
    case 'turn': {
      const upright = (v.change.tile?.height ?? 0) > (v.change.tile?.width ?? 0);
      return { label: upright ? 'Lay the tile upright' : 'Lay the tile flat', why: `The ${formatCut(tile.width, system)} × ${formatCut(tile.height, system)} tile turned a quarter.` };
    }
    case 'grout':
      return { label: `${formatCut(v.change.tile?.grout ?? 0, system)} grout joints`, why: 'A different joint width moves where the cuts fall.' };
  }
}

/** A fix's result, from its layout: "Waste 29.0 % · smallest cut 5 7/8 in · no thin cuts". */
export function runFixResult(o: RunOption, system: MeasurementSystem): string {
  const q = o.quality;
  const parts = [`Waste ${formatWaste(q.wastePct)}`];
  if (q.smallestCut) parts.push(`smallest cut ${formatCut(q.smallestCut.mm, system)}`);
  parts.push(q.thin.count === 0 ? 'no thin cuts' : `${q.thin.count} thin cut${q.thin.count === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

/** Usual grout joints to try: 1/16, 1/8, 3/16 in, or 2, 3, 5 mm. */
export function usualGrouts(system: MeasurementSystem): number[] {
  return system === 'imperial' ? [1 / 16, 1 / 8, 3 / 16].map((i) => i * MM_PER_INCH) : [2, 3, 5];
}
