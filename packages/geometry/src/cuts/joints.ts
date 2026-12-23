/**
 * 021 R3 — running measurements: a story pole.
 *
 * A tiler marks a tape (or a batten) with every grout joint from the start
 * line, then checks the floor against it before a tile is set. The marks are
 * read off the tiles the engine actually placed, joint by joint — never
 * `n × (tile + grout)`, which carries rounding and is wrong for every pattern
 * whose joints are not a plain lattice. Patterns with no straight joint get no
 * marks and a reason, rather than numbers that would mislead.
 */
import type { LayoutResult, Polygon, RunLayout, TileConfig, Vec2, WallRun } from '../types';
import type { SetOut, SetOutLine } from './setout';
import type { RunSetOut } from '../walls/cuts';
import { tilesIn } from '../walls/band';
import { coursesOf } from '../walls/layout';
import { runSurfaces, type RunSurfaces } from '../walls/surface';

export interface JointMark {
  /** Signed distance from the start line along its normal, mm — 0 is the line itself */
  at: number;
  /** From the farthest wall on the line's −normal side: toNeg + at */
  fromNeg: number;
  /** From the farthest wall on the +normal side: toPos − at */
  fromPos: number;
}

export interface LineMarks {
  id: 'A' | 'B';
  /**
   * - `continuous` — every listed joint runs unbroken across the room
   * - `course` — the joints are staggered course to course; listed for one course (see `course`)
   * - `none` — no straight joint to mark (`reason` says why)
   */
  status: 'continuous' | 'course' | 'none';
  /** Ascending `at`: from the −side wall to the +side wall, as a tape reads */
  marks: JointMark[];
  reason?: string;
  /** Joints parallel to the line, inside the room, that a tile crosses somewhere — not listed */
  broken: number;
  /**
   * For `course`: measured along the other line, in the course on `side` of
   * it whose nearer joint is `from` mm from that line (0: the course beside it)
   */
  course?: { along: 'A' | 'B'; side: Vec2; from: number };
  /** A 45° diagonal: marks are on the pattern's own axes, square to the line, not along a wall */
  diagonal: boolean;
}

/** Two joint positions closer than this are one joint (float noise, not a real gap). */
const SAME = 0.05;
/** A tile reaching this far past a joint on both sides crosses it (as `setOutLines`). */
const CROSS = 0.5;

const NO_STRAIGHT_JOINT: Partial<Record<TileConfig['pattern'], string>> = {
  herringbone: 'Herringbone has no straight grout joint, so there is nothing to mark on a tape. Set the weave out from the set-out point.',
  hexagon: 'Hexagons have no straight grout joint, so there is nothing to mark on a tape. Set the first tile out from the set-out point.',
};

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;

/** A tile's extent along an axis, relative to `base`. */
function span(poly: Polygon, base: Vec2, axis: Vec2): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const q of poly.vertices) {
    const d = dot(sub(q, base), axis);
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return [lo, hi];
}

/**
 * Every grout-joint centre square to `normal` among `tiles`, as a distance
 * from `base` along `normal`, strictly inside (lo, hi), ascending — with
 * whether any of `tiles` crosses it.
 *
 * A joint is a tile edge parallel to the line, moved out by half the grout to
 * the joint's centre (the side away from the tile's own centre).
 */
function jointsAcross(
  tiles: Polygon[],
  base: Vec2,
  normal: Vec2,
  grout: number,
  lo: number,
  hi: number
): { s: number; continuous: boolean }[] {
  const found: number[] = [];
  for (const poly of tiles) {
    const vs = poly.vertices;
    const c = { x: vs.reduce((a, q) => a + q.x, 0) / vs.length, y: vs.reduce((a, q) => a + q.y, 0) / vs.length };
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      const b = vs[(i + 1) % vs.length];
      const e = sub(b, a);
      const len = Math.hypot(e.x, e.y);
      if (len === 0 || Math.abs(dot(e, normal)) > 1e-6 * len) continue;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const out = Math.sign(dot(sub(m, c), normal)) || 1;
      const s = dot(sub(m, base), normal) + (out * grout) / 2;
      if (s > lo && s < hi) found.push(s);
    }
  }
  found.sort((a, b) => a - b);
  const joints: number[] = [];
  for (const s of found) if (!joints.length || s - joints[joints.length - 1] > SAME) joints.push(s);
  const spans = tiles.map((p) => span(p, base, normal));
  return joints.map((s) => ({ s, continuous: spans.every(([a, b]) => a >= s - CROSS || b <= s + CROSS) }));
}

/**
 * The course, between consecutive `rows` (joint positions along `rowNormal`
 * from `rowBase`), with the lowest `rank` whose own unbroken joints along
 * `normal` from `base` include 0 — a course the start line is a joint of.
 */
function courseThrough(
  tiles: Polygon[],
  rowBase: Vec2,
  rowNormal: Vec2,
  rows: number[],
  rank: (lo: number, hi: number) => number,
  base: Vec2,
  normal: Vec2,
  grout: number,
  lo: number,
  hi: number
): { joints: number[]; lo: number; hi: number } | null {
  const sorted = [...rows].sort((a, b) => a - b);
  const courses: [number, number][] = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] > SAME) courses.push([sorted[i - 1], sorted[i]]);
  courses.sort((a, b) => rank(a[0], a[1]) - rank(b[0], b[1]));
  for (const [a, b] of courses) {
    const mid = (a + b) / 2;
    const strip = tiles.filter((p) => {
      const [l, h] = span(p, rowBase, rowNormal);
      return l < mid && h > mid;
    });
    if (strip.length === 0) continue;
    // The line itself may sit on a wall (a full-tile start): widen the range
    // just enough to find it, then keep only what is inside the walls.
    const joints = jointsAcross(strip, base, normal, grout, Math.min(lo, -2 * SAME), Math.max(hi, 2 * SAME))
      .filter((j) => j.continuous && ((j.s > lo && j.s < hi) || Math.abs(j.s) <= SAME))
      .map((j) => j.s);
    if (joints.some((s) => Math.abs(s) <= SAME)) return { joints, lo: a, hi: b };
  }
  return null;
}

/**
 * The story pole for each start line of a floor (AC-3.1–3.5, AC-3.7).
 *
 * @param setOut  The start lines exactly as the set-out sheet prints them
 *                (`setOutLines` with the same frame and walls), so a mark at
 *                the wall agrees with the sheet's distance by construction.
 */
export function jointMarks(setOut: SetOut, result: LayoutResult, tile: TileConfig): [LineMarks, LineMarks] {
  const laid = result.tiles.filter((t) => !t.isOutside && t.original.vertices.length >= 3);
  const placed = laid.map((t) => t.original);
  // The tiled surface itself. In a floor plan the walls are the finish faces,
  // an expansion gap beyond the tiled edge: a full tile ending on that edge has
  // an outer "joint" inside the walls that is no joint at all. Joints are kept
  // inside the tiled surface; distances still go to the walls.
  const surface = laid.flatMap((t) => (t.pieces?.length ? t.pieces : [t.clipped]));
  const inside = (line: SetOutLine): [number, number] => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of surface) {
      const [a, b] = span(p, line.from, line.normal);
      if (a < lo) lo = a;
      if (b > hi) hi = b;
    }
    return [Math.max(-line.toNeg, lo + SAME), Math.min(line.toPos, hi - SAME)];
  };
  const diagonal = tile.pattern === 'diagonal-45';
  const [A, B] = setOut.lines;
  const g = tile.grout;

  const mark = (line: SetOutLine, at: number): JointMark => ({ at, fromNeg: line.toNeg + at, fromPos: line.toPos - at });
  const withLine = (line: SetOutLine, ats: number[]) => {
    // The line itself is a mark (0) — on the joint, so it is in the list
    // already, give or take float noise; put it there exactly.
    const rest = ats.filter((s) => Math.abs(s) > SAME);
    return [...rest, 0].sort((a, b) => a - b).map((s) => mark(line, s));
  };

  const one = (line: SetOutLine, other: SetOutLine): LineMarks => {
    const base = line.from;
    const reason = NO_STRAIGHT_JOINT[tile.pattern];
    if (reason || !line.onJoint || placed.length === 0) {
      return {
        id: line.id,
        status: 'none',
        marks: [],
        reason: reason ?? (placed.length === 0 ? 'No tiles are placed.' : 'This line is not on a grout joint, so there is nothing to mark.'),
        broken: 0,
        diagonal,
      };
    }
    // Distances relative to the line: `from` lies on it.
    // The line's own joint says nothing about the others: on a wall (a
    // full-tile start) nothing crosses it even in an offset bond.
    const [lo, hi] = inside(line);
    const all = jointsAcross(placed, base, line.normal, g, lo, hi).filter((j) => Math.abs(j.s) > SAME);
    const continuous = all.filter((j) => j.continuous);
    if (continuous.length > 0 || all.length === 0) {
      return {
        id: line.id,
        status: 'continuous',
        marks: withLine(line, continuous.map((j) => j.s)),
        broken: all.length - continuous.length,
        diagonal,
      };
    }
    // Staggered (an offset bond's cross joints): marked for one course — the
    // course nearest the other line in which this line is itself a joint, so
    // the tape reads 0 on the line it was hooked on.
    const [oLo, oHi] = inside(other);
    const rows = jointsAcross(placed, other.from, other.normal, g, oLo, oHi)
      .filter((j) => j.continuous)
      .map((j) => j.s);
    const found = courseThrough(placed, other.from, other.normal, [-other.toNeg, ...rows, other.toPos], (a, b) => Math.abs((a + b) / 2), base, line.normal, g, lo, hi);
    if (!found) {
      return { id: line.id, status: 'none', marks: [], reason: 'The joints are staggered and no course has a joint on this line.', broken: 0, diagonal };
    }
    const side = found.lo + found.hi >= 0 ? 1 : -1;
    return {
      id: line.id,
      status: 'course',
      marks: withLine(line, found.joints),
      broken: 0,
      course: {
        along: other.id,
        side: { x: other.normal.x * side, y: other.normal.y * side },
        from: Math.min(Math.abs(found.lo), Math.abs(found.hi)),
      },
      diagonal,
    };
  };

  return [one(A, B), one(B, A)];
}

// ─── Wall runs ────────────────────────────────────────────────────────────────

export interface PanelMarks {
  panelId: string;
  /**
   * Level joints, as the height of the course *above* each joint — its bottom
   * edge, which is what sits on a ledger — above the panel bottom, and from the
   * ledger when there is one (the ledger course reads 0).
   */
  heights: { status: 'continuous' | 'none'; reason?: string; marks: { height: number; fromLedger?: number; /** 038 — the band's bottom edge, or the course that stands on it */ band?: 'bottom' | 'above' }[] };
  /** Vertical joints, from the panel's plumb line and its left / right edges */
  across: {
    status: 'continuous' | 'course' | 'none';
    reason?: string;
    marks: { fromPlumb: number; fromLeft: number; fromRight: number }[];
    /** For `course`: the height of the measured course's bottom edge (0: the bottom course) */
    courseAt?: number;
  };
}

/**
 * The story pole for each wall of a run (AC-3.6): course heights up the wall
 * (from the floor, and from the ledger), and the vertical joints across it
 * from the wall's plumb line. Panel-local engine space is y down from the
 * panel's top, so a height is `panel.height − y`.
 */
export function runJointMarks(run: WallRun, layout: RunLayout, setOut: RunSetOut, surfaces: RunSurfaces = runSurfaces(run)): PanelMarks[] {
  const tile = run.tileConfig;
  const g = tile.grout;
  const courses = coursesOf(tile);
  const ledger = setOut.ledger;
  const out: PanelMarks[] = [];
  for (const entry of layout.panels) {
    const s = surfaces.panels.find((p) => p.panelId === entry.panelId);
    const plumb = setOut.plumbs.find((p) => p.panelId === entry.panelId);
    if (!s) continue;
    const H = s.height;
    const laid = entry.result.tiles.filter((t) => !t.isOutside && t.original.vertices.length >= 3);
    const placed = laid.map((t) => t.original);
    // 038 — above a band the courses start again, and a cut tile's outline runs on behind it: read each part alone.
    const b = layout.band?.panels.find((p) => p.panelId === entry.panelId);
    const up = { x: 0, y: -1 };
    const floor = { x: 0, y: H };
    const parts = b
      ? [
          { tiles: tilesIn(laid, b, 'below').map((t) => t.original), lo: 0, hi: H - b.bottom - layout.band!.gap },
          { tiles: tilesIn(laid, b, 'above').map((t) => t.original), lo: H - b.top + layout.band!.gap, hi: H },
        ].filter((p) => p.tiles.length > 0 && p.hi > p.lo)
      : [{ tiles: placed, lo: 0, hi: H }];

    // ── Heights: horizontal joints, measured up from the floor ──
    let heights: PanelMarks['heights'];
    if ('reason' in courses) {
      heights = { status: 'none', reason: courses.reason, marks: [] };
    } else {
      // Normal pointing up the wall: −y in engine space, from the floor (y = H).
      const js = parts.flatMap((p) => jointsAcross(p.tiles, floor, up, g, p.lo, p.hi).filter((j) => j.continuous));
      const own = b ? [{ height: H - b.bottom, band: 'bottom' as const }, ...(b.top - layout.band!.gap > SAME ? [{ height: H - b.top + layout.band!.gap, band: 'above' as const }] : [])] : [];
      heights = {
        status: 'continuous',
        marks: [...js.map((j): { height: number; band?: 'bottom' | 'above' } => ({ height: j.s + g / 2 })), ...own]
          .sort((p, q) => p.height - q.height)
          .map(({ height, band }) => ({ height, ...(ledger !== undefined ? { fromLedger: height - ledger } : {}), ...(band ? { band } : {}) })),
      };
    }

    // ── Across: vertical joints from the plumb line ──
    let across: PanelMarks['across'];
    const noJoint = NO_STRAIGHT_JOINT[tile.pattern] ?? (tile.pattern === 'diagonal-45' ? 'A 45° diagonal has no plumb joint, so there is nothing to mark across the wall.' : undefined);
    if (!plumb || !plumb.onJoint || noJoint || placed.length === 0) {
      across = { status: 'none', reason: noJoint ?? 'This wall has no plumb line on a joint.', marks: [] };
    } else {
      const base = { x: plumb.fromLeft, y: 0 };
      const toMark = (d: number) => ({ fromPlumb: d, fromLeft: plumb.fromLeft + d, fromRight: plumb.fromRight - d });
      const list = (ds: number[]) => [...ds.filter((d) => Math.abs(d) > SAME), 0].sort((a, b) => a - b).map(toMark);
      const all = jointsAcross(placed, base, { x: 1, y: 0 }, g, -plumb.fromLeft, plumb.fromRight).filter((j) => Math.abs(j.s) > SAME);
      const continuous = all.filter((j) => j.continuous);
      if (continuous.length > 0 || all.length === 0) {
        across = { status: 'continuous', marks: list(continuous.map((j) => j.s)) };
      } else {
        // An offset bond: the course nearest the ledger (else the floor),
        // above it first, that has a joint on the plumb line.
        const ref = ledger ?? 0;
        let found: ReturnType<typeof courseThrough> = null;
        let start = 0;
        for (const p of parts) {
          const rows = jointsAcross(p.tiles, floor, up, g, p.lo, p.hi).filter((j) => j.continuous).map((j) => j.s);
          found = courseThrough(p.tiles, floor, up, [p.lo, ...rows, p.hi], (lo) => (lo + 1e-6 >= ref - g ? lo - ref : H + ref - lo), base, { x: 1, y: 0 }, g, -plumb.fromLeft, plumb.fromRight);
          start = p.lo;
          if (found) break;
        }
        across = found
          ? { status: 'course', marks: list(found.joints), courseAt: found.lo === start ? start : found.lo + g / 2 }
          : { status: 'none', reason: 'The joints are staggered and no course has a joint on the plumb line.', marks: [] };
      }
    }
    out.push({ panelId: entry.panelId, heights, across });
  }
  return out;
}
