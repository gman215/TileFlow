import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateProjectSchema, MixSchema, UpdateProjectSchema } from '../src/validation.js';

// 042 — flights of stairs, in the project's `mix`, with a plan or without.

const tile = { width: 609.6, height: 304.8, grout: 3.175, pattern: 'grid' };
const flight = {
  id: 'st1', name: 'Stairs', width: 914.4, risers: 13, rise: 190.5, run: 254, nosing: 25.4, thickness: 8, top: 'floor',
  treads: true, faces: true, tileConfig: tile, left: 'wall', right: 'open', edge: 'trim', align: 'auto',
};
const project = { name: 'Stairs', room: { width: 2438.4, height: 3048, unit: 'feet' }, tileConfig: { ...tile, alpha: 0.7, beta: 0.3 } };

test('keeps every field of a flight', () => {
  const full = { ...flight, firstRise: 200, shift: -20, riserTile: { ...tile, width: 50 } };
  assert.deepEqual(MixSchema.parse({ stairs: [flight, { ...full, id: 'st2' }] }), { stairs: [flight, { ...full, id: 'st2' }] });
  assert.equal(CreateProjectSchema.safeParse({ ...project, mix: { stairs: [flight] } }).success, true);
  assert.equal(UpdateProjectSchema.safeParse({ mix: { stairs: [flight] } }).success, true);
});

test('refuses what could not be laid', () => {
  const bad: Record<string, unknown>[] = [{ risers: 0 }, { risers: 31 }, { risers: 2.5 }, { width: 0 }, { rise: Number.NaN }, { treads: false, faces: false }, { top: 'landing' }, { extra: 1 }, { tileConfig: { ...tile, width: 0 } }];
  for (const b of bad) assert.equal(MixSchema.safeParse({ stairs: [{ ...flight, ...b }] }).success, false, JSON.stringify(b));
  assert.equal(MixSchema.safeParse({ stairs: Array.from({ length: 6 }, (_, i) => ({ ...flight, id: `s${i}` })) }).success, false);
});
