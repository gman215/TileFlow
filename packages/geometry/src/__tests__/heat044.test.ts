import { describe, expect, it } from 'vitest';
import {
  FT2, HEAT_SYSTEMS, heatBeds, heatNeeds, heatPlan, heatSizes, heatZone, largestFit, membranePacks, MM_PER_FOOT as FT, MM_PER_INCH as IN, runSpacing, thermostatsFor, thinsetNeeds,
  type HeatPlan, type HeatSpec, type HeatSize, type KeepOut, type Polygon, type Room, type Vec2,
} from '../index';

// 044 — electric floor heating. The sums in the comments are done by hand, in inches.

const spec = (p: Partial<HeatSpec> = {}): HeatSpec => ({ on: true, system: 'cable-warmup', volts: 120, ...p });
const rect = (kind: KeepOut['kind'], x: number, y: number, width: number, height: number): KeepOut => ({ kind, x: x * IN, y: y * IN, width: width * IN, height: height * IN });
const poly = (pts: number[][], unit = IN): Polygon => ({ vertices: pts.map(([x, y]) => ({ x: x * unit, y: y * unit })) });
const drawn = (pts: number[][], unit = IN, holes: number[][][] = []): Room => {
  const boundary = poly(pts, unit);
  const xs = boundary.vertices.map((v) => v.x);
  const ys = boundary.vertices.map((v) => v.y);
  return { width: Math.max(...xs), height: Math.max(...ys), shape: { boundary, holes: holes.map((h) => poly(h, unit)) } };
};
const sqin = (mm2: number) => mm2 / IN ** 2;
const ft2 = (mm2: number) => mm2 / FT2;
const chosen = (p: HeatPlan) => p.picks.map((x) => [x.size.model, x.count]);

// 8 × 10 ft, the tub in one corner along the 8 ft wall, the vanity in the corner across from it.
const BATH: Room = { width: 96 * IN, height: 120 * IN };
const FIXTURES = [rect('tub', 0, 0, 60, 30), rect('vanity', 48, 99, 48, 21)];

describe('hand checks', () => {
  it('8 × 10 ft bathroom, a 5 × 2.5 ft tub and a 4 × 1.75 ft vanity', () => {
    // 2 in off every wall: 92 × 116 = 10 672. In its corner the tub and its 2 in take 60 × 30 of that (62 − 2 by 32 − 2)
    // = 1 800, the vanity 48 × 21 = 1 008. 10 672 − 1 800 − 1 008 = 7 864 in² = 54.61 ft².
    const p = heatPlan({ ...BATH, heat: spec({ keepOuts: FIXTURES }) })!;
    expect(sqin(p.zone.areaMm2)).toBeCloseTo(7864, 1);
    expect(ft2(p.zone.floorMm2)).toBeCloseTo(80, 6);
    // 3 pegs: 5, 10, 15, 20, 25, 30, 40, 50, 60 … Two of them make 55 or 50: 50 in one piece.
    expect(chosen(p)).toEqual([['NADCM-C-120-655', 1]]);
    expect([p.watts, p.thermostats, p.over]).toEqual([655, 1, false]);
    expect(p.amps).toBeCloseTo(5.458, 3);
    expect(ft2(p.unheatedMm2)).toBeCloseTo(30, 6);
    expect(p.single).toBeNull();
  });

  it('the same bathroom with the other two makers’ sizes', () => {
    // 3 studs: 51.4 alone. In two: 42.7 + 10.7 = 53.4, 37.5 + 16 = 53.5, 32 + 21.3 = 53.3, 26.7 + 26.7 = 53.4. So 53.5.
    const s = heatPlan({ ...BATH, heat: spec({ system: 'cable-schluter', keepOuts: FIXTURES }) })!;
    expect(chosen(s)).toEqual([['DHE HK 120 38', 1], ['DHE HK 120 16', 1]]);
    expect(ft2(s.heatedMm2)).toBeCloseTo(53.5, 6);
    expect(s.watts).toBe(475 + 203);
    expect(s.single!.picks[0].size.model).toBe('DHE HK 120 51');
    // One only, as asked.
    expect(chosen(heatPlan({ ...BATH, heat: spec({ system: 'cable-schluter', one: true, keepOuts: FIXTURES }) })!)).toEqual([['DHE HK 120 51', 1]]);
    // Mesh: 50 (its roll 20 in × 29 ft is 48.3); 40 + 12 is 40 + 13.3 by its roll, 53.3, and states 52.
    const n = heatPlan({ ...BATH, heat: spec({ system: 'mesh-nuheat', keepOuts: FIXTURES }) })!;
    expect(chosen(n)).toEqual([['N1M040', 1], ['N1M012', 1]]);
    expect(ft2(n.heatedMm2)).toBeCloseTo(52, 6);
  });

  it('an L: 12 × 6 ft with 7 × 4 ft below', () => {
    // 2 in off: 140 × 68 above = 9 520; below it 80 wide (84 − 4) by 48 (from 70 to 118) = 3 840. 13 360 in² = 92.78 ft².
    const p = heatPlan({ ...drawn([[0, 0], [12, 0], [12, 6], [7, 6], [7, 10], [0, 10]], FT), heat: spec() })!;
    expect(p.zone.parts).toHaveLength(1);
    expect(sqin(p.zone.areaMm2)).toBeCloseTo(13360, 1);
    expect(chosen(p)).toEqual([['NADCM-C-120-1180', 1]]);
    expect(ft2(p.heatedMm2)).toBeCloseTo(90, 6);
  });

  it('a room too small for any size buys nothing', () => {
    // 24 × 24 less 2 in all round: 20 × 20 = 400 in² = 2.78 ft². The smallest is 5.
    const room = { width: 24 * IN, height: 24 * IN, heat: spec() };
    const p = heatPlan(room)!;
    expect(sqin(p.zone.areaMm2)).toBeCloseTo(400, 1);
    expect([p.picks, p.watts, p.thermostats]).toEqual([[], 0, 0]);
    expect(heatNeeds([{ id: 'r', spec: room.heat, plan: p }])).toEqual([]);
    expect(heatBeds([{ id: 'r', spec: room.heat, plan: p }])).toEqual([]);
  });

  it('two keep-outs that overlap come off once', () => {
    // 36 × 24 at 24 and at 48: together 60 × 24, with 2 in round it 64 × 28 = 1 792. 10 672 − 1 792 = 8 880.
    const both = [rect('island', 24, 40, 36, 24), rect('other', 48, 40, 36, 24)];
    expect(sqin(heatPlan({ ...BATH, heat: spec({ keepOuts: both }) })!.zone.areaMm2)).toBeCloseTo(8880, 1);
    // Twice the same one is one; so is a keep-out on a cut-out.
    expect(sqin(heatPlan({ ...BATH, heat: spec({ keepOuts: [both[0], both[0]] }) })!.zone.areaMm2)).toBeCloseTo(10672 - 40 * 28, 1);
    const cut = drawn([[0, 0], [96, 0], [96, 120], [0, 120]], IN, [[[24, 40], [60, 40], [60, 64], [24, 64]]]);
    const p = heatPlan({ ...cut, heat: spec({ keepOuts: [both[0]] }) })!;
    expect(sqin(p.zone.areaMm2)).toBeCloseTo(10672 - 40 * 28, 1);
    expect(sqin(p.zone.floorMm2)).toBeCloseTo(96 * 120 - 36 * 24, 1);
  });
});

describe('the zone', () => {
  const zone = (room: Room, over: Partial<HeatSpec> = {}, blocked?: Polygon[]) => heatZone(room, spec(over), { clearance: 2 * IN, spacing: 3.6 * IN, blocked });
  const dumbbell = (neck: number) => drawn([[0, 0], [48, 0], [48, 24], [72, 24], [72, 0], [120, 0], [120, 48], [72, 48], [72, 24 + neck], [48, 24 + neck], [48, 48], [0, 48]]);

  it('does not join two parts through a gap too narrow for a run', () => {
    // 6 in less 2 either side is 2: under a run's 3.6. Each end is 44 × 44.
    const p = zone(dumbbell(6));
    expect(p.parts.map((x) => Math.round(sqin(x.areaMm2)))).toEqual([1936, 1936]);
    expect(zone(dumbbell(3)).parts).toHaveLength(2);
    // 12 in leaves 8, enough: one part, with 28 × 8 between the ends.
    const w = zone(dumbbell(12));
    expect(w.parts).toHaveLength(1);
    expect(sqin(w.areaMm2)).toBeCloseTo(2 * 1936 + 28 * 8, 1);
  });

  it('fits each part on its own', () => {
    // 1 936 in² = 13.44 ft²: 10 in each, not the 25 the two would take together.
    const p = heatPlan({ ...dumbbell(6), heat: spec() })!;
    expect(chosen(p)).toEqual([['NADCM-C-120-130', 2]]);
    expect(p.fits).toHaveLength(2);
  });

  it('leaves out a strip beside a fixture that is too narrow for a run', () => {
    // 7 in between an island and the wall: 3 in left.
    const p = zone(BATH, { keepOuts: [rect('island', 7, 30, 40, 60)] });
    expect(sqin(p.areaMm2)).toBeCloseTo(10672 - (49 - 2) * 64, 1);
  });

  it('takes a neighbour’s curb off', () => {
    expect(sqin(zone(BATH, {}, [poly([[0, 118], [96, 118], [96, 125], [0, 125]])]).areaMm2)).toBeCloseTo(92 * 114, 1);
  });

  it('is never nearer than the clearance to anything, at any angle', () => {
    const rooms = [
      drawn([[0, 20], [60, 0], [130, 50], [70, 60], [110, 130], [0, 100]]),
      drawn([[0, 0], [150, 0], [150, 100], [80, 40], [70, 100], [0, 100]]), // a spike
      drawn(Array.from({ length: 40 }, (_, i) => [60 + 60 * Math.cos((i * Math.PI) / 20), 60 + 60 * Math.sin((i * Math.PI) / 20)]), IN, [[[50, 50], [70, 55], [55, 72]]]),
    ];
    const gap = (p: Vec2, ring: Vec2[]) => Math.min(...ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2));
      return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
    }));
    for (const r of rooms) {
      const z = zone(r);
      expect(z.status).toBe('ok');
      expect(z.areaMm2).toBeGreaterThan(0);
      for (const part of z.parts) for (const ring of [part.outline, ...part.holes]) for (const [i, v] of ring.vertices.entries()) {
        const w = ring.vertices[(i + 1) % ring.vertices.length];
        for (const q of [v, { x: (v.x + w.x) / 2, y: (v.y + w.y) / 2 }]) for (const wall of [r.shape!.boundary, ...r.shape!.holes]) expect(gap(q, wall.vertices)).toBeGreaterThan(2 * IN - 0.01);
      }
    }
  });

  it('works out any outline that can be drawn', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < (Number(process.env.OUTLINES) || 60); n++) {
      const k = 4 + Math.floor(rnd() * 14);
      const pts = Array.from({ length: k }, (_, i) => {
        const r = 40 + rnd() * 80;
        return [130 + r * Math.cos((i * 2 * Math.PI) / k), 130 + r * Math.sin((i * 2 * Math.PI) / k)];
      });
      const keepOuts = Array.from({ length: 4 }, () => rect('other', rnd() * 200, rnd() * 200, 5 + rnd() * 50, 5 + rnd() * 50));
      const z = zone(drawn(pts), { keepOuts });
      expect(z.status).toBe('ok');
      expect(z.areaMm2).toBeLessThan(z.floorMm2);
      // More to keep clear of never leaves more to heat.
      expect(zone(drawn(pts), { keepOuts: keepOuts.slice(1) }).areaMm2).toBeGreaterThan(z.areaMm2 - 700);
    }
  });

  const PAN: Room = { width: 60 * IN, height: 36 * IN, shower: { drain: { kind: 'centre', at: { x: 30 * IN, y: 18 * IN }, size: 4 * IN }, slope: 0.25 / 12, curb: { wall: 2, height: 4 * IN } } };
  it('leaves a sloped shower out until it is asked for, and stays 4 in from its drain', () => {
    expect(heatPlan({ ...PAN, heat: spec() })!.zone).toMatchObject({ status: 'shower', parts: [], areaMm2: 0 });
    // 56 × 32 = 1 792, less the 4 in grate and 4 in round it, 12 × 12: 1 648 in² = 11.4 ft².
    const p = heatPlan({ ...PAN, heat: spec({ shower: true }) })!;
    expect(sqin(p.zone.areaMm2)).toBeCloseTo(1648, 1);
    expect(p.zone.parts[0].holes).toHaveLength(1);
    // Nobody's document says that the user's own cable may go in one.
    expect(heatPlan({ ...PAN, heat: spec({ system: 'own-cable', shower: true, sizes: [{ areaMm2: 10 * FT2, watts: 120 }] }) })!.zone.status).toBe('shower');
  });

  it('a wider clearance counts, a narrower one than the maker’s does not', () => {
    const at = (clearance: number) => sqin(heatPlan({ ...BATH, heat: spec({ clearance }) })!.zone.areaMm2);
    expect(at(6 * IN)).toBeCloseTo(84 * 108, 1);
    expect(at(1 * IN)).toBeCloseTo(10672, 1);
  });
});

describe('the sizes', () => {
  it('are the makers’: watts, length and area agree with each other', () => {
    for (const { id, volts, spacings } of HEAT_SYSTEMS.slice(0, 3)) for (const v of volts) for (const spacing of spacings.length ? spacings : [undefined]) {
      const all = heatSizes(spec({ system: id, volts: v, spacing }));
      expect(all.length).toBeGreaterThan(12);
      all.forEach((s, i) => {
        if (i) expect(s.areaMm2).toBeGreaterThan(all[i - 1].areaMm2);
        const perFt2 = s.watts / ft2(s.areaMm2);
        expect(perFt2).toBeGreaterThan(9);
        expect(perFt2).toBeLessThan(16);
        // Every cable is laid at one spacing, near enough: the makers round to a foot.
        if (s.lengthMm && ft2(s.areaMm2) > 20) expect(s.areaMm2 / s.lengthMm / runSpacing(spec({ system: id, volts: v, spacing }))).toBeCloseTo(1, 1);
      });
    }
    // Schluter, p. 20: three studs are 3.6 in.
    expect(runSpacing(spec({ system: 'cable-schluter' })) / IN).toBeCloseTo(3.63, 1);
  });

  it('a closer spacing covers less, so more cable is bought for the same floor', () => {
    const at = (spacing: HeatSpec['spacing']) => heatPlan({ ...BATH, heat: spec({ spacing, one: true }) })!;
    expect(ft2(at('3').heatedMm2)).toBe(70);
    expect([at('3').watts, at('4').watts]).toEqual([920, 655]); // 74.1 ft²: 70 at 3 pegs; 67 at 4, and 80 is over
  });

  const size = (n: number): HeatSize => ({ model: `${n}`, areaMm2: n * FT2, fitMm2: n * FT2, watts: n * 12 });
  it('is the most that fits, against every combination tried', () => {
    const sizes = [10.7, 16, 21.3, 26.7, 32, 37.5, 42.7, 51.4].map(size);
    for (let cap = 9; cap < 110; cap += 3.37) {
      let best = 0;
      for (let i = -1; i < sizes.length; i++) for (let j = -1; j < sizes.length; j++) for (let k = -1; k < (cap > 2 * 51.4 ? sizes.length : 0); k++) {
        const sum = [i, j, k].reduce((a, n) => a + (n < 0 ? 0 : ft2(sizes[n].areaMm2)), 0);
        if (sum <= cap + 1e-9) best = Math.max(best, sum);
      }
      const got = largestFit(cap * FT2, sizes).reduce((a, p) => a + p.count * ft2(p.size.areaMm2), 0);
      expect(got).toBeCloseTo(best, 6);
      expect(got).toBeLessThanOrEqual(cap + 1e-9);
    }
  });
  it('fits exactly, and never over', () => {
    expect(largestFit(50 * FT2, [size(50)])).toHaveLength(1);
    expect(largestFit(49.99 * FT2, [size(50)])).toEqual([]);
    expect(largestFit(50 * FT2, [size(20), size(30), size(50)]).map((p) => p.size.model)).toEqual(['50']);
    expect(largestFit(300 * FT2, [size(100)])[0].count).toBe(3);
    // The user's own, in square metres.
    const own = heatPlan({ width: 3000, height: 2000, heat: spec({ system: 'own-mat', volts: 240, clearance: 60, sizes: [{ areaMm2: 1.5e6, watts: 225 }, { areaMm2: 2.5e6, watts: 375 }] }) })!;
    expect(own.heatedMm2).toBe(5e6); // 2.88 × 1.88 = 5.41 m²: twice 2.5
    expect(own.watts).toBe(750);
  });

  it('thermostats take whole cables, under 15 A each', () => {
    expect(thermostatsFor([13.1, 1.6])).toEqual({ count: 1, over: false }); // 14.7
    expect(thermostatsFor([8, 7])).toEqual({ count: 2, over: false }); // 15 is not under 15
    expect(thermostatsFor([10, 10, 4, 4])).toEqual({ count: 2, over: false });
    expect(thermostatsFor([16])).toEqual({ count: 1, over: true });
    // Schluter, p. 22: two cables on one at most.
    expect([thermostatsFor([3, 3, 3]).count, thermostatsFor([3, 3, 3], 2).count]).toEqual([1, 2]);
    expect(thermostatsFor([])).toEqual({ count: 0, over: false });
  });
});

describe('what is bought', () => {
  const heated = (id: string, w: number, h: number, p: Partial<HeatSpec> = {}) => {
    const s = spec(p);
    return { id, spec: s, plan: heatPlan({ width: w * FT, height: h * FT, heat: s })! };
  };
  it('one line a model for the job, the membrane packed once', () => {
    // 8 × 10: 74.1 → 70. 5 × 8: 56 × 92 = 35.8 → 35? No such size: 30 + 5 = 35, in two.
    const rooms = [heated('a', 8, 10), heated('b', 5, 8), heated('c', 8, 10)];
    const needs = heatNeeds(rooms);
    expect(needs.map((n) => [n.item, n.qty, n.places.join()])).toEqual([
      ['heater', 2, 'a,c'], ['heater', 1, 'b'], ['heater', 1, 'b'], ['thermostat', 3, 'a,b,c'],
      ['heat-membrane', 1, 'a,b,c'], ['heat-membrane', 1, 'a,b,c'],
    ]);
    // 80 + 40 + 80 = 200 ft², 220 with cuts: a roll of 150, and a box of 71.8 for the other 70.
    expect(needs.flatMap((n) => (n.item === 'heat-membrane' ? [Math.round(n.needMm2 / FT2)] : []))).toEqual([220, 220]);
    expect(membranePacks(200, 150, 71.8)).toEqual({ large: 1, small: 1 });
  });
  it('whole rolls and sheets, never a roll’s worth of sheets', () => {
    expect(membranePacks(80, 134.5, 8.4)).toEqual({ large: 0, small: 10 }); // 9.52
    expect(membranePacks(84, 134.5, 8.4)).toEqual({ large: 0, small: 10 });
    expect(membranePacks(130, 134.5, 8.4)).toEqual({ large: 1, small: 0 }); // not 16 sheets, 134.4 ft²
    expect(membranePacks(134.5, 134.5, 8.4)).toEqual({ large: 1, small: 0 });
  });
  it('sensors only where no box counted already has them', () => {
    const items = (p: Partial<HeatSpec>) => heatNeeds([heated('a', 8, 10, p)]).filter((n) => n.item === 'sensor').map((n) => [n.qty, n.item === 'sensor' && n.spare]);
    expect(items({})).toEqual([]);
    expect(items({ spare: true })).toEqual([[1, true]]);
    expect(items({ system: 'cable-schluter', spare: true })).toEqual([]);
    const own = { system: 'own-cable' as const, sizes: [{ areaMm2: 50 * FT2, watts: 600 }] };
    expect(items(own)).toEqual([[1, false]]);
    expect(items({ ...own, spare: true })).toEqual([[1, false], [1, true]]);
  });
  it('a mat needs no membrane; both need more thinset', () => {
    expect(heatNeeds([heated('a', 8, 10, { system: 'mesh-nuheat' })]).map((n) => n.item)).toEqual(['heater', 'heater', 'thermostat']); // 60 + 12 in 74.1 ft²
    const bags = (p: Partial<HeatSpec>) => thinsetNeeds(heatBeds([heated('a', 8, 10, p)]), {}).reduce((a, n) => a + n.bags, 0);
    // 80 ft²: 0.8 of a bag under the membrane, and 80/30 − 80/38 = 0.561 in its studs. Over a mat, 80/25 = 3.2.
    expect(bags({})).toBeCloseTo(1.361, 3);
    expect(bags({ system: 'mesh-nuheat' })).toBeCloseTo(3.2, 6);
  });
  it('off is nothing at all', () => {
    expect(heatPlan({ ...BATH, heat: spec({ on: false }) })).toBeNull();
    expect(heatPlan(BATH)).toBeNull();
  });
});
