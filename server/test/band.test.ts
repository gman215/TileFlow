import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UpdateProjectSchema } from '../src/validation.js';

// 038 — a run's accent band, saved on the run in `Project.walls`.

const tile = { width: 304.8, height: 76.2, grout: 3.175, pattern: 'grid' };
const band = { on: true, bottom: 1219.2, rows: 1, tile };
const run = (more: Record<string, unknown>) => ({
  id: 'run1',
  name: 'Shower',
  panels: [{ id: 'p1', width: 1500, height: 2400, features: [] }],
  tileConfig: { width: 600, height: 300, grout: 2, pattern: 'offset-1/3' },
  alignment: 'center-tile',
  weights: { alpha: 0.7, beta: 0.3 },
  ...more,
});
const parse = (more: Record<string, unknown>) => UpdateProjectSchema.safeParse({ walls: [run(more)] });

test('keeps every field of the band, and a run without one as it was', () => {
  for (const more of [{}, { band }, { band: { ...band, on: false, bottom: 0, rows: 12, tile: { ...tile, grout: 0, pattern: 'checkerboard' } } }]) {
    const r = parse(more);
    assert.equal(r.success, true);
    // Unknown keys are dropped without a word, so equality is the check.
    assert.deepEqual(r.data!.walls, [run(more)]);
  }
});

const bad: [string, unknown][] = [
  ['no switch', { ...band, on: undefined }],
  ['a height below the wall', { ...band, bottom: -1 }],
  ['a height that is not a number', { ...band, bottom: '48' }],
  ['no rows', { ...band, rows: 0 }],
  ['half a row', { ...band, rows: 1.5 }],
  ['thirteen rows', { ...band, rows: 13 }],
  ['no tile', { ...band, tile: undefined }],
  ['a tile with no size', { ...band, tile: { ...tile, height: 0 } }],
  ['a pattern with no level rows', { ...band, tile: { ...tile, pattern: 'herringbone' } }],
  ['an unknown field', { ...band, price: 5 }],
  ['null', null],
];
for (const [what, b] of bad) test(`refuses ${what}`, () => assert.equal(parse({ band: b }).success, false));
