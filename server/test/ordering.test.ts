import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateProjectSchema, UpdateProjectSchema } from '../src/validation.js';

// 015 — order buffers and attic stock, saved with the project (AC-5.1).

const base = {
  name: 'Bathroom',
  room: { width: 3000, height: 2000 },
  tileConfig: { width: 300, height: 600 },
};
const ordering = {
  rooms: { room: 15, r_abc: 0 },
  runs: { run1: 50 },
  attic: { '300x600': { count: 1, unit: 'boxes' }, '300x300|1': { count: 6, unit: 'tiles' }, hex200: { count: 2, unit: 'tiles' } },
};

test('keeps whether the floor is counted (029)', () => {
  assert.equal(UpdateProjectSchema.parse({ ordering: { ...ordering, floor: false } }).ordering!.floor, false);
  assert.equal(UpdateProjectSchema.safeParse({ ordering: { floor: 'no' } }).success, false);
});

test('keeps tile thickness and notch (029)', () => {
  const materials = { '300x600': { thickness: 9.5, notch: 'sq1-2' }, hex200: { notch: 'v3-16' } };
  assert.deepEqual(UpdateProjectSchema.parse({ ordering: { ...ordering, materials } }).ordering, { ...ordering, materials });
});

test('keeps what else the job buys (040)', () => {
  const setting = { board: { places: ['room'], sheet: 'large', pack: 185 }, membrane: { places: ['room', 'run1'], kind: 'sheet' }, primer: { places: [] }, spacers: {}, clips: { pack: 96 }, sealant: { places: ['run1'] }, trim: { stock: 'long' } };
  assert.deepEqual(UpdateProjectSchema.parse({ ordering: { ...ordering, setting } }).ordering, { ...ordering, setting });
});

test('accepts well-formed ordering, and none at all', () => {
  assert.deepEqual(CreateProjectSchema.parse({ ...base, ordering }).ordering, ordering);
  assert.equal(CreateProjectSchema.parse(base).ordering, undefined);
  assert.equal(CreateProjectSchema.parse({ ...base, ordering: null }).ordering, null);
  // Empty maps default; a legacy pin is kept.
  assert.deepEqual(UpdateProjectSchema.parse({ ordering: { fallback: 10 } }).ordering, { rooms: {}, runs: {}, attic: {}, fallback: 10 });
});

const bad: [string, unknown][] = [
  ['a fractional buffer', { rooms: { room: 12.5 } }],
  ['a buffer over 50 %', { rooms: { room: 51 } }],
  ['a negative buffer', { runs: { run1: -1 } }],
  ['an attic key that is not a product', { attic: { kitchen: { count: 1, unit: 'tiles' } } }],
  ['a third colour', { attic: { '300x300|2': { count: 1, unit: 'tiles' } } }],
  ['an attic unit', { attic: { '300x600': { count: 1, unit: 'pallets' } } }],
  ['zero attic stock', { attic: { '300x600': { count: 0, unit: 'tiles' } } }],
  ['an unknown notch', { materials: { '300x600': { notch: 'rake' } } }],
  ['a tile a metre thick', { materials: { '300x600': { thickness: 1000 } } }],
  ['an unknown membrane', { setting: { membrane: { places: [], kind: 'paint' } } }],
  ['a pack of none', { setting: { clips: { pack: 0 } } }],
  ['an item nobody has heard of', { setting: { glitter: {} } }],
  ['an unknown field', { rooms: {}, discount: 5 }],
  ['too many room buffers', { rooms: Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`r${i}`, 10])) }],
];
for (const [what, value] of bad) {
  test(`refuses ${what}`, () => {
    const r = UpdateProjectSchema.safeParse({ ordering: value });
    assert.equal(r.success, false);
    assert.equal(r.error!.issues[0].path[0], 'ordering');
  });
}
