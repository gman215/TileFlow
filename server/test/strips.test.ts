import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateProjectSchema, MixSchema, UpdateProjectSchema } from '../src/validation.js';

// 045 — doorway strips, in the project's `mix`, with a plan or without.

const strip = { id: 'a', kind: 'flat', length: 800 };
const project = { name: 'P', room: { width: 2438.4, height: 3048, unit: 'feet' }, tileConfig: { width: 300, height: 300, grout: 3, pattern: 'grid', alpha: 0.7, beta: 0.3 } };

test('keeps a length, a door, or both', () => {
  const strips = [strip, { id: 'b', kind: 't-bar', openingId: 'o1' }, { id: 'c', kind: 'stone', openingId: 'o2', length: 900.5 }, { id: 'd', kind: 'reducer', length: 100 }];
  assert.deepEqual(MixSchema.parse({ strips }), { strips });
  assert.equal(CreateProjectSchema.safeParse({ ...project, mix: { strips } }).success, true);
  assert.equal(UpdateProjectSchema.safeParse({ mix: { strips } }).success, true);
});

test('refuses what is no strip', () => {
  const bad: unknown[] = [[], [{ id: 'a', kind: 'flat' }], [{ ...strip, kind: 'gold' }], [{ ...strip, length: 99 }], [{ ...strip, length: 10001 }], [{ ...strip, extra: 1 }], Array.from({ length: 31 }, (_, i) => ({ ...strip, id: `s${i}` }))];
  for (const strips of bad) assert.equal(MixSchema.safeParse({ strips }).success, false, JSON.stringify(strips).slice(0, 80));
});
