import { describe, expect, it } from 'vitest';
import type { LayoutResult, Plan, RunLayout, TileConfig, WallRun } from '@tileflow/geometry';
import { buildSnapshot, captureSurfaces, canonicalJson, fingerprint, geometrySig, isStale, runEdges, type CaptureState } from '../src/components/Proposal/capture';
import { EMPTY_BUSINESS, EMPTY_DRAFT, SnapshotSchema, DraftSchema, type ProposalDraft } from '../src/components/Proposal/types';
import { layoutOrder } from '../src/utils/order';
import { boxesForOrders } from '../src/utils/boxes';
import { bufferOf, EMPTY_ORDER } from '../src/store/orderStore';
import { EMPTY_FINISHES } from '../src/utils/finish';

// 022 R1 — options are the engine's figures, captured (AC-1.2, 1.5, 3.3).

const grid: TileConfig = { width: 300, height: 600, grout: 3, pattern: 'grid' };
const lay = (full: number, cut: number, area: number, extra: Partial<LayoutResult> = {}) =>
  ({ fullTileCount: full, cutTileCount: cut, roomArea: area, wastePercentage: 7.25, tiles: [], ...extra }) as unknown as LayoutResult;

function single(over: Partial<CaptureState> = {}): CaptureState {
  return {
    plan: null,
    derived: null,
    layout: lay(30, 12, 6_000_000),
    tileConfig: grid,
    roomLayouts: {},
    wallRuns: [],
    runLayouts: {},
    boxSizes: {},
    finishes: EMPTY_FINISHES,
    ...over,
  };
}

const planRoom = (id: string, name: string, pattern: TileConfig['pattern'] = 'grid') => ({
  id,
  name,
  seed: { x: 0, y: 0 },
  holes: [],
  expansionGap: 0,
  tileConfig: { ...grid, pattern },
  alignment: 'optimize',
  weights: { alpha: 0.7, beta: 0.3 },
});
const plan = { version: 2, nodes: [], walls: [], assemblies: [], rooms: [planRoom('a', 'Kitchen', 'herringbone'), planRoom('b', 'Hall'), planRoom('c', 'Utility')], groups: [], openings: [], junctions: [] } as unknown as Plan;
const derived = { rooms: new Map([['a', { status: 'ok' }], ['b', { status: 'ok' }], ['c', { status: 'open' }]]) } as any;
const run = { id: 'run1', name: 'Shower', tileConfig: { width: 100, height: 100, grout: 2, pattern: 'checkerboard' }, panels: [] } as unknown as WallRun;
const runLayout = { total: lay(80, 20, 3_000_000, { variantCounts: [{ full: 40, cut: 10 }, { full: 40, cut: 10 }] }) } as unknown as RunLayout;

describe('captureSurfaces', () => {
  it('a single room: the engine counts, the order at its buffer, boxes when known', () => {
    const { surfaces, skipped } = captureSurfaces(single({ boxSizes: { '300x600': 8 } }), EMPTY_ORDER);
    expect(skipped).toBe(0);
    const s = surfaces[0];
    expect(s).toMatchObject({ id: 'room', kind: 'floor', placed: 42, areaMm2: 6_000_000, product: '300x600', perBox: 8, wastePct: 7.3, bufferPct: 10 });
    expect(s.orders).toEqual([layoutOrder(lay(30, 12, 0), 10)]);
    expect(s.boxes).toBe(boxesForOrders(s.orders, 8)!.boxes);
    expect(s.look).toEqual({ color: '#F2EFE9', grout: '#8E8C88' });
  });

  it('an override buffer is the one used', () => {
    const order = { ...EMPTY_ORDER, rooms: { room: 25 } };
    const { surfaces } = captureSurfaces(single(), order);
    expect(surfaces[0].orders).toEqual([Math.ceil(42 * 1.25)]);
    expect(surfaces[0].bufferPct).toBe(25);
  });

  it('plan rooms with layouts, and runs; unfinished rooms skipped and counted', () => {
    const s = single({ plan, derived, layout: null, roomLayouts: { a: lay(50, 20, 8_000_000), b: lay(10, 5, 2_000_000), c: lay(1, 1, 1) }, wallRuns: [run], runLayouts: { run1: runLayout } });
    const { surfaces, skipped } = captureSurfaces(s, EMPTY_ORDER);
    expect(skipped).toBe(1);
    expect(surfaces.map((x) => [x.name, x.kind])).toEqual([['Kitchen', 'floor'], ['Hall', 'floor'], ['Shower', 'wall']]);
    // herringbone defaults to 15 %, as 015 decides
    expect(surfaces[0].bufferPct).toBe(bufferOf(EMPTY_ORDER, 'room', 'a', 'herringbone'));
    expect(surfaces[0].orders).toEqual([layoutOrder(lay(50, 20, 0), 15)]);
    // a checkerboard is ordered per colour, with both colours' look
    expect(surfaces[2].orders).toEqual([55, 55]);
    expect(surfaces[2].look.color2).toBeDefined();
    expect(surfaces[2].product).toBe('100x100');
    // 027 — the run carries its trim length and niche count; floors do not
    expect(surfaces[2]).toMatchObject(runEdges(run));
    expect(typeof surfaces[2].trimMm).toBe('number');
    expect(surfaces[0].trimMm).toBeUndefined();
  });

  it('nothing tiled: no surfaces', () => {
    expect(captureSurfaces(single({ layout: null }), EMPTY_ORDER)).toEqual({ surfaces: [], skipped: 1 });
  });
});

describe('geometry signature and fingerprint', () => {
  const a = captureSurfaces(single(), EMPTY_ORDER).surfaces;
  it('changes with an area, not with a tile', () => {
    const other = captureSurfaces(single({ tileConfig: { ...grid, pattern: 'herringbone' }, layout: lay(20, 40, 6_000_000) }), EMPTY_ORDER).surfaces;
    expect(geometrySig(other)).toBe(geometrySig(a));
    const moved = captureSurfaces(single({ layout: lay(30, 12, 6_500_000) }), EMPTY_ORDER).surfaces;
    expect(geometrySig(moved)).not.toBe(geometrySig(a));
    expect(isStale({ geometrySig: geometrySig(a) }, geometrySig(moved))).toBe(true);
    expect(isStale({ geometrySig: geometrySig(a) }, null)).toBe(false);
  });

  const draft: ProposalDraft = {
    ...EMPTY_DRAFT,
    options: [{ id: 'o1', name: 'Grid', note: '', capturedAt: '2026-12-12T10:00:00.000Z', geometrySig: geometrySig(a), surfaces: a, pictures: { plan: null, walls: [] }, prices: { tile: { '300x600': { amount: 4, per: 'tile' } }, labour: 30 } }],
    recommended: 'o1',
  };
  it('changes with a price or the design, not with a picture or capture time', () => {
    const f = fingerprint(draft, 'g');
    expect(f).toMatch(/^[0-9a-f]{16}$/);
    const pic = { ...draft, options: [{ ...draft.options[0], capturedAt: 'later', pictures: { plan: 'data:image/jpeg;base64,AAAA', walls: [] } }] };
    expect(fingerprint(pic, 'g')).toBe(f);
    const priced = { ...draft, options: [{ ...draft.options[0], prices: { ...draft.options[0].prices, labour: 31 } }] };
    expect(fingerprint(priced, 'g')).not.toBe(f);
    expect(fingerprint({ ...draft, taxPct: 5 }, 'g')).not.toBe(f);
    expect(fingerprint(draft, 'h')).not.toBe(f);
  });

  it('survives the database: float noise in a size is not an edit', () => {
    const noisy = { ...draft, options: [{ ...draft.options[0], surfaces: draft.options[0].surfaces.map((x) => ({ ...x, tile: { ...x.tile, height: 304.79999999999995, width: 609.5999999999999 } })) }] };
    const clean = { ...draft, options: [{ ...draft.options[0], surfaces: draft.options[0].surfaces.map((x) => ({ ...x, tile: { ...x.tile, height: 304.8, width: 609.6 } })) }] };
    expect(fingerprint(noisy, 'g')).toBe(fingerprint(clean, 'g'));
    const other = { ...draft, options: [{ ...draft.options[0], surfaces: draft.options[0].surfaces.map((x) => ({ ...x, tile: { ...x.tile, height: 304.9 } })) }] };
    expect(fingerprint(other, 'g')).not.toBe(fingerprint(clean, 'g'));
  });

  it('canonical JSON ignores key order', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe(canonicalJson({ a: [{ c: 3, d: 2 }], b: 1 }));
  });

  it('the snapshot: lettered, recommended, no buffer %, valid', () => {
    const two = { ...draft, options: [draft.options[0], { ...draft.options[0], id: 'o2', name: 'Herringbone' }] };
    const snap = buildSnapshot(two, { ...EMPTY_BUSINESS, name: 'Ace Tiling' }, { projectName: 'Bathroom', system: 'metric', geometry: 'g', now: new Date('2026-12-12T12:00:00Z') });
    expect(snap.options.map((o) => [o.label, o.recommended])).toEqual([['A', true], ['B', false]]);
    expect(JSON.stringify(snap)).not.toContain('bufferPct');
    expect(snap.fingerprint).toBe(fingerprint(two, 'g'));
    expect(SnapshotSchema.safeParse(snap).success).toBe(true);
    expect(DraftSchema.safeParse(two).success).toBe(true);
  });
});
