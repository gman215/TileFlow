import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlanSchema } from '../src/validation.js';

// 031 — a border, rug and shower on a floor-plan room.
const tileConfig = { width: 300, height: 300, grout: 3, pattern: 'grid' };
const base = { id: 'r1', name: 'Bath', seed: { x: 0, y: 0 }, holes: [], expansionGap: 0, tileConfig, alignment: 'optimize', weights: { alpha: 0.7, beta: 0.3 } };
const plan = (extra: object) => ({ version: 2, nodes: [], walls: [], assemblies: [], groups: [], rooms: [{ ...base, ...extra }] });
const band = { width: 150, height: 75, rows: 1, corners: 'mitre' };
const mix = {
  border: { ...band, inset: 0 },
  inlay: { x: 250000, y: -3000, width: 900, height: 1200, tile: { width: 200, height: 200, pattern: 'grid' }, alignment: 'center-tile', frame: band },
};
const wall = { id: 'w-not-in-this-plan', near: { x: 10, y: 20 } };
const centre = { drain: { kind: 'centre', at: { x: 250000, y: 0 }, size: 100, setOut: 'joint' }, slope: 1 / 48, curb: { wall, height: 100 } };
const linear = { drain: { kind: 'linear', wall, offset: 50, length: 800, width: 60 }, slope: 1 / 48, curb: { wall: null, height: 100 } };

const kept = (extra: object) => PlanSchema.parse(plan(extra)).rooms[0];

test('keeps a border, a rug far from the origin, and both kinds of shower', () => {
  assert.deepEqual(kept({ mix }), { ...base, mix });
  assert.deepEqual(kept({ shower: centre }), { ...base, shower: centre });
  // A deleted or lost wall must not make the project unsavable.
  assert.deepEqual(kept({ shower: linear }), { ...base, shower: linear });
});

test('a plan from before 031 is unchanged', () => {
  assert.deepEqual(kept({}), base);
});

const bad: [string, object][] = [
  ['an unknown field in the mix', { mix: { ...mix, colour: 'red' } }],
  ['a zero-wide band', { mix: { border: { ...band, width: 0, inset: 0 } } }],
  ['a wall by index', { shower: { ...centre, curb: { wall: 2, height: 100 } } }],
  ['a wall without its place', { shower: { ...linear, drain: { ...linear.drain, wall: { id: 'w' } } } }],
  ['a slope of 1 in 1', { shower: { ...centre, slope: 1 } }],
];
for (const [what, extra] of bad) test(`refuses ${what}`, () => assert.equal(PlanSchema.safeParse(plan(extra)).success, false));
