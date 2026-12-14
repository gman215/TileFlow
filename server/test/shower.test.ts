import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateProjectSchema, UpdateProjectSchema, ShowerSchema } from '../src/validation.js';

// 016 — a shower floor on the room.
const project = {
  name: 'Shower',
  room: { width: 1524, height: 914.4, unit: 'feet' },
  tileConfig: { width: 50.8, height: 50.8, grout: 1.6, pattern: 'grid', alpha: 0.7, beta: 0.3 },
};
const centre = { drain: { kind: 'centre', at: { x: 762, y: 457.2 }, size: 101.6, setOut: 'joint' }, slope: 1 / 48, curb: { wall: 2, height: 101.6 } };
const linear = { drain: { kind: 'linear', wall: 3, offset: 0, length: 812.8, width: 63.5 }, slope: 1 / 48, curb: null, maxRise: 38.1 };

test('accepts centre and linear showers, and null to clear one', () => {
  assert.deepEqual(ShowerSchema.parse(centre), centre);
  assert.deepEqual(ShowerSchema.parse(linear), linear);
  assert.equal(CreateProjectSchema.safeParse({ ...project, room: { ...project.room, shower: centre } }).success, true);
  assert.equal(UpdateProjectSchema.safeParse({ room: { ...project.room, shower: null } }).success, true);
});

test('a pre-016 payload still validates', () => {
  assert.equal(CreateProjectSchema.safeParse(project).success, true);
});

const bad: [string, unknown][] = [
  ['a slope of 1 in 1', { ...centre, slope: 1 }],
  ['an unknown drain', { ...centre, drain: { kind: 'round', at: { x: 0, y: 0 }, size: 100 } }],
  ['a huge grate', { ...centre, drain: { ...centre.drain, size: 5000 } }],
  ['a fractional wall', { ...linear, drain: { ...linear.drain, wall: 1.5 } }],
  ['an unknown field', { ...centre, colour: 'red' }],
];
for (const [what, shower] of bad) {
  test(`refuses ${what}`, () => {
    const r = CreateProjectSchema.safeParse({ ...project, room: { ...project.room, shower } });
    assert.equal(r.success, false);
    assert.equal(r.error!.issues[0].path[0], 'room');
  });
}
