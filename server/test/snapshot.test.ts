import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveLayoutSchema } from '../src/validation.js';

const snapshot = {
  layoutData: { tiles: [], nextVersionField: true },
  configData: { pattern: 'grid' },
  score: 0,
};

test('preserves the data for a complete layout snapshot', () => {
  assert.deepEqual(SaveLayoutSchema.parse(snapshot), snapshot);
});

test('rejects a snapshot score outside the finite number range', () => {
  assert.equal(SaveLayoutSchema.safeParse({ ...snapshot, score: Infinity }).success, false);
});

for (const field of ['layoutData', 'configData'] as const) {
  test(`requires ${field} on a snapshot`, () => {
    for (const value of [null, undefined]) {
      const result = SaveLayoutSchema.safeParse({ ...snapshot, [field]: value });
      assert.equal(result.success, false);
      assert.deepEqual(result.error.issues[0].path, [field]);
    }
  });
}
