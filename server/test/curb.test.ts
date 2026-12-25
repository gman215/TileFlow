import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UpdateProjectSchema } from '../src/validation.js';

// 039 — a curb's tile, saved beside the shower.

const shower = { drain: { kind: 'centre', at: { x: 700, y: 450 }, size: 100, setOut: 'joint' }, slope: 1 / 48, curb: { wall: 2, height: 100 } };
const curbTile = { on: true, width: 125 };
const tile = { width: 50, height: 50, grout: 3, pattern: 'hexagon' };
const room = (more: object) => ({ width: 1500, height: 900, unit: 'mm', shower, ...more });
const parse = (more: object) => UpdateProjectSchema.safeParse({ room: room(more) });

test('keeps every field, and a shower without one as it was', () => {
  for (const more of [{}, { curbTile }, { curbTile: { on: false, width: 90, length: 700, tile } }]) {
    const r = parse(more);
    assert.equal(r.success, true);
    // Unknown keys are dropped without a word, so equality is the check.
    assert.deepEqual(r.data!.room, room(more));
  }
});

for (const [what, c] of [
  ['no switch', { width: 125 }],
  ['no width', { on: true, width: 0 }],
  ['a length that is none', { ...curbTile, length: 0 }],
  ['a tile with no size', { ...curbTile, tile: { ...tile, width: 0 } }],
  ['an unknown field', { ...curbTile, price: 5 }],
] as [string, unknown][])
  test(`refuses ${what}`, () => assert.equal(parse({ curbTile: c }).success, false));
