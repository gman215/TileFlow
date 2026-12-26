import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UpdateProjectSchema } from '../src/validation.js';

// 043 — a wall's sloped top, saved in `Project.walls`.

const run = (top?: unknown) => ({
  id: 'run1',
  name: 'Attic',
  panels: [{ id: 'p1', width: 3048, height: 2438.4, features: [], ...(top ? { top } : {}) }],
  tileConfig: { width: 600, height: 300, grout: 2, pattern: 'offset-1/3' },
  alignment: 'center-tile',
  weights: { alpha: 0.7, beta: 0.3 },
});
const parse = (top?: unknown) => UpdateProjectSchema.safeParse({ walls: [run(top)] });
const slope = { kind: 'slope', low: 'right', to: 1219.2 };
const peak = { kind: 'peak', left: 1500, right: 0 };

test('keeps every field of the top, and a level wall as it was', () => {
  // The last: a plan wall that got shorter than its top. It lays level; it must still save.
  for (const t of [undefined, slope, { ...slope, low: 'left', to: 0, flat: 914.4 }, { ...slope, to: 2438.4 }, peak, { ...peak, at: 1000.5 }, { ...slope, flat: 9000 }, { ...peak, at: 9000 }]) {
    const r = parse(t);
    assert.equal(r.success, true);
    assert.deepEqual(r.data!.walls, [run(t)]);
  }
});

const bad: [string, unknown][] = [
  ['a kind that is none', { ...slope, kind: 'curve' }],
  ['a low end that is none', { ...slope, low: 'middle' }],
  ['no low height', { ...slope, to: undefined }],
  ['a low end over the high one', { ...slope, to: 2500 }],
  ['a side over the peak', { ...peak, right: 2500 }],
  ['a negative height', { ...peak, left: -1 }],
  ['a peak that is not a number', { ...peak, at: '1000' }],
  ['an unknown field', { ...slope, price: 5 }],
];
for (const [what, t] of bad) test(`refuses ${what}`, () => assert.equal(parse(t).success, false));

const withCap = (cap: unknown) => {
  const r = run();
  return { ...r, panels: [{ ...r.panels[0], cap }] };
};
const cap = { on: true, depth: 127, tile: { width: 50, height: 50, grout: 3, pattern: 'grid' }, against: { left: true, right: false }, plainBack: true };
test('keeps every field of a half wall’s cap, and refuses what is not one', () => {
  for (const c of [cap, { on: false, depth: 125 }]) {
    const r = UpdateProjectSchema.safeParse({ walls: [withCap(c)] });
    assert.equal(r.success, true);
    assert.deepEqual(r.data!.walls, [withCap(c)]);
  }
  for (const c of [{ ...cap, depth: 0 }, { on: true }, { ...cap, price: 1 }, { ...cap, against: { back: true } }]) assert.equal(UpdateProjectSchema.safeParse({ walls: [withCap(c)] }).success, false);
});
