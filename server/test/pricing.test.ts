import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProposalDraftSchema, ProposalSnapshotSchema } from '../src/proposalSchemas.js';
import { UpdateProjectSchema } from '../src/validation.js';
import { DraftSchema as ClientDraft, SnapshotSchema as ClientSnapshot } from '../../client/src/components/Proposal/types.js';
import { draft, snapshot } from './fixtures/proposal.js';

// 027 — My prices, priced items, wall labour, trim / niches and the before photo,
// added as optional fields: old drafts and snapshots still parse (AC-2.9).

const priceList = {
  v: 1 as const,
  unit: 'ft2' as const,
  products: [{ id: 'p1', name: 'Porcelain 12x24', width: 304.8, height: 609.6, hex: false, price: 52, per: 'box' as const, perBox: 8, coverage: 15.5 }],
  labour: { floor: 6.5, wall: 9, trim: 4.25, niche: 175 },
  materials: [{ id: 'm1', name: 'Thinset', kind: 'thinset' as const, unit: 'bag', price: 32.99, coverage: 45, on: 'all' as const }],
  supplier: { name: 'Depot', email: 'orders@example.com' },
};
const items = [
  { id: 'i1', surfaceId: 'room', label: 'Edge trim (finished edges)', qty: 18.5, unit: 'ft', unitPrice: 4.25, source: 'list' as const, ref: 'trim', edited: true },
  { id: 'i2', surfaceId: null, label: 'Tile adhesive (thinset)', qty: 3, unit: 'bags', unitPrice: 32.99, source: 'list' as const, ref: 'material:m1' },
  { id: 'i3', surfaceId: null, label: 'Haul away', qty: 1, unit: 'job', unitPrice: 50, source: 'manual' as const },
];
const before = { photo: 'data:image/jpeg;base64,/9j/AAAA', after: '3d' as const };

function draft027() {
  const d = draft();
  const o = d.options[0];
  return {
    ...d,
    options: [{ ...o, surfaces: [{ ...o.surfaces[0], trimMm: 5638.8, niches: 1 }], prices: { ...o.prices, labourWall: 9, items } }],
    priceList,
    before,
  };
}
function snapshot027() {
  const s = snapshot();
  return { ...s, options: s.options.map((o) => ({ ...o, surfaces: [{ ...o.surfaces[0], trimMm: 5638.8, niches: 1 }], prices: { ...o.prices, labourWall: null, items } })), before };
}

test('022 drafts and snapshots still parse, on both sides', () => {
  assert.equal(ProposalDraftSchema.safeParse(draft()).success, true);
  assert.equal(ProposalSnapshotSchema.safeParse(snapshot()).success, true);
  assert.equal(ClientDraft.safeParse(draft()).success, true);
  assert.equal(ClientSnapshot.safeParse(snapshot()).success, true);
});

test('a 027 draft and snapshot parse on the server and in the client', () => {
  assert.equal(ProposalDraftSchema.safeParse(draft027()).success, true);
  assert.equal(ClientDraft.safeParse(draft027()).success, true);
  assert.equal(ProposalSnapshotSchema.safeParse(snapshot027()).success, true);
  assert.equal(ClientSnapshot.safeParse(snapshot027()).success, true);
  // Saved with the project like any draft — no new column
  assert.deepEqual(UpdateProjectSchema.parse({ proposal: draft027() }).proposal, draft027());
});

test('a snapshot never carries the price list (installer cost data)', () => {
  const s = { ...snapshot027(), priceList };
  assert.equal(ProposalSnapshotSchema.safeParse(s).success, false);
  assert.equal(ClientSnapshot.safeParse(s).success, false);
});

const bad: [string, (d: ReturnType<typeof draft027>) => unknown][] = [
  ['an SVG before photo', (d) => ({ ...d, before: { photo: 'data:image/svg+xml;base64,AAAA', after: 'plan' } })],
  ['a before photo over the picture cap', (d) => ({ ...d, before: { photo: 'data:image/jpeg;base64,' + 'A'.repeat(400_000), after: 'plan' } })],
  ['an unknown after', (d) => ({ ...d, before: { ...before, after: 'video' } })],
  ['an unknown price-list field', (d) => ({ ...d, priceList: { ...priceList, margin: 30 } })],
  ['an unknown labour rate', (d) => ({ ...d, priceList: { ...priceList, labour: { ...priceList.labour, grout: 2 } } })],
  ['61 products', (d) => ({ ...d, priceList: { ...priceList, products: Array.from({ length: 61 }, (_, i) => ({ ...priceList.products[0], id: `p${i}` })) } })],
  ['a negative item price', (d) => ({ ...d, options: [{ ...d.options[0], prices: { ...d.options[0].prices, items: [{ ...items[0], unitPrice: -1 }] } }] })],
  ['an item with an unknown ref', (d) => ({ ...d, options: [{ ...d.options[0], prices: { ...d.options[0].prices, items: [{ ...items[0], ref: 'javascript' }] } }] })],
  ['61 items', (d) => ({ ...d, options: [{ ...d.options[0], prices: { ...d.options[0].prices, items: Array.from({ length: 61 }, (_, i) => ({ ...items[2], id: `i${i}` })) } }] })],
  ['a fractional niche count', (d) => ({ ...d, options: [{ ...d.options[0], surfaces: [{ ...d.options[0].surfaces[0], niches: 1.5 }] }] })],
];
for (const [what, make] of bad) {
  test(`the draft refuses ${what}, on both sides`, () => {
    assert.equal(ProposalDraftSchema.safeParse(make(draft027())).success, false);
    assert.equal(ClientDraft.safeParse(make(draft027())).success, false);
  });
}
