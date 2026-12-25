import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UpdateProjectSchema } from '../src/validation.js';

// 039 — a bench, saved on its wall in `Project.walls`.

const tile = { width: 50, height: 50, grout: 3, pattern: 'hexagon' };
const bench = { on: true, side: 'left', offset: 0, height: 450, depth: 380 };
const run = (b?: unknown) => ({
  id: 'run1',
  name: 'Shower',
  panels: [{ id: 'p1', width: 1500, height: 2400, features: [], ...(b ? { bench: b } : {}) }],
  tileConfig: { width: 600, height: 300, grout: 2, pattern: 'offset-1/3' },
  alignment: 'center-tile',
  weights: { alpha: 0.7, beta: 0.3 },
});
const parse = (b?: unknown) => UpdateProjectSchema.safeParse({ walls: [run(b)] });

test('keeps every field of the bench, and a wall without one as it was', () => {
  for (const b of [undefined, bench, { ...bench, on: false, side: 'right', offset: 25.4, width: 700, slab: 20, tile, against: { left: true, right: false } }]) {
    const r = parse(b);
    assert.equal(r.success, true);
    // Unknown keys are dropped without a word, so equality is the check.
    assert.deepEqual(r.data!.walls, [run(b)]);
  }
});

const bad: [string, unknown][] = [
  ['no switch', { ...bench, on: undefined }],
  ['a side that is none', { ...bench, side: 'middle' }],
  ['no height', { ...bench, height: 0 }],
  ['no depth', { ...bench, depth: undefined }],
  ['a width that is not a number', { ...bench, width: '700' }],
  ['a negative distance', { ...bench, offset: -1 }],
  ['a slab 1 m thick', { ...bench, slab: 1000 }],
  ['a tile with no size', { ...bench, tile: { ...tile, height: 0 } }],
  ['an unknown field', { ...bench, price: 5 }],
];
for (const [what, b] of bad) test(`refuses ${what}`, () => assert.equal(parse(b).success, false));
