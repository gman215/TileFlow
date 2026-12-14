import { describe, it, expect } from 'vitest';
import { showerSlope } from '../shower/slope';
import { DEFAULT_SHOWER_SLOPE, MIN_BED } from '../shower/rules';
import type { Polygon, Room, ShowerFloor } from '../types';

// 016 R2 — the slope of a shower floor.
const IN = 25.4;
const s = DEFAULT_SHOWER_SLOPE;
const ring = (pts: [number, number][]): Polygon => ({ vertices: pts.map(([x, y]) => ({ x: x * IN, y: y * IN })) });
const centre = (x: number, y: number, extra: Partial<ShowerFloor> = {}): ShowerFloor => ({
  drain: { kind: 'centre', at: { x: x * IN, y: y * IN }, size: 4 * IN },
  slope: s,
  curb: { wall: 2, height: 4 * IN },
  ...extra,
});
const rect = (w: number, h: number, shower: ShowerFloor): Room => ({ width: w * IN, height: h * IN, shower });
const perFt = (slope: number) => slope * 12; // in per ft

describe('showerSlope — centre drain', () => {
  const room = rect(60, 36, centre(30, 18));
  const r = showerSlope(room)!;

  it('60 × 36 in, drain in the middle: H = ⅝ in, short walls ¼ in/ft, long walls 5/12 in/ft', () => {
    expect(r.ok).toBe(true);
    expect(r.rise / IN).toBeCloseTo(0.625, 9);
    // walls: 0 top (long), 1 right (short), 2 bottom (long), 3 left (short)
    expect(perFt(r.facets[1].slope)).toBeCloseTo(0.25, 9);
    expect(perFt(r.facets[3].slope)).toBeCloseTo(0.25, 9);
    expect(perFt(r.facets[0].slope)).toBeCloseTo(5 / 12, 9);
    expect(perFt(r.minSlope)).toBeCloseTo(0.25, 9);
    expect(r.wallRise.every((z) => Math.abs(z - r.rise) < 1e-9)).toBe(true);
  });

  it('four envelope lines from the drain to the corners, and both facets agree along each', () => {
    expect(r.lines).toHaveLength(4);
    for (const l of r.lines) {
      expect(l.from).toEqual({ x: 30 * IN, y: 18 * IN });
      for (const t of [0.1, 0.5, 0.9]) {
        const p = { x: l.from.x + (l.to.x - l.from.x) * t, y: l.from.y + (l.to.y - l.from.y) * t };
        expect(r.heightAt(p)).toBeCloseTo(r.rise * t, 6);
      }
    }
    expect(r.heightAt({ x: 30 * IN, y: 18 * IN })).toBeCloseTo(0, 9);
    // Halfway to the top wall straight up from the drain: half the rise.
    expect(r.heightAt({ x: 30 * IN, y: 9 * IN })).toBeCloseTo(r.rise / 2, 6);
  });

  it('mortar = area · 2H/3 + the minimum bed', () => {
    const A = 60 * 36 * IN * IN;
    expect(r.area).toBeCloseTo(A, 3);
    expect(r.volume).toBeCloseTo(A * ((2 * r.rise) / 3) + A * MIN_BED, 0);
  });

  it('the curb: its top is the floor rise plus its height above the drain', () => {
    expect(r.curb!.aboveDrain / IN).toBeCloseTo(4.625, 9);
    expect(r.flags.map((f) => f.kind)).toEqual([]);
  });

  it('off-centre drain: the farthest wall is at the set slope, the near one steeper', () => {
    const o = showerSlope(rect(60, 36, centre(20, 18)))!;
    // farthest: the right wall, 40 in away
    expect(o.rise / IN).toBeCloseTo(40 / 48, 9);
    expect(perFt(o.facets[1].slope)).toBeCloseTo(0.25, 9);
    expect(perFt(o.facets[3].slope)).toBeCloseTo(0.5, 9);
  });

  it('a drain 6 in from a wall makes that facet steep', () => {
    const o = showerSlope(rect(60, 36, centre(6, 18)))!;
    const steep = o.flags.filter((f) => f.kind === 'steep').map((f) => (f as { wall: number }).wall);
    expect(steep).toContain(3);
    expect(steep).not.toContain(1);
  });

  it('flags: rise over the limit, low curb, curbless, outside, holes', () => {
    const big = showerSlope(rect(120, 120, centre(60, 60)))!; // H = 1.25 in
    expect(big.flags.some((f) => f.kind === 'rise')).toBe(false);
    const tight = showerSlope(rect(120, 120, centre(60, 60, { maxRise: 1 * IN })))!;
    expect(tight.flags.find((f) => f.kind === 'rise')).toMatchObject({ rise: 1.25 * IN, limit: 1 * IN });
    const low = showerSlope(rect(60, 36, centre(30, 18, { curb: { wall: 2, height: 1 * IN } })))!;
    expect(low.flags.find((f) => f.kind === 'curb-low')).toMatchObject({ kind: 'curb-low' });
    const open = showerSlope(rect(60, 36, centre(30, 18, { curb: null })))!;
    expect(open.flags.find((f) => f.kind === 'curbless')).toMatchObject({ recess: open.rise });
    const out = showerSlope(rect(60, 36, centre(70, 18)))!;
    expect(out.ok).toBe(false);
    expect(out.flags.map((f) => f.kind)).toContain('outside');
    const holed: Room = {
      width: 60 * IN,
      height: 36 * IN,
      shape: { boundary: ring([[0, 0], [60, 0], [60, 36], [0, 36]]), holes: [ring([[50, 2], [58, 2], [58, 10], [50, 10]])] },
      shower: centre(30, 18),
    };
    expect(showerSlope(holed)!.flags.map((f) => f.kind)).toContain('holes');
  });

  it('an L with the drain in a leg cannot be an envelope (not star-shaped)', () => {
    const L: Room = {
      width: 60 * IN,
      height: 60 * IN,
      shape: { boundary: ring([[0, 0], [60, 0], [60, 24], [24, 24], [24, 60], [0, 60]]), holes: [] },
      shower: centre(50, 12),
    };
    const r2 = showerSlope(L)!;
    expect(r2.ok).toBe(false);
    expect(r2.flags.map((f) => f.kind)).toContain('not-star');
    // In the corner square, it sees every wall.
    const ok = showerSlope({ ...L, shower: centre(12, 12) })!;
    expect(ok.ok).toBe(true);
    expect(ok.lines).toHaveLength(6);
  });

  it('a room without a shower has no slope', () => {
    expect(showerSlope({ width: 1000, height: 1000 })).toBeNull();
  });
});

describe('showerSlope — linear drain', () => {
  const linear = (wall: number, offset: number): ShowerFloor => ({
    drain: { kind: 'linear', wall, offset: offset * IN, length: 32 * IN, width: 2.5 * IN },
    slope: s,
    curb: null,
  });

  it('against the left wall: one plane, H = 60 in × 1/48 at the far wall', () => {
    const r = showerSlope(rect(60, 36, linear(3, 0)))!;
    expect(r.ok).toBe(true);
    expect(r.facets).toHaveLength(1);
    expect(r.rise / IN).toBeCloseTo(60 / 48, 9);
    expect(r.lines).toHaveLength(0);
    expect(r.heightAt({ x: 30 * IN, y: 10 * IN }) / IN).toBeCloseTo(30 / 48, 9);
    // a plane rising from 0 to H: mean height H/2
    const A = 60 * 36 * IN * IN;
    expect(r.volume).toBeCloseTo(A * (r.rise / 2) + A * MIN_BED, -1);
    // curbless entry is the far wall's rise
    expect(r.flags.find((f) => f.kind === 'curbless')).toMatchObject({ recess: r.rise });
    // the channel: centred along the wall, 32 in long
    const line = (r.drain as { line: [{ x: number; y: number }, { x: number; y: number }] }).line;
    expect(Math.abs(line[1].y - line[0].y) / IN).toBeCloseTo(32, 6);
  });

  it('across the middle: two planes meeting at the channel', () => {
    const r = showerSlope(rect(60, 36, linear(3, 30)))!;
    expect(r.facets).toHaveLength(2);
    expect(r.rise / IN).toBeCloseTo(30 / 48, 9);
    expect(r.heightAt({ x: 30 * IN, y: 5 * IN })).toBeCloseTo(0, 9);
    expect(r.facets[0].grad.x).toBeCloseTo(-r.facets[1].grad.x, 12);
  });

  it('a curb on a wall the floor rises along: the water goes over its lowest point', () => {
    const r = showerSlope(rect(60, 36, { ...linear(3, 0), curb: { wall: 0, height: 2 * IN } }))!;
    expect(r.curb!.floorRise).toBeCloseTo(0, 9);
    expect(r.curb!.aboveDrain / IN).toBeCloseTo(2, 9);
    expect(r.flags.some((f) => f.kind === 'curb-low')).toBe(false);
  });

  it('a wall index that is not in the outline is a bad wall — for the drain and for the curb', () => {
    expect(showerSlope(rect(60, 36, linear(7, 0)))!.flags).toContainEqual({ kind: 'bad-wall', what: 'drain' });
    expect(showerSlope(rect(60, 36, { ...linear(3, 0), curb: { wall: 9, height: 100 } }))!.flags).toContainEqual({ kind: 'bad-wall', what: 'curb' });
  });
});

