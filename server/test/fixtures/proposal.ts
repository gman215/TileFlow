// 022 — a well-formed draft and snapshot, shared by the server tests.

const surface = {
  id: 'room',
  kind: 'floor' as const,
  name: 'Floor',
  areaMm2: 6_000_000,
  tile: { width: 300, height: 600, grout: 3, pattern: 'grid' },
  product: '300x600',
  look: { color: '#F2EFE9', grout: '#8E8C88' },
  placed: 42,
  orders: [47],
  perBox: 8,
  boxes: 6,
  wastePct: 7.3,
};
const prices = { tile: { '300x600': { amount: 4.5, per: 'tile' as const } }, labour: 40 };
const pictures = { plan: 'data:image/jpeg;base64,/9j/AAAA', walls: [] as { name: string; url: string }[] };
const lists = {
  extras: [{ id: 'e1', name: 'Underfloor heating', qtyMode: 'fixed' as const, qty: 1, unit: 'job', unitPrice: 600, kind: 'optional-off' as const }],
  taxPct: 8.25,
  depositPct: 30,
  included: ['Tiles, adhesive and grout'],
  excluded: ['Moving furniture'],
  allowances: [],
  timeline: [{ step: 'Prepare the floor', when: 'Day 1' }],
  validUntil: '2027-01-31',
  notes: '',
};

export function draft() {
  return {
    v: 1 as const,
    currency: '$',
    areaUnit: 'm2' as const,
    client: { name: 'Sam Client', address: '1 High St' },
    options: [{ id: 'oa1b2c3d4', name: 'Grid', note: '', capturedAt: '2026-12-12T10:00:00.000Z', geometrySig: 'f:room:6000000', surfaces: [{ ...surface, bufferPct: 10 }], pictures, prices }],
    recommended: 'oa1b2c3d4',
    ...lists,
  };
}

export function snapshot() {
  return {
    v: 1 as const,
    issuedAt: '2026-12-12T12:00:00.000Z',
    business: { name: 'Ace Tiling', phone: '555 0100', email: 'ace@example.com', web: '', address: '', logo: null },
    client: { name: 'Sam Client', address: '1 High St' },
    projectName: 'Bathroom',
    currency: '$',
    areaUnit: 'm2' as const,
    system: 'metric' as const,
    options: [
      { id: 'oa1b2c3d4', label: 'A' as const, name: 'Grid', note: '', recommended: true, pictures, surfaces: [surface], prices },
      { id: 'o00000002', label: 'B' as const, name: 'Herringbone', note: 'More cuts', recommended: false, pictures, surfaces: [{ ...surface, tile: { ...surface.tile, pattern: 'herringbone' } }], prices },
    ],
    ...lists,
    fingerprint: '0123456789abcdef',
  };
}
