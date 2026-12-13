import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROJECT_SUMMARY_SELECT } from '../src/routes/projects.js';

// 028 R4 — the light list reads no payload column.

test('the summary select reads only the list fields (AC-4.1)', () => {
  assert.deepEqual(Object.keys(PROJECT_SUMMARY_SELECT).sort(), ['createdAt', 'id', 'name', 'room', 'tileConfig', 'updatedAt']);
  for (const heavy of ['plan', 'walls', 'finishes', 'ordering', 'proposal', 'boxes', 'layouts', 'proposals']) {
    assert.equal(heavy in PROJECT_SUMMARY_SELECT, false, heavy);
  }
  assert.deepEqual(Object.keys(PROJECT_SUMMARY_SELECT.room.select).sort(), ['height', 'unit', 'width']);
  assert.deepEqual(Object.keys(PROJECT_SUMMARY_SELECT.tileConfig.select).sort(), ['height', 'pattern', 'width']);
});
