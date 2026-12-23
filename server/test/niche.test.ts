import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UpdateProjectSchema } from '../src/validation.js';

// 032 — a niche's inside, saved on the niche in `Project.walls`.

const niche = { id: 'n1', kind: 'niche', x: 600, y: 1200, width: 300, height: 600 };
const run = (feature: Record<string, unknown>) => ({
  id: 'run1',
  name: 'Shower',
  panels: [{ id: 'p1', width: 1500, height: 2400, features: [feature] }],
  tileConfig: { width: 600, height: 300, grout: 2, pattern: 'offset-1/3' },
  alignment: 'center-tile',
  weights: { alpha: 0.7, beta: 0.3 },
});
const tile = { width: 50.8, height: 50.8, grout: 3.175, pattern: 'grid' };
const parse = (feature: Record<string, unknown>) => UpdateProjectSchema.safeParse({ walls: [run(feature)] });

test('keeps every field of the inside, and a niche without one as it was', () => {
  for (const f of [niche, { ...niche, interior: { tiled: false, depth: 89 } }, { ...niche, interior: { tiled: true, depth: 88.9, tile, shelves: [200, 420], shelfThickness: 19.05 } }]) {
    const r = parse(f);
    assert.equal(r.success, true);
    // Unknown keys are dropped without a word, so equality is the check.
    assert.deepEqual(r.data!.walls, [run(f)]);
  }
});

const bad: [string, Record<string, unknown>][] = [
  ['no depth', { tiled: true }],
  ['a zero depth', { tiled: true, depth: 0 }],
  ['a depth past a wall', { tiled: true, depth: 1001 }],
  ['a depth that is not a number', { tiled: true, depth: '89' }],
  ['no choice', { depth: 89 }],
  ['four shelves', { tiled: true, depth: 89, shelves: [100, 200, 300, 400] }],
  ['a shelf below the niche', { tiled: true, depth: 89, shelves: [-10] }],
  ['a tile with no size', { tiled: true, depth: 89, tile: { ...tile, width: 0 } }],
  ['an unknown pattern', { tiled: true, depth: 89, tile: { ...tile, pattern: 'zigzag' } }],
  ['an unknown field', { tiled: true, depth: 89, price: 5 }],
];
for (const [what, interior] of bad) test(`refuses ${what}`, () => assert.equal(parse({ ...niche, interior }).success, false));

test('refuses an inside on anything but a niche', () => {
  assert.equal(parse({ ...niche, kind: 'window', interior: { tiled: true, depth: 89 } }).success, false);
});
