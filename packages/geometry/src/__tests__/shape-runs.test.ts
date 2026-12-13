import { describe, it, expect } from 'vitest';
import { outlineFromRuns, closeRuns, turn, type Run } from '../shape/runs';
import { summarizeShape } from '../shape';

const FT = 304.8;
const IN = 25.4;
const r = (dir: Run['dir'], ft: number | null): Run => ({ dir, length: ft === null ? null : ft * FT });
const area = (o: ReturnType<typeof outlineFromRuns>) => summarizeShape({ boundary: o.polygon!, holes: [] }).area;
const FT2 = FT * FT;

// The L-shaped kitchen: 12 × 10 ft with a 5 × 4 ft notch out of the bottom right.
const L = [r('right', 12), r('down', 6), r('left', 5), r('down', 4), r('left', 7), r('up', 10)];

describe('outlineFromRuns (026)', () => {
  it('builds a rectangle', () => {
    const o = outlineFromRuns([r('right', 10), r('down', 8), r('left', 10), r('up', 8)]);
    expect(o.ok).toBe(true);
    expect(o.polygon!.vertices).toHaveLength(4);
    expect(area(o) / FT2).toBeCloseTo(80, 6);
  });

  it('builds an L from all six walls: 100 ft², six corners', () => {
    const o = outlineFromRuns(L);
    expect(o.ok).toBe(true);
    expect(o.polygon!.vertices).toHaveLength(6);
    expect(area(o) / FT2).toBeCloseTo(100, 6);
    expect(o.x.status).toBe('closed');
    expect(o.y.status).toBe('closed');
  });

  it('works out one missing wall per axis and marks it', () => {
    const runs = [...L];
    runs[4] = r('left', null);
    runs[5] = r('up', null);
    const o = outlineFromRuns(runs);
    expect(o.ok).toBe(true);
    expect(o.lengths[4]! / FT).toBeCloseTo(7, 9);
    expect(o.lengths[5]! / FT).toBeCloseTo(10, 9);
    expect(o.inferred).toEqual([false, false, false, false, true, true]);
    expect(o.x.status).toBe('solved');
  });

  it('absorbs a 1/16 in gap so the outline is square; a 1/2 in gap is a mismatch with both totals', () => {
    const small = [...L];
    small[0] = { dir: 'right', length: 12 * FT + IN / 16 };
    const o = outlineFromRuns(small);
    expect(o.ok).toBe(true);
    expect(o.adjusted[4]).toBe(true);
    const xs = o.polygon!.vertices.map((v) => v.x);
    expect(Math.max(...xs)).toBeCloseTo(12 * FT + IN / 16, 6);
    // every wall is axis-aligned
    const v = o.polygon!.vertices;
    v.forEach((p, i) => {
      const q = v[(i + 1) % v.length];
      expect(Math.min(Math.abs(p.x - q.x), Math.abs(p.y - q.y))).toBeLessThan(1e-9);
    });

    const big = [...L];
    big[0] = { dir: 'right', length: 12 * FT + IN / 2 };
    const m = outlineFromRuns(big);
    expect(m.ok).toBe(false);
    expect(m.problem!.kind).toBe('mismatch');
    expect(m.x.status).toBe('mismatch');
    expect(m.x.forward).toBeCloseTo(12 * FT + IN / 2, 6);
    expect(m.x.back).toBeCloseTo(12 * FT, 6);
    expect(m.problem!.walls).toEqual([0, 2, 4]);
    expect(m.polygon).toBeNull();
  });

  it('two unknowns on one axis cannot be solved', () => {
    const runs = [...L];
    runs[2] = r('left', null);
    runs[4] = r('left', null);
    const o = outlineFromRuns(runs);
    expect(o.ok).toBe(false);
    expect(o.x.status).toBe('underdetermined');
    expect(o.problem!.walls).toEqual([2, 4]);
  });

  it('an unknown that would have to be negative is impossible', () => {
    const o = outlineFromRuns([r('right', 10), r('down', 8), r('left', 12), r('up', 4), r('left', null), r('up', 4)]);
    expect(o.ok).toBe(false);
    expect(o.x.status).toBe('impossible');
    expect(o.problem!.kind).toBe('impossible');
  });

  it('refuses a walk that doubles back, and one that crosses itself', () => {
    const back = outlineFromRuns([r('right', 10), r('left', 2), r('down', 8), r('left', 8), r('up', 8)]);
    expect(back.problem!.kind).toBe('doubles-back');
    expect(back.problem!.walls).toEqual([0, 1]);
    // Closes on both axes, but the fourth wall cuts through the first.
    const cross = outlineFromRuns([
      r('right', 6), r('down', 4), r('left', 2), r('up', 6), r('left', 2), r('down', 6), r('left', 2), r('up', 4),
    ]);
    expect(cross.x.status).toBe('closed');
    expect(cross.y.status).toBe('closed');
    expect(cross.ok).toBe(false);
    expect(cross.problem!.kind).toBe('shape');
    expect(cross.problem!.message).toMatch(/crosses itself/);
  });

  it('a walk round the room anticlockwise is accepted too', () => {
    const o = outlineFromRuns([r('down', 10), r('right', 7), r('up', 4), r('right', 5), r('up', 6), r('left', 12)]);
    expect(o.ok).toBe(true);
    expect(area(o) / FT2).toBeCloseTo(100, 6);
  });

  it('refuses fewer than four walls and a zero length', () => {
    expect(outlineFromRuns([r('right', 1), r('down', 1), r('left', 1)]).problem!.kind).toBe('too-few');
    expect(outlineFromRuns([r('right', 0), r('down', 1), r('left', 0), r('up', 1)]).problem!.kind).toBe('bad-length');
  });

  it('merges two walls going the same way into one', () => {
    const o = outlineFromRuns([r('right', 5), r('right', 7), r('down', 10), r('left', 12), r('up', 10)]);
    expect(o.ok).toBe(true);
    expect(o.polygon!.vertices).toHaveLength(4);
  });
});

describe('closeRuns (026)', () => {
  it('adds the two closing walls of the L, and the engine works them out', () => {
    const typed = L.slice(0, 4);
    const { runs, problem } = closeRuns(typed, turn('down', 'right'));
    expect(problem).toBeNull();
    expect(runs.map((x) => x.dir)).toEqual(['right', 'down', 'left', 'down', 'left', 'up']);
    const o = outlineFromRuns(runs);
    expect(o.ok).toBe(true);
    expect(o.lengths[4]! / FT).toBeCloseTo(7, 9);
    expect(o.lengths[5]! / FT).toBeCloseTo(10, 9);
    expect(area(o) / FT2).toBeCloseTo(100, 6);
  });

  it('adds one wall when the walk is already level with the start', () => {
    const { runs } = closeRuns([r('right', 10), r('down', 8), r('left', 10)], 'up');
    expect(runs.map((x) => x.dir)).toEqual(['right', 'down', 'left', 'up']);
    expect(outlineFromRuns(runs).ok).toBe(true);
  });

  it('refuses a turn that points away from the start', () => {
    expect(closeRuns([r('right', 10), r('down', 8)], 'right').problem).toBe('wrong-way');
    expect(closeRuns([r('right', 10), r('down', null)], 'left').problem).toBe('incomplete');
  });

  it('turns: right from right is down; left from right is up', () => {
    expect(turn('right', 'right')).toBe('down');
    expect(turn('right', 'left')).toBe('up');
    expect(turn('up', 'right')).toBe('right');
    expect(turn('left', 'left')).toBe('down');
  });
});
