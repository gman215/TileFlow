import { describe, it, expect } from 'vitest';
import { computeLayout, optimize } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { setOutLines } from '../cuts';
import { jointMarks, runJointMarks, type LineMarks } from '../cuts/joints';
import { layoutRun } from '../walls/layout';
import { runSetOut } from '../walls/cuts';
import { runSurfaces } from '../walls/surface';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { PatternType, Polygon, Room, TileConfig, Vec2, WallPanel, WallRun } from '../types';

// 021 R3 — running measurements (a story pole) from each start line.

const ring = (pts: [number, number][]): Polygon => ({ vertices: pts.map(([x, y]) => ({ x, y })) });
const rect = (w: number, h: number): Room => ({ width: w, height: h });
const tile = (pattern: PatternType, width = 300, height = 300, grout = 3): TileConfig => ({ width, height, grout, pattern });

function lay(room: Room, cfg: TileConfig, mode: 'center-tile' | 'center-grout') {
  const { offsetX, offsetY } = computeAlignmentOffset(room, cfg, mode);
  return computeLayout(room, cfg, offsetX, offsetY, DEFAULT_OPTIMIZATION_CONFIG.weights);
}
function marksOf(room: Room, cfg: TileConfig, mode: 'center-tile' | 'center-grout' = 'center-grout') {
  const result = lay(room, cfg, mode);
  const setOut = setOutLines(room, cfg, result);
  return { result, setOut, marks: jointMarks(setOut, result, cfg) };
}
const ats = (l: LineMarks) => l.marks.map((m) => m.at);
const diffs = (xs: number[]) => xs.slice(1).map((x, i) => x - xs[i]);
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;

describe('jointMarks — floors', () => {
  it('grid, joints through the centre: every joint between the walls, one pitch apart, as a tape reads', () => {
    const { setOut, marks } = marksOf(rect(3000, 2000), tile('grid'));
    for (const [i, l] of marks.entries()) {
      const line = setOut.lines[i];
      expect(l.status).toBe('continuous');
      expect(l.diagonal).toBe(false);
      expect(l.broken).toBe(0);
      // Ascending, 0 is the line itself, and the spacing is exactly tile + grout.
      const a = ats(l);
      expect([...a].sort((x, y) => x - y)).toEqual(a);
      expect(a).toContain(0);
      for (const d of diffs(a)) expect(d).toBeCloseTo(303, 9);
      // Strictly between the walls, and the wall distances agree with the sheet's.
      for (const m of l.marks) {
        expect(m.at).toBeGreaterThan(-line.toNeg);
        expect(m.at).toBeLessThan(line.toPos);
        expect(m.fromNeg + m.fromPos).toBeCloseTo(line.toNeg + line.toPos, 9);
      }
      const zero = l.marks.find((m) => m.at === 0)!;
      expect(zero.fromNeg).toBe(line.toNeg);
      expect(zero.fromPos).toBe(line.toPos);
    }
    // Line A runs along x: its marks are across the 2000 height; B across the 3000 width.
    const [A, B] = marks;
    expect(A.marks[0].fromNeg + A.marks[0].fromPos).toBeCloseTo(2000, 9);
    expect(B.marks[0].fromNeg + B.marks[0].fromPos).toBeCloseTo(3000, 9);
    // Joints through the centre: 1000 / 303 → 3 each side of A; 1500 / 303 → 4 each side of B.
    expect(A.marks).toHaveLength(7);
    expect(B.marks).toHaveLength(9);
  });

  it('every mark is a real joint: no placed tile crosses it', () => {
    const { result, setOut, marks } = marksOf(rect(2400, 1700), tile('grid', 400, 200, 2), 'center-tile');
    const placed = result.tiles.filter((t) => !t.isOutside);
    marks.forEach((l, i) => {
      const line = setOut.lines[i];
      for (const m of l.marks) {
        for (const t of placed) {
          const d = t.original.vertices.map((v) => dot({ x: v.x - line.from.x, y: v.y - line.from.y }, line.normal) - m.at);
          expect(Math.min(...d) >= -0.5 || Math.max(...d) <= 0.5).toBe(true);
        }
      }
    });
  });

  it('½ offset: rows are continuous; the cross joints are given for one named course only', () => {
    const cfg = tile('offset-1/2', 600, 300, 3);
    const { result, setOut, marks } = marksOf(rect(3000, 2000), cfg);
    const [A, B] = marks;
    expect(A.status).toBe('continuous');
    for (const d of diffs(ats(A))) expect(d).toBeCloseTo(303, 9);
    expect(B.status).toBe('course');
    expect(B.course!.along).toBe('A');
    // The course beside line A, on one side of it, in which line B is a head joint.
    expect(B.course!.from).toBe(0);
    expect(Math.abs(dot(B.course!.side, setOut.lines[0].normal))).toBeCloseTo(1, 9);
    expect(ats(B)).toContain(0);
    // One course's head joints: one tile length + grout apart.
    for (const d of diffs(ats(B))) expect(d).toBeCloseTo(603, 9);
    // They are joints of that course — no tile in it crosses them — but not room-wide.
    const lineA = setOut.lines[0];
    const lineB = setOut.lines[1];
    const course = result.tiles.filter((t) => {
      if (t.isOutside) return false;
      const s = t.original.vertices.map((v) => dot({ x: v.x - lineA.from.x, y: v.y - lineA.from.y }, lineA.normal));
      const at = dot(B.course!.side, lineA.normal) * 2.5;
      return Math.min(...s) < at && Math.max(...s) > at;
    });
    expect(course.length).toBeGreaterThan(3);
    for (const m of B.marks) {
      for (const t of course) {
        const d = t.original.vertices.map((v) => dot({ x: v.x - lineB.from.x, y: v.y - lineB.from.y }, lineB.normal) - m.at);
        expect(Math.min(...d) >= -0.5 || Math.max(...d) <= 0.5).toBe(true);
      }
    }
  });

  it('offset bonds always give their cross joints for a course — even when the line sits on a wall', () => {
    // The Bathroom example: 5 × 8 ft, 12 × 24 in, ⅓ offset, least waste. The
    // optimizer starts a full tile at the left wall, so line B lies on it.
    const IN = 25.4;
    const room = rect(60 * IN, 96 * IN);
    for (const pattern of ['offset-1/2', 'offset-1/3', 'offset-1/4'] as const) {
      const cfg = tile(pattern, 12 * IN, 24 * IN, 1.5875);
      const layouts = [lay(room, cfg, 'center-tile'), lay(room, cfg, 'center-grout'), optimize(room, cfg, DEFAULT_OPTIMIZATION_CONFIG).bestLayout];
      for (const result of layouts) {
        const setOut = setOutLines(room, cfg, result);
        const [A, B] = jointMarks(setOut, result, cfg);
        expect(A.status).toBe('continuous');
        expect(B.status).toBe('course');
        expect(ats(B)).toContain(0);
        for (const m of B.marks) {
          expect(m.fromNeg).toBeGreaterThanOrEqual(-1e-9);
          expect(m.fromPos).toBeGreaterThanOrEqual(-1e-9);
        }
      }
    }
  });

  it('in a floor plan, measured to the finish face, no joint is invented at the tiled edge', () => {
    // Tiles end exactly at the tiled edge; the finish faces are an expansion gap (6 mm) beyond it.
    const cfg = tile('grid', 300, 300, 0);
    const room = rect(3000, 2400);
    const result = lay(room, cfg, 'center-grout');
    const gap = 6;
    const finish = ring([[-gap, -gap], [3000 + gap, -gap], [3000 + gap, 2400 + gap], [-gap, 2400 + gap]]);
    const setOut = setOutLines(room, cfg, result, undefined, finish);
    for (const l of jointMarks(setOut, result, cfg)) {
      expect(l.status).toBe('continuous');
      for (const m of l.marks) {
        expect(m.fromNeg).toBeGreaterThan(gap + 1);
        expect(m.fromPos).toBeGreaterThan(gap + 1);
      }
      // The first joint in from each wall is one tile in from the tiled edge.
      expect(l.marks[0].fromNeg).toBeCloseTo(gap + 300, 9);
      expect(l.marks[l.marks.length - 1].fromPos).toBeCloseTo(gap + 300, 9);
    }
  });

  it('basketweave lists the block lines only and counts the joints inside blocks', () => {
    const cfg = tile('basketweave', 300, 150, 0);
    const { marks } = marksOf(rect(2400, 2400), cfg);
    for (const l of marks) {
      expect(l.status).toBe('continuous');
      expect(l.broken).toBeGreaterThan(0);
      // Block lines are a block (2 × 150 = 300) apart.
      for (const d of diffs(ats(l))) expect(d).toBeCloseTo(300, 6);
    }
  });

  it('a 45° diagonal is marked along its own axes and flagged', () => {
    const cfg = tile('diagonal-45', 300, 300, 3);
    const { setOut, marks } = marksOf(rect(3000, 2000), cfg);
    for (const [i, l] of marks.entries()) {
      expect(l.status).toBe('continuous');
      expect(l.diagonal).toBe(true);
      expect(Math.abs(setOut.lines[i].dir.x)).toBeCloseTo(Math.SQRT1_2, 6);
      for (const d of diffs(ats(l))) expect(d).toBeCloseTo(303, 6);
    }
  });

  it('herringbone and hexagon have no marks, and say why', () => {
    for (const p of ['herringbone', 'hexagon'] as const) {
      const cfg = p === 'herringbone' ? tile(p, 300, 100, 3) : tile(p, 200, 200, 3);
      const { marks } = marksOf(rect(2000, 2000), cfg, 'center-tile');
      for (const l of marks) {
        expect(l.status).toBe('none');
        expect(l.marks).toEqual([]);
        expect(l.reason).toMatch(/no straight grout joint/);
      }
    }
  });

  it('an L-shaped room keeps every mark inside its walls', () => {
    const room: Room = { width: 3000, height: 3000, shape: { boundary: ring([[0, 0], [3000, 0], [3000, 1500], [1500, 1500], [1500, 3000], [0, 3000]]), holes: [] } };
    const { setOut, marks } = marksOf(room, tile('grid', 300, 300, 3));
    marks.forEach((l, i) => {
      const line = setOut.lines[i];
      expect(l.marks.length).toBeGreaterThan(5);
      for (const m of l.marks) {
        expect(m.fromNeg).toBeGreaterThan(0);
        expect(m.fromPos).toBeGreaterThan(0);
        expect(m.fromNeg + m.fromPos).toBeCloseTo(line.toNeg + line.toPos, 9);
      }
    });
  });
});

describe('runJointMarks — walls', () => {
  const panel = (id: string, width: number, height: number): WallPanel => ({ id, width, height, features: [], corner: 'inside' });
  const run = (cfg: TileConfig, extra: Partial<WallRun> = {}): WallRun => ({
    id: 'r',
    name: 'Shower',
    panels: [panel('L', 1000, 2000), panel('B', 1500, 2000)],
    tileConfig: cfg,
    alignment: 'center-tile',
    weights: DEFAULT_OPTIMIZATION_CONFIG.weights,
    ...extra,
  });
  const marksOfRun = (r: WallRun) => {
    const layout = layoutRun(r, DEFAULT_OPTIMIZATION_CONFIG);
    const surfaces = runSurfaces(r);
    const setOut = runSetOut(r, layout, surfaces);
    return { setOut, surfaces, marks: runJointMarks(r, layout, setOut, surfaces) };
  };

  it('grid with a ledger: course heights from the floor and the ledger; plumb joints across', () => {
    const r = run(tile('grid', 300, 300, 3), { startHeight: 400 });
    const { setOut, marks } = marksOfRun(r);
    expect(marks.map((m) => m.panelId)).toEqual(['L', 'B']);
    for (const pm of marks) {
      const p = r.panels.find((q) => q.id === pm.panelId)!;
      expect(pm.heights.status).toBe('continuous');
      const hs = pm.heights.marks.map((m) => m.height);
      expect([...hs].sort((a, b) => a - b)).toEqual(hs);
      for (const d of diffs(hs)) expect(d).toBeCloseTo(303, 9);
      // The ledger course sits on the ledger: 0 from it, 400 up.
      const onLedger = pm.heights.marks.find((m) => Math.abs(m.fromLedger!) < 1e-6)!;
      expect(onLedger.height).toBeCloseTo(400, 9);
      for (const m of pm.heights.marks) {
        expect(m.height).toBeGreaterThan(0);
        expect(m.height).toBeLessThan(2000);
      }

      const plumb = setOut.plumbs.find((q) => q.panelId === pm.panelId)!;
      expect(pm.across.status).toBe('continuous');
      expect(pm.across.marks.some((m) => m.fromPlumb === 0 && m.fromLeft === plumb.fromLeft)).toBe(true);
      for (const m of pm.across.marks) {
        expect(m.fromLeft + m.fromRight).toBeCloseTo(p.width, 9);
        expect(m.fromLeft).toBeGreaterThan(0);
        expect(m.fromRight).toBeGreaterThan(0);
      }
      for (const d of diffs(pm.across.marks.map((m) => m.fromPlumb))) expect(d).toBeCloseTo(303, 9);
    }
  });

  it('a ⅓ bond: level courses, and the cross joints of the ledger course only', () => {
    const r = run(tile('offset-1/3', 600, 300, 3), { startHeight: 600 });
    const { marks } = marksOfRun(r);
    for (const pm of marks) {
      expect(pm.heights.status).toBe('continuous');
      expect(pm.across.status).toBe('course');
      // A course at or above the ledger, nearest it, whose head joint is the plumb line.
      const k = (pm.across.courseAt! - 600) / 303;
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeCloseTo(Math.round(k), 9);
      expect(k).toBeLessThan(3);
      expect(pm.across.marks.some((m) => m.fromPlumb === 0)).toBe(true);
      for (const d of diffs(pm.across.marks.map((m) => m.fromPlumb))) expect(d).toBeCloseTo(603, 9);
    }
  });

  it('herringbone, hexagon and a diagonal say what they cannot mark', () => {
    const cases: [PatternType, boolean][] = [
      ['herringbone', true],
      ['hexagon', true],
      ['diagonal-45', true],
    ];
    for (const [p] of cases) {
      const cfg = p === 'herringbone' ? tile(p, 300, 100, 3) : p === 'hexagon' ? tile(p, 200, 200, 3) : tile(p, 300, 300, 3);
      const { marks } = marksOfRun(run(cfg));
      for (const pm of marks) {
        expect(pm.heights.status).toBe('none');
        expect(pm.heights.reason).toBeTruthy();
        expect(pm.across.status).toBe('none');
        expect(pm.across.reason).toBeTruthy();
      }
    }
  });
});
