import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateProjectSchema, MixSchema, UpdateProjectSchema } from '../src/validation.js';

// 017 AC-6.1 — a border, a rug and the new patterns' options, saved with the project.

const project = {
  name: 'Bathroom',
  room: { width: 2438.4, height: 3048, unit: 'feet' },
  tileConfig: { width: 609.6, height: 304.8, grout: 3.175, pattern: 'herringbone', alpha: 0.7, beta: 0.3 },
};
const mix = {
  angle: 45,
  border: { width: 152.4, height: 76.2, rows: 1, corners: 'mitre', inset: 0 },
  inlay: {
    x: 609.6,
    y: 914.4,
    width: 1219.2,
    height: 1219.2,
    tile: { width: 101.6, height: 101.6, pattern: 'hexagon' },
    alignment: 'center-tile',
    frame: { width: 152.4, height: 50.8, rows: 2, corners: 'butt' },
  },
};

test('accepts a border, a rug with a frame, and the options', () => {
  assert.deepEqual(MixSchema.parse(mix), mix);
  assert.equal(CreateProjectSchema.safeParse({ ...project, mix }).success, true);
  assert.equal(UpdateProjectSchema.safeParse({ mix: null }).success, true);
});

test('a pre-017 payload still validates, and keeps no mix', () => {
  const r = CreateProjectSchema.safeParse(project);
  assert.equal(r.success, true);
  assert.equal(r.success && r.data.mix, undefined);
});

test('the new patterns are accepted on the tile and in a plan', () => {
  for (const pattern of ['chevron', 'windmill', 'versailles', 'random-plank']) {
    assert.equal(CreateProjectSchema.safeParse({ ...project, tileConfig: { ...project.tileConfig, pattern } }).success, true, pattern);
  }
});

const bad: [string, unknown][] = [
  ['five rows', { border: { ...mix.border, rows: 5 } }],
  ['an unknown corner', { border: { ...mix.border, corners: 'round' } }],
  ['a negative inset', { border: { ...mix.border, inset: -1 } }],
  ['an unknown pattern on the rug', { inlay: { ...mix.inlay, tile: { width: 100, height: 100, pattern: 'pinwheel-xl' } } }],
  ['an angle out of range', { angle: 89 }],
  ['a fractional seed', { seed: 1.5 }],
  ['an unknown field', { border: mix.border, gloss: 1 }],
];
for (const [name, value] of bad) {
  test(`refuses ${name}`, () => {
    assert.equal(MixSchema.safeParse(value).success, false);
    assert.equal(UpdateProjectSchema.safeParse({ mix: value }).success, false);
  });
}

// 017 AC-4.4 — a proposal option carries a surface per product: the border's own, and four orders for Versailles.
import { ProposalDraftSchema, ProposalSnapshotSchema } from '../src/proposalSchemas.js';
import { DraftSchema as ClientDraft } from '../../client/src/components/Proposal/types.js';
import { draft, snapshot } from './fixtures/proposal.js';

test('a proposal keeps a border surface and a Versailles field with four orders', () => {
  const d = draft();
  const field = d.options[0].surfaces[0];
  const border = { ...field, id: 'room:border', name: 'Floor — border', product: '76.2x152.4', tile: { width: 152.4, height: 76.2, grout: 3, pattern: 'grid' }, orders: [88] };
  const versailles = { ...field, tile: { ...field.tile, pattern: 'versailles' }, orders: [23, 13, 30, 15], boxes: null };
  const withMix = { ...d, options: [{ ...d.options[0], surfaces: [versailles, border] }, ...d.options.slice(1)] };
  assert.equal(ProposalDraftSchema.safeParse(withMix).success, true);
  assert.equal(ClientDraft.safeParse(withMix).success, true);
  const s = snapshot();
  const sField = s.options[0].surfaces[0];
  const sBorder = { ...sField, id: 'room:border', orders: [88] };
  assert.equal(ProposalSnapshotSchema.safeParse({ ...s, options: [{ ...s.options[0], surfaces: [sField, sBorder] }, ...s.options.slice(1)] }).success, true);
  // Five orders is still too many.
  const five = { ...d, options: [{ ...d.options[0], surfaces: [{ ...versailles, orders: [1, 1, 1, 1, 1] }] }] };
  assert.equal(ProposalDraftSchema.safeParse(five).success, false);
});
