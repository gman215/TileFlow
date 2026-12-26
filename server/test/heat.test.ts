import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlanSchema, UpdateProjectSchema } from '../src/validation.js';

// 044 — heating under a floor: in the single room's mix, and on a plan's room.

const keep = { kind: 'vanity', x: 1200, y: 0, width: 1219.2, height: 533.4 };
const least = { on: true, system: 'mesh-nuheat', volts: 120 };
const full = { on: false, system: 'own-cable', volts: 240, spacing: '3-2', clearance: 50.8, keepOuts: [keep, { ...keep, x: -40 }], shower: true, one: true, spare: true, sizes: [{ areaMm2: 1e6, watts: 150 }] };

const wall = (id: string, a: string, b: string) => ({ id, a, b, assemblyId: 'as', locationLine: 'centerline' });
const plan = (heat: unknown) => ({
  version: 2,
  nodes: [['a', 0, 0], ['b', 3000, 0], ['c', 3000, 3000]].map(([id, x, y]) => ({ id, position: { x, y } })),
  walls: [wall('w1', 'a', 'b'), wall('w2', 'b', 'c'), wall('w3', 'c', 'a')],
  assemblies: [{ id: 'as', name: 'Stud', layers: [{ material: 'Wood', thickness: 89, function: 'core' }] }],
  rooms: [{ id: 'r', name: 'Bath', seed: { x: 2000, y: 1000 }, holes: [], expansionGap: 6, tileConfig: { width: 300, height: 300, grout: 3, pattern: 'grid' }, alignment: 'optimize', weights: { alpha: 0.5, beta: 0.5 }, heat }],
  groups: [], openings: [], junctions: [], headerRules: [],
});
const inMix = (heat: unknown) => UpdateProjectSchema.safeParse({ mix: { heat } });
const inPlan = (heat: unknown) => PlanSchema.safeParse(JSON.parse(JSON.stringify(plan(heat))));

test('keeps every field, in a room and in a plan', () => {
  for (const heat of [least, full]) {
    const m = inMix(heat);
    assert.equal(m.success, true);
    assert.deepEqual(m.data!.mix, { heat });
    const p = inPlan(heat);
    assert.equal(p.success, true, p.success ? '' : JSON.stringify(p.error.issues));
    assert.deepEqual((p.data as { rooms: { heat?: unknown }[] }).rooms[0].heat, heat);
  }
  assert.equal('heat' in (inPlan(undefined).data as { rooms: object[] }).rooms[0], false);
});

test('a keep-out in a plan may be as far out as the plan', () => {
  const far = { ...least, keepOuts: [{ ...keep, x: 900000 }] };
  assert.equal(inPlan(far).success, true);
  assert.equal(inMix(far).success, false);
});

test('a plan room’s border does not take heating: it is beside it', () => {
  const p = plan(undefined);
  assert.equal(PlanSchema.safeParse({ ...p, rooms: [{ ...p.rooms[0], mix: { heat: least } }] }).success, false);
});

for (const [what, h] of [
  ['no switch', { system: 'own-mat', volts: 120 }],
  ['a system there is none of', { ...least, system: 'water' }],
  ['a voltage there is none of', { ...least, volts: 208 }],
  ['a keep-out with no size', { ...least, keepOuts: [{ ...keep, width: 0 }] }],
  ['thousands of keep-outs', { ...least, keepOuts: Array(31).fill(keep) }],
  ['a mat with no heat', { ...least, sizes: [{ areaMm2: 1e6, watts: 0 }] }],
  ['an unknown field', { ...least, price: 5 }],
] as [string, unknown][])
  test(`refuses ${what}`, () => {
    assert.equal(inMix(h).success, false);
    assert.equal(inPlan(h).success, false);
  });
