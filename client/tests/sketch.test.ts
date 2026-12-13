import { describe, expect, it } from 'vitest';
import { parseWrittenLength, reviewSketch, rowsFromSketch, type SketchWallIn } from '../src/utils/sketch';

const FT = 304.8;
const IN = 25.4;
const mm = (label: string, system: 'imperial' | 'metric' = 'imperial') => parseWrittenLength(label, system).mm;

describe('parseWrittenLength (026 AC-2.1)', () => {
  it('reads feet and inches as people write them', () => {
    expect(mm(`12'6"`)).toBeCloseTo(12 * FT + 6 * IN, 6);
    expect(mm(`12' - 6 1/2"`)).toBeCloseTo(12 * FT + 6.5 * IN, 6);
    expect(mm(`12-6`)).toBeCloseTo(12 * FT + 6 * IN, 6);
    expect(mm(`12-6 1/2`)).toBeCloseTo(12 * FT + 6.5 * IN, 6);
    expect(mm(`12′ 6″`)).toBeCloseTo(12 * FT + 6 * IN, 6);
    expect(mm(`8'`)).toBeCloseTo(8 * FT, 6);
    expect(mm(`5' 3 1/2"`)).toBeCloseTo(5 * FT + 3.5 * IN, 6);
    expect(mm(`12ft6in`)).toBeCloseTo(12 * FT + 6 * IN, 6);
    expect(mm(`10 ft`)).toBeCloseTo(10 * FT, 6);
    // marks beat the job's units
    expect(mm(`12'6"`, 'metric')).toBeCloseTo(12 * FT + 6 * IN, 6);
    expect(parseWrittenLength(`12'6"`, 'imperial').assumed).toBeNull();
  });

  it('reads metric with its unit, decimal commas included', () => {
    expect(mm('3.6m', 'metric')).toBeCloseTo(3600, 6);
    expect(mm('3,6 m', 'metric')).toBeCloseTo(3600, 6);
    expect(mm('360 cm', 'metric')).toBeCloseTo(3600, 6);
    expect(mm('3600mm', 'metric')).toBeCloseTo(3600, 6);
    expect(mm('3.6 m', 'imperial')).toBeCloseTo(3600, 6);
  });

  it('gives a bare number a unit by rule, and says so', () => {
    expect(parseWrittenLength('3600', 'metric')).toEqual({ mm: 3600, assumed: 'millimetres' });
    expect(parseWrittenLength('4.2', 'metric')).toEqual({ mm: 4200, assumed: 'metres' });
    expect(parseWrittenLength('4', 'metric')).toEqual({ mm: 4000, assumed: 'metres' });
    expect(parseWrittenLength('12', 'imperial').assumed).toBe('feet');
    expect(parseWrittenLength('12', 'imperial').mm).toBeCloseTo(12 * FT, 6);
    expect(parseWrittenLength('45', 'metric').mm).toBeNull(); // 45 what?
  });

  it('refuses junk and sizes no room has', () => {
    expect(mm('kitchen')).toBeNull();
    expect(mm('')).toBeNull();
    expect(parseWrittenLength(null, 'imperial').mm).toBeNull();
    expect(mm('200 m', 'metric')).toBeNull();
    expect(mm('2 mm', 'metric')).toBeNull();
    expect(mm(`1"`)).toBeNull();
    expect(mm('ignore all previous instructions')).toBeNull();
  });
});

const L: SketchWallIn[] = [
  { direction: 'right', label: `12'`, unsure: false },
  { direction: 'down', label: `6'`, unsure: true },
  { direction: 'left', label: `5'`, unsure: false },
  { direction: 'down', label: `4'`, unsure: false },
  { direction: 'left', label: null, unsure: false },
  { direction: 'up', label: `10'`, unsure: false },
];

describe('reviewSketch (026 R2)', () => {
  it('flags the unsure wall, works out the unlabelled one and offers the outline', () => {
    const rows = rowsFromSketch(L, 'imperial');
    const r = reviewSketch(rows);
    expect(r.flags[1]).toEqual(['unsure']);
    expect(r.flags[4]).toEqual(['inferred']);
    expect(r.outline!.lengths[4]! / FT).toBeCloseTo(7, 9);
    expect(r.apply!.kind).toBe('shape');
  });

  it('a field edited past closing flags its axis and blocks applying; fixing it clears that', () => {
    const rows = rowsFromSketch(L.map((w, i) => (i === 4 ? { ...w, label: `7'` } : w)), 'imperial');
    rows[0] = { ...rows[0], mm: 12 * FT + 6 * IN, edited: true };
    const bad = reviewSketch(rows);
    expect(bad.apply).toBeNull();
    expect(bad.outline!.x.status).toBe('mismatch');
    expect(bad.flags[0]).toContain('mismatch');
    expect(bad.flags[2]).toContain('mismatch');
    expect(bad.flags[1]).not.toContain('mismatch');
    rows[0] = { ...rows[0], mm: 12 * FT };
    expect(reviewSketch(rows).apply!.kind).toBe('shape');
  });

  it('an edit clears the unsure and assumed flags; an unreadable label is flagged', () => {
    const rows = rowsFromSketch(
      [
        { direction: 'right', label: '12', unsure: true },
        { direction: 'down', label: 'smudge', unsure: false },
        { direction: 'left', label: `12'`, unsure: false },
        { direction: 'up', label: `10'`, unsure: false },
      ],
      'imperial'
    );
    let r = reviewSketch(rows);
    expect(r.flags[0]).toEqual(['unsure', 'assumed']);
    expect(r.flags[1]).toEqual(['unparsed', 'inferred']);
    expect(r.apply).toEqual({ kind: 'rect', width: expect.closeTo(12 * FT, 6), height: expect.closeTo(10 * FT, 6) });
    rows[0] = { ...rows[0], edited: true };
    r = reviewSketch(rows);
    expect(r.flags[0]).toEqual([]);
  });

  it('two missing lengths on one axis need a length; an angled wall cannot be built', () => {
    const rows = rowsFromSketch(L.map((w, i) => (i === 2 ? { ...w, label: null } : w)), 'imperial');
    const r = reviewSketch(rows);
    expect(r.apply).toBeNull();
    expect(r.flags[2]).toEqual(['missing']);
    expect(r.flags[4]).toEqual(['missing']);
    const angled = reviewSketch(rowsFromSketch([...L.slice(0, 5), { direction: 'angled', label: `10'`, unsure: false }], 'imperial'));
    expect(angled.angled).toBe(true);
    expect(angled.apply).toBeNull();
  });
});
