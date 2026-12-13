import { z } from 'zod';
import { outlineFromRuns, type RunDir, type RunsOutline, type RoomShape } from '@tileflow/geometry';
import { parseDisplayToMM, type MeasurementSystem } from './measurements';

/**
 * 026 — the sketch-photo confirm screen, as pure functions.
 *
 * The model transcribes a sketch: which way each wall goes and the size
 * written on it, as written. Everything numeric happens here and in the
 * engine: the label is parsed by the app's own length parser (D3), the walls
 * are solved and checked by `outlineFromRuns` (D2), and the user confirms
 * every field before anything is applied (Constitution I, II).
 */

/** Room lengths outside this are a misread, not a room (100 m is the save limit). */
const MIN_MM = 100;
const MAX_MM = 100_000;

export type AssumedUnit = 'feet' | 'metres' | 'millimetres';

export interface WrittenLength {
  mm: number | null;
  /** The label had no unit, so one was assumed by rule — worth a look. */
  assumed: AssumedUnit | null;
}

const inRange = (mm: number | null): number | null =>
  mm !== null && Number.isFinite(mm) && mm >= MIN_MM && mm <= MAX_MM ? mm : null;

/**
 * Read a size the way it is written on a sketch by hand: `12'6"`, `12' - 6 1/2"`,
 * `12-6`, `12′ 6″`, `3.6m`, `3,6 m`, `360 cm`, `3600`. Normalised to what
 * `parseDisplayToMM` already reads rather than parsed a second way. A bare
 * number takes a unit by rule and says so: feet on an imperial job; on a
 * metric one millimetres when it is a whole number of 100 or more, metres when
 * it has a decimal point or is under 30, and nothing in between.
 */
export function parseWrittenLength(label: string | null | undefined, system: MeasurementSystem): WrittenLength {
  const none: WrittenLength = { mm: null, assumed: null };
  if (!label) return none;
  const t = label
    .trim()
    .toLowerCase()
    .replace(/[′’‘`´]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/''/g, '"')
    // 12ft6in, 3.6m → 12 ft 6 in, 3.6 m
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ');
  if (!t || t.length > 24) return none;

  // Metric with its unit.
  const metric = t.match(/^(\d+(?:[.,]\d+)?)\s*(mm|cm|m)$/);
  if (metric) {
    const n = Number(metric[1].replace(',', '.'));
    const factor = metric[2] === 'm' ? 1000 : metric[2] === 'cm' ? 10 : 1;
    return { mm: inRange(n * factor), assumed: null };
  }

  // Feet and inches with their marks or words.
  if (/['"]|\bft\b|\bfeet\b|\bfoot\b|\bin\b|\binch/.test(t)) {
    const s = t.replace(/'\s*-\s*/, "' ").replace(/(\d)\s*-\s*(\d+\/\d+)/, '$1 $2');
    return { mm: inRange(parseDisplayToMM(s, 'feet', 'feet-inches')), assumed: null };
  }

  // The site shorthand 12-6 (12 ft 6 in), with an optional fraction: 12-6 1/2.
  const dash = t.match(/^(\d+)\s*-\s*(\d+(?:\s+\d+\/\d+)?)$/);
  if (dash) {
    return { mm: inRange(parseDisplayToMM(`${dash[1]} ft ${dash[2]} in`, 'feet', 'feet-inches')), assumed: null };
  }

  // A bare number: a unit by rule, flagged.
  const bare = t.match(/^(\d+(?:[.,]\d+)?)$/);
  if (bare) {
    const raw = bare[1];
    const n = Number(raw.replace(',', '.'));
    if (system === 'imperial') return { mm: inRange(n * 304.8), assumed: 'feet' };
    if (/[.,]/.test(raw) || n < 30) return { mm: inRange(n * 1000), assumed: 'metres' };
    if (Number.isInteger(n) && n >= 100) return { mm: inRange(n), assumed: 'millimetres' };
    return none;
  }

  return none;
}

// ─── The confirm screen ───────────────────────────────────────────────────────

export type SketchDir = RunDir | 'angled';

/** One wall as the model transcribed it — no numbers but the label as written. */
export interface SketchWallIn {
  direction: SketchDir;
  label: string | null;
  unsure: boolean;
}

/** One field on the confirm screen. */
export interface SketchRow {
  dir: SketchDir;
  /** As written, for the user to compare. */
  label: string | null;
  /** The field's value: parsed from the label, then whatever the user typed. */
  mm: number | null;
  unsure: boolean;
  assumed: AssumedUnit | null;
  /** The label was there but could not be read as a length. */
  unparsed: boolean;
  /** The user has typed into this field — their number stands, flags clear. */
  edited: boolean;
}

/**
 * The server validated the reading already; the client checks the shape again
 * before it builds a single field from it (as `ai/estimate.ts` does), so a
 * proxy or a mismatched deploy cannot put anything else on screen.
 */
const SketchResponse = z.object({
  isSketch: z.boolean(),
  walls: z
    .array(
      z.object({
        direction: z.enum(['right', 'down', 'left', 'up', 'angled']),
        label: z.string().max(24).regex(/^[^\r\n]*$/).nullable(),
        unsure: z.boolean(),
      })
    )
    .max(24),
  confidence: z.number().min(0).max(1),
  notes: z.string().max(300),
  demoMode: z.boolean().optional(),
});
export type SketchResponse = z.infer<typeof SketchResponse>;

/** The reading, re-checked; null when it is not the shape we asked for. */
export function sketchFromResponse(body: unknown): SketchResponse | null {
  const r = SketchResponse.safeParse(body);
  return r.success ? r.data : null;
}

export type RowFlag = 'unsure' | 'unparsed' | 'assumed' | 'missing' | 'inferred' | 'mismatch';

export function rowsFromSketch(walls: SketchWallIn[], system: MeasurementSystem): SketchRow[] {
  return walls.map((w) => {
    const read = parseWrittenLength(w.label, system);
    return {
      dir: w.direction,
      label: w.label,
      mm: read.mm,
      unsure: w.unsure,
      assumed: read.assumed,
      unparsed: Boolean(w.label?.trim()) && read.mm === null,
      edited: false,
    };
  });
}

export type SketchApply =
  | { kind: 'rect'; width: number; height: number }
  | { kind: 'shape'; shape: RoomShape };

export interface SketchReview {
  /** A wall is not square to the others: lengths alone cannot build it. */
  angled: boolean;
  outline: RunsOutline | null;
  flags: RowFlag[][];
  /** What "Use these sizes" would do; null while it cannot. */
  apply: SketchApply | null;
}

/** Check the fields with the engine and say what each one needs. */
export function reviewSketch(rows: SketchRow[]): SketchReview {
  const angled = rows.some((r) => r.dir === 'angled');
  const outline = angled
    ? null
    : outlineFromRuns(rows.map((r) => ({ dir: r.dir as RunDir, length: r.mm })));

  const failing = new Set<number>();
  if (outline) {
    for (const axis of [outline.x, outline.y]) {
      if (axis.status === 'mismatch' || axis.status === 'impossible') axis.walls.forEach((i) => failing.add(i));
      if (axis.status === 'underdetermined') axis.unknown.forEach((i) => failing.add(i));
    }
  }

  const flags = rows.map((r, i) => {
    const f: RowFlag[] = [];
    if (!r.edited) {
      if (r.unsure) f.push('unsure');
      if (r.unparsed) f.push('unparsed');
      else if (r.assumed && r.mm !== null) f.push('assumed');
    }
    if (r.mm === null) f.push(outline?.inferred[i] ? 'inferred' : 'missing');
    if (failing.has(i) && !f.includes('missing')) f.push('mismatch');
    return f;
  });

  let apply: SketchApply | null = null;
  if (outline?.ok && outline.polygon) {
    const v = outline.polygon.vertices;
    if (v.length === 4) {
      apply = {
        kind: 'rect',
        width: Math.max(...v.map((p) => p.x)),
        height: Math.max(...v.map((p) => p.y)),
      };
    } else {
      apply = { kind: 'shape', shape: { boundary: outline.polygon, holes: [] } };
    }
  }
  return { angled, outline, flags, apply };
}
