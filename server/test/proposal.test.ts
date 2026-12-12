import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AcceptSchema, ChangesSchema, ProposalDraftSchema, ProposalSnapshotSchema, ShareProposalSchema } from '../src/proposalSchemas.js';
import { CreateProjectSchema, UpdateProjectSchema } from '../src/validation.js';
// The client's own mirror — one fixture through both, so they cannot drift apart.
import { DraftSchema as ClientDraft, SnapshotSchema as ClientSnapshot } from '../../client/src/components/Proposal/types.js';
import { draft, snapshot } from './fixtures/proposal.js';

// 022 — the proposal's shapes (AC-2.4, AC-6.1).

test('a well-formed draft and snapshot pass, on the server and in the client', () => {
  assert.equal(ProposalDraftSchema.safeParse(draft()).success, true);
  assert.equal(ProposalSnapshotSchema.safeParse(snapshot()).success, true);
  assert.equal(ShareProposalSchema.safeParse({ snapshot: snapshot() }).success, true);
  assert.equal(ClientDraft.safeParse(draft()).success, true);
  assert.equal(ClientSnapshot.safeParse(snapshot()).success, true);
});

test('a project saves a proposal draft, and null clears it', () => {
  const base = { name: 'Bathroom', room: { width: 3000, height: 2000 }, tileConfig: { width: 300, height: 600 } };
  assert.deepEqual(CreateProjectSchema.parse({ ...base, proposal: draft() }).proposal, draft());
  assert.equal(UpdateProjectSchema.parse({ proposal: null }).proposal, null);
  assert.equal(UpdateProjectSchema.parse({}).proposal, undefined);
});

const big = 'data:image/jpeg;base64,' + 'A'.repeat(400_000);
const badDraft: [string, (d: ReturnType<typeof draft>) => unknown][] = [
  ['a fourth option', (d) => ({ ...d, options: [...d.options, ...d.options, ...d.options, ...d.options] })],
  ['an oversize picture', (d) => ({ ...d, options: [{ ...d.options[0], pictures: { plan: big, walls: [] } }] })],
  ['a picture that is not an image data URL', (d) => ({ ...d, options: [{ ...d.options[0], pictures: { plan: 'javascript:alert(1)', walls: [] } }] })],
  ['an SVG picture', (d) => ({ ...d, options: [{ ...d.options[0], pictures: { plan: 'data:image/svg+xml;base64,AAAA', walls: [] } }] })],
  ['an unknown field', (d) => ({ ...d, discount: 5 })],
  ['tax over 30 %', (d) => ({ ...d, taxPct: 31 })],
  ['a negative price', (d) => ({ ...d, options: [{ ...d.options[0], prices: { tile: {}, labour: -1 } }] })],
  ['a non-product price key', (d) => ({ ...d, options: [{ ...d.options[0], prices: { tile: { kitchen: { amount: 1, per: 'tile' } }, labour: null } }] })],
  ['a bad date', (d) => ({ ...d, validUntil: 'next week' })],
  ['31 extras', (d) => ({ ...d, extras: Array.from({ length: 31 }, (_, i) => ({ ...d.extras[0], id: `e${i}` })) })],
];
for (const [what, make] of badDraft) {
  test(`the draft refuses ${what}`, () => assert.equal(ProposalDraftSchema.safeParse(make(draft())).success, false));
}

test('the snapshot refuses a buffer %, bad lettering, two recommended, and over 3 MB', () => {
  const s = snapshot();
  const withBuffer = { ...s, options: [{ ...s.options[0], surfaces: [{ ...s.options[0].surfaces[0], bufferPct: 10 }] }, s.options[1]] };
  assert.equal(ProposalSnapshotSchema.safeParse(withBuffer).success, false);
  assert.equal(ProposalSnapshotSchema.safeParse({ ...s, options: [{ ...s.options[0], label: 'B' }, { ...s.options[1], label: 'A' }] }).success, false);
  assert.equal(ProposalSnapshotSchema.safeParse({ ...s, options: [s.options[0], { ...s.options[1], recommended: true }] }).success, false);
  assert.equal(ProposalSnapshotSchema.safeParse({ ...s, options: [] }).success, false);
  // Each picture under its cap, the whole over 3 MB: 3 options × (plan + 2 walls) × 390 KB = 3.5 MB.
  const pic = 'data:image/jpeg;base64,' + 'A'.repeat(390_000);
  const heavy = { plan: pic, walls: [{ name: 'a', url: pic }, { name: 'b', url: pic }] };
  const third = { ...s.options[1], id: 'o00000003', label: 'C' as const };
  const r = ProposalSnapshotSchema.safeParse({ ...s, options: [s.options[0], s.options[1], third].map((o) => ({ ...o, pictures: heavy })) });
  assert.equal(r.success, false);
  assert.match(JSON.stringify(r.error?.issues), /too large/);
});

test('accept and request-changes bodies', () => {
  assert.deepEqual(AcceptSchema.parse({ accept: true, name: '  Sam  ', option: 'oa1b2c3d4' }), { accept: true, name: 'Sam', option: 'oa1b2c3d4', optional: [] });
  for (const bad of [
    { accept: false, name: 'Sam', option: 'o1' },
    { accept: true, name: '   ', option: 'o1' },
    { accept: true, name: 'x'.repeat(121), option: 'o1' },
    { accept: true, name: 'Sam', option: '../etc' },
    { accept: true, name: 'Sam', option: 'o1', total: 5 },
  ]) assert.equal(AcceptSchema.safeParse(bad).success, false, JSON.stringify(bad).slice(0, 60));
  assert.equal(ChangesSchema.safeParse({ message: 'Can we see it in grey?' }).success, true);
  assert.equal(ChangesSchema.safeParse({ message: '' }).success, false);
  assert.equal(ChangesSchema.safeParse({ message: 'x'.repeat(2001) }).success, false);
});
