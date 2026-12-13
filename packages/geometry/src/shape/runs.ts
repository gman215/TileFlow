/**
 * 026 — a room from wall lengths and directions.
 *
 * An installer's sketch, or a walk round the room with a tape, is a list of
 * walls: "12 ft going right, then 6 ft down, then 5 ft left…". For a room whose
 * corners are square that is enough to build the outline, and enough to check
 * it: the walls going right must add up to the walls going left, and down to
 * up. One missing length per axis can be worked out from the others.
 *
 * This is the single closure check behind both the sketch-photo confirm screen
 * and "Walk the walls" — the model that reads a sketch never builds the room.
 * Lengths are mm; y grows downward, as on screen.
 */

import type { Polygon, Vec2 } from '../types';
import { validateShape } from './index';

export type RunDir = 'right' | 'down' | 'left' | 'up';

export interface Run {
  dir: RunDir;
  /** mm; null when not known (an unlabelled wall, or a wall the walk will close). */
  length: number | null;
}

export type AxisStatus = 'closed' | 'solved' | 'mismatch' | 'underdetermined' | 'impossible';

export interface AxisCheck {
  status: AxisStatus;
  /** Sum of the known walls going right (x) or down (y). */
  forward: number;
  /** Sum of the known walls going left (x) or up (y). */
  back: number;
  /** Indices of the walls on this axis with no length. */
  unknown: number[];
  /** The walls on this axis, by index. */
  walls: number[];
}

export type RunsProblemKind =
  | 'too-few'
  | 'bad-length'
  | 'doubles-back'
  | 'underdetermined'
  | 'mismatch'
  | 'impossible'
  | 'shape';

export interface RunsProblem {
  kind: RunsProblemKind;
  message: string;
  /** The walls concerned, by index. */
  walls: number[];
}

export interface RunsOutline {
  ok: boolean;
  /** Every wall's length after solving; null where it is still unknown. */
  lengths: (number | null)[];
  /** Worked out from the other walls on its axis. */
  inferred: boolean[];
  /** Nudged (within the tolerance) so the outline closes square. */
  adjusted: boolean[];
  x: AxisCheck;
  y: AxisCheck;
  /** The outline, origin at the first corner; null unless `ok`. */
  polygon: Polygon | null;
  problem: RunsProblem | null;
}

/** Within this the walls are taken to agree (≈ 1/8 in). */
export const RUNS_TOLERANCE_MM = 3.2;

const STEP: Record<RunDir, Vec2> = {
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  up: { x: 0, y: -1 },
};
const CLOCKWISE: RunDir[] = ['right', 'down', 'left', 'up'];
const OPPOSITE: Record<RunDir, RunDir> = { right: 'left', left: 'right', up: 'down', down: 'up' };

const isX = (d: RunDir) => d === 'right' || d === 'left';
const isForward = (d: RunDir) => d === 'right' || d === 'down';

/** The direction after turning left or right on screen (y down): right → down is a right turn. */
export function turn(dir: RunDir, side: 'left' | 'right'): RunDir {
  const i = CLOCKWISE.indexOf(dir);
  return CLOCKWISE[(i + (side === 'right' ? 1 : 3)) % 4];
}

function checkAxis(runs: Run[], onAxis: (d: RunDir) => boolean): AxisCheck {
  let forward = 0;
  let back = 0;
  const unknown: number[] = [];
  const walls: number[] = [];
  runs.forEach((r, i) => {
    if (!onAxis(r.dir)) return;
    walls.push(i);
    if (r.length === null) unknown.push(i);
    else if (isForward(r.dir)) forward += r.length;
    else back += r.length;
  });
  return { status: 'closed', forward, back, unknown, walls };
}

/**
 * Solve and check a walk of square-cornered walls, and build its outline.
 *
 * Per axis: no unknowns → the two sums must agree within `tol` (a gap inside it
 * is absorbed by the last wall on the axis, so the outline is exactly square);
 * one unknown → it is the difference, and must come out positive; more → the
 * axis cannot be solved. The outline then goes through `validateShape`, so a
 * walk that crosses itself is refused with the engine's own words.
 */
export function outlineFromRuns(runs: Run[], tol = RUNS_TOLERANCE_MM): RunsOutline {
  const n = runs.length;
  const lengths = runs.map((r) => r.length);
  const inferred = runs.map(() => false);
  const adjusted = runs.map(() => false);
  const x = checkAxis(runs, isX);
  const y = checkAxis(runs, (d) => !isX(d));
  const fail = (problem: RunsProblem): RunsOutline => ({
    ok: false, lengths, inferred, adjusted, x, y, polygon: null, problem,
  });

  if (n < 4 || x.walls.length < 2 || y.walls.length < 2) {
    return fail({ kind: 'too-few', message: 'A room needs at least four walls, two each way.', walls: [] });
  }

  const bad = runs.map((r, i) => (r.length !== null && !(r.length > 0 && Number.isFinite(r.length)) ? i : -1)).filter((i) => i >= 0);
  if (bad.length) {
    return fail({ kind: 'bad-length', message: 'A wall needs a length greater than zero.', walls: bad });
  }

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (runs[j].dir === OPPOSITE[runs[i].dir]) {
      return fail({
        kind: 'doubles-back',
        message: 'Two walls in a row go opposite ways — the walk turns back on itself.',
        walls: [i, j],
      });
    }
  }

  let problem: RunsProblem | null = null;
  for (const axis of [x, y]) {
    const gap = axis.forward - axis.back;
    if (axis.unknown.length === 0) {
      if (Math.abs(gap) <= tol) {
        axis.status = 'closed';
        if (gap !== 0) {
          const last = axis.walls[axis.walls.length - 1];
          lengths[last] = (lengths[last] as number) + (isForward(runs[last].dir) ? -gap : gap);
          adjusted[last] = true;
        }
      } else {
        axis.status = 'mismatch';
        problem ??= {
          kind: 'mismatch',
          message: isX(runs[axis.walls[0]].dir)
            ? 'The walls going right and the walls going left do not add up to the same length.'
            : 'The walls going down and the walls going up do not add up to the same length.',
          walls: axis.walls,
        };
      }
    } else if (axis.unknown.length === 1) {
      const i = axis.unknown[0];
      const len = isForward(runs[i].dir) ? -gap : gap;
      if (len > tol) {
        axis.status = 'solved';
        lengths[i] = len;
        inferred[i] = true;
      } else {
        axis.status = 'impossible';
        problem ??= {
          kind: 'impossible',
          message: 'The other walls already add up past this one — it cannot close.',
          walls: axis.walls,
        };
      }
    } else {
      axis.status = 'underdetermined';
      problem ??= {
        kind: 'underdetermined',
        message: 'More than one wall each way has no length — give all but one of them.',
        walls: axis.unknown,
      };
    }
  }
  if (problem) return fail(problem);

  // Walk it. Corners between two walls going the same way are not corners.
  const vertices: Vec2[] = [];
  let at: Vec2 = { x: 0, y: 0 };
  for (let i = 0; i < n; i++) {
    const prev = runs[(i + n - 1) % n].dir;
    if (prev !== runs[i].dir) vertices.push(at);
    const s = STEP[runs[i].dir];
    const len = lengths[i] as number;
    at = { x: at.x + s.x * len, y: at.y + s.y * len };
  }
  // Re-origin at the top-left of the bounding box so the outline sits where a drawn one would.
  const minX = Math.min(...vertices.map((v) => v.x));
  const minY = Math.min(...vertices.map((v) => v.y));
  const polygon: Polygon = { vertices: vertices.map((v) => ({ x: v.x - minX, y: v.y - minY })) };

  const issues = validateShape({ boundary: polygon, holes: [] });
  if (issues.length) {
    return fail({ kind: 'shape', message: issues[0].message, walls: [] });
  }
  return { ok: true, lengths, inferred, adjusted, x, y, polygon, problem: null };
}

export type CloseProblem = 'incomplete' | 'wrong-way';

/**
 * Finish a walk: add the one or two walls that bring it back to its start.
 * `next` is the way the walk turned after the last wall typed. The added walls
 * have no length — `outlineFromRuns` works them out, so the closure is checked
 * by the same arithmetic as everything else.
 */
export function closeRuns(
  runs: Run[],
  next: RunDir,
  tol = RUNS_TOLERANCE_MM
): { runs: Run[]; problem: CloseProblem | null } {
  if (runs.some((r) => r.length === null)) return { runs, problem: 'incomplete' };
  let px = 0;
  let py = 0;
  for (const r of runs) {
    px += STEP[r.dir].x * (r.length as number);
    py += STEP[r.dir].y * (r.length as number);
  }
  const gap = { x: -px, y: -py };
  const out = [...runs];
  const s = STEP[next];
  const along = isX(next) ? gap.x * s.x : gap.y * s.y;
  if (along < -tol) return { runs, problem: 'wrong-way' };
  if (along > tol) out.push({ dir: next, length: null });
  const other = isX(next) ? gap.y : gap.x;
  if (Math.abs(other) > tol) {
    out.push({ dir: isX(next) ? (other > 0 ? 'down' : 'up') : other > 0 ? 'right' : 'left', length: null });
  }
  return { runs: out, problem: null };
}
