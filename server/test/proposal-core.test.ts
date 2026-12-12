import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalJson, newToken, publicView, snapshotChoices, snapshotHash, TOKEN, type ProposalRow } from '../src/proposalCore.js';
import { FixedWindow } from '../src/rateLimit.js';
import { snapshot } from './fixtures/proposal.js';

// 022 — tokens, hashes, the public projection and the limiter (AC-4.1, 4.2, 6.2).

test('tokens: 32 URL-safe characters from 24 random bytes, never repeated', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const t = newToken();
    assert.match(t, TOKEN);
    assert.equal(Buffer.from(t, 'base64url').length, 24); // 192 bits
    seen.add(t);
  }
  assert.equal(seen.size, 2000);
  for (const bad of ['', 'short', 'a'.repeat(33), 'a'.repeat(31) + '/', '../../etc/passwd' + 'a'.repeat(16)]) assert.equal(TOKEN.test(bad), false, bad);
});

test('the snapshot hash does not depend on key order', () => {
  const s = snapshot();
  const reordered = Object.fromEntries(Object.entries(s).reverse());
  assert.equal(canonicalJson(reordered), canonicalJson(s));
  assert.equal(snapshotHash(reordered), snapshotHash(s));
  assert.match(snapshotHash(s), /^[0-9a-f]{64}$/);
  assert.notEqual(snapshotHash({ ...s, taxPct: 9 }), snapshotHash(s));
});

const row: ProposalRow = {
  id: 'cl_row',
  projectId: 'cl_project',
  version: 1,
  token: 'T'.repeat(32),
  snapshot: snapshot(),
  snapshotHash: 'h'.repeat(64),
  fingerprint: '0123456789abcdef',
  createdAt: new Date('2026-12-12T12:00:00Z'),
  status: 'viewed',
  viewedAt: new Date('2026-12-12T12:05:00Z'),
  acceptedOption: null,
  acceptedName: null,
  acceptedAt: null,
  acceptedHash: null,
  acceptedOptional: null,
  changeRequest: null,
  changeRequestedAt: null,
};

test('the public view holds only what the page needs', () => {
  const v = publicView(row, { version: 1, token: row.token });
  assert.deepEqual(Object.keys(v).sort(), ['accepted', 'changes', 'createdAt', 'latest', 'snapshot', 'status', 'version']);
  const text = JSON.stringify(v);
  for (const secret of ['cl_project', 'cl_row', row.token]) assert.equal(text.includes(secret), false, secret);
  assert.equal(v.latest, null);
  assert.equal(v.accepted, null);
  // A newer version is a link, and only that.
  assert.equal(publicView(row, { version: 2, token: 'N'.repeat(32) }).latest, `/p/${'N'.repeat(32)}`);
  const acc = publicView({ ...row, status: 'accepted', acceptedOption: 'oa1b2c3d4', acceptedName: 'Sam', acceptedAt: new Date('2026-12-13T09:00:00Z'), acceptedHash: row.snapshotHash, acceptedOptional: ['e1'] }, null);
  assert.deepEqual(acc.accepted, { option: 'oa1b2c3d4', name: 'Sam', at: '2026-12-13T09:00:00.000Z', optional: ['e1'], hash: row.snapshotHash });
});

test('choices come from the stored snapshot: options, and optional extras only', () => {
  const c = snapshotChoices(snapshot());
  assert.deepEqual([...c.options], ['oa1b2c3d4', 'o00000002']);
  assert.deepEqual([...c.optional], ['e1']);
  assert.deepEqual([...snapshotChoices(null).options], []);
});

test('the limiter allows max per window, then says how long to wait', () => {
  const w = new FixedWindow(3, 60_000);
  const t0 = 1_000_000;
  assert.deepEqual([w.hit('a', t0), w.hit('a', t0 + 1), w.hit('a', t0 + 2)], [0, 0, 0]);
  assert.equal(w.hit('a', t0 + 3), 60);
  assert.equal(w.hit('a', t0 + 30_000), 30);
  assert.equal(w.hit('b', t0 + 3), 0); // per key
  assert.equal(w.hit('a', t0 + 60_000), 0); // a new window
});
