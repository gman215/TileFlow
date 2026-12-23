import { beforeEach, describe, expect, it } from 'vitest';
import { loadSavedProposal, proposalPayload, readDraft, savedProposal, useProposalStore, draftOf } from '../src/store/proposalStore';
import { parseBusiness } from '../src/components/Proposal/business';
import { EMPTY_DRAFT, type ProposalOption } from '../src/components/Proposal/types';

// 022 — the draft saved with the project, and the business details (AC-2.4, AC-3.1).

const option = (id: string): ProposalOption => ({
  id,
  name: id,
  note: '',
  capturedAt: '2026-12-12T10:00:00.000Z',
  geometrySig: 'f:room:6000000',
  surfaces: [
    { id: 'room', kind: 'floor', name: 'Floor', areaMm2: 6_000_000, tile: { width: 300, height: 600, grout: 3, pattern: 'grid' }, product: '300x600', look: { color: '#F2EFE9', grout: '#8E8C88' }, placed: 42, orders: [47], bufferPct: 10, perBox: null, boxes: null, wastePct: 7 },
  ],
  pictures: { plan: null, walls: [] },
  prices: { tile: {}, labour: null },
});

const parseDraft = (raw: unknown) => readDraft(raw).draft;

describe('readDraft', () => {
  it('a project saved before 022 loads with an empty proposal', () => {
    expect(parseDraft(null)).toEqual(EMPTY_DRAFT);
    expect(parseDraft(undefined)).toEqual(EMPTY_DRAFT);
  });
  it('garbage loads empty, never half-applied', () => {
    expect(parseDraft({ v: 2 })).toEqual(EMPTY_DRAFT);
    expect(parseDraft({ ...EMPTY_DRAFT, taxPct: 'lots' })).toEqual(EMPTY_DRAFT);
    expect(parseDraft('x')).toEqual(EMPTY_DRAFT);
  });
  it('a good draft round-trips; a dangling recommendation is dropped', () => {
    const d = { ...EMPTY_DRAFT, options: [option('oa')], recommended: 'oa', taxPct: 8.25 };
    expect(parseDraft(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(parseDraft({ ...d, recommended: 'ozz' }).recommended).toBeNull();
  });
});

describe('the store', () => {
  beforeEach(() => useProposalStore.getState().reset());
  it('caps at three options, recommends the first, moves and removes', () => {
    const s = useProposalStore.getState();
    ['o1', 'o2', 'o3', 'o4'].forEach((id) => s.addOption(option(id)));
    let st = useProposalStore.getState();
    expect(st.options.map((o) => o.id)).toEqual(['o1', 'o2', 'o3']);
    expect(st.recommended).toBe('o1');
    st.moveOption('o3', -1);
    expect(useProposalStore.getState().options.map((o) => o.id)).toEqual(['o1', 'o3', 'o2']);
    st.removeOption('o1');
    st = useProposalStore.getState();
    expect(st.recommended).toBe('o3');
    st.setTilePrice('o3', '300x600', { amount: 4, per: 'tile' });
    st.setLabour('o3', 35);
    expect(useProposalStore.getState().options[0].prices).toEqual({ tile: { '300x600': { amount: 4, per: 'tile' } }, labour: 35 });
    st.setTilePrice('o3', '300x600', null);
    expect(useProposalStore.getState().options[0].prices.tile).toEqual({});
  });
  it('saves null for an untouched proposal, the draft otherwise', () => {
    expect(proposalPayload(useProposalStore.getState())).toBeNull();
    useProposalStore.getState().patch({ taxPct: 5 });
    expect(proposalPayload(useProposalStore.getState())).toEqual({ ...EMPTY_DRAFT, taxPct: 5 });
    expect(Object.keys(draftOf(useProposalStore.getState()))).not.toContain('estimateLines');
  });
});

describe('a proposal this version cannot read (036)', () => {
  const newer = { ...EMPTY_DRAFT, options: [{ ...option('oa'), surfaces: [{ ...option('oa').surfaces[0], somethingNew: 1 }] }] };
  it('is saved back as it came, whatever is patched, until another one is loaded', () => {
    loadSavedProposal(newer);
    expect(useProposalStore.getState().options).toEqual([]);
    useProposalStore.getState().patch({ notes: 'typed over it' });
    expect(savedProposal()).toBe(newer);
    loadSavedProposal(null);
    expect(savedProposal()).toBeNull();
    loadSavedProposal('garbage');
    expect(savedProposal()).toBe('garbage');
    useProposalStore.getState().reset();
    expect(savedProposal()).toBeNull();
  });
});

describe('parseBusiness', () => {
  it('keeps well-formed fields only', () => {
    expect(parseBusiness({ name: 'Ace', phone: 5, logo: 'data:image/svg+xml;base64,AAAA', extra: 1 })).toEqual({ name: 'Ace', phone: '', email: '', web: '', address: '', logo: null });
    expect(parseBusiness({ logo: 'data:image/jpeg;base64,/9j/AA==' }).logo).toBe('data:image/jpeg;base64,/9j/AA==');
    expect(parseBusiness({ name: 'x'.repeat(500) }).name).toHaveLength(120);
    expect(parseBusiness(null).name).toBe('');
  });
});
