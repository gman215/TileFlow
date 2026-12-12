import { afterEach, describe, expect, it } from 'vitest';
import type { LayoutResult } from '@tileflow/geometry';
import { BriefIn, EstimateIn } from '../../api/_lib/schemas';
import { systemInstruction } from '../../api/_lib/prompts';
import { demoEstimate } from '../../api/ai/estimate';
import { buildBriefRequest, buildEstimateRequest } from '../src/api/ai';
import { overrideEngineQuantities, type EstimateContext } from '../src/ai/estimate';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, EMPTY_ORDER, SINGLE_ROOM } from '../src/store/orderStore';

// 015 R3 — the brief and the estimate are told the room's buffer; the model never computes with it.

const initial = store.getState();
afterEach(() => {
  store.setState(initial, true);
  useOrderStore.getState().load(EMPTY_ORDER);
});

const fakeLayout = { fullTileCount: 20, cutTileCount: 6, roomArea: 3_716_000, wastePercentage: 12.5, smallestCutPiece: 9000, tiles: [] } as unknown as LayoutResult;
const prices = { tile: null, tileUnit: 'tile' as const, adhesive: null, grout: null, labour: null };

describe('the AI inputs carry the buffer (AC-3.2)', () => {
  it('herringbone: 15%, and the order quantity at 15 %', () => {
    store.setState({ tileConfig: { ...initial.tileConfig, pattern: 'herringbone' }, layout: fakeLayout, plan: null });
    const req = buildBriefRequest()!;
    expect(req.formatted.orderBuffer).toBe('15%');
    expect(req.stats.layout.orderQuantity).toBe(30); // ⌈26 × 1.15⌉
    expect(BriefIn.parse(req).formatted.orderBuffer).toBe('15%');
  });

  it('an override is what the model is told', () => {
    store.setState({ tileConfig: { ...initial.tileConfig, pattern: 'grid' }, layout: fakeLayout, plan: null });
    useOrderStore.getState().setRoomBuffer(SINGLE_ROOM, 20);
    const req = buildEstimateRequest(prices, '$')!;
    expect(req.formatted.orderBuffer).toBe('20%');
    expect(req.engine.orderQuantity).toBe(32); // ⌈26 × 1.2⌉
    const parsed = EstimateIn.parse(req);
    // The demo estimate quotes the same string beside the engine's quantity.
    const demo = demoEstimate(parsed);
    expect(demo.lineItems[0].quantity).toBe(32);
    expect(demo.lineItems[0].basis).toContain('20%');
  });

  it('refuses a brief request without the buffer', () => {
    store.setState({ layout: fakeLayout, plan: null });
    const req = buildBriefRequest()!;
    const { orderBuffer: _, ...formatted } = req.formatted;
    expect(BriefIn.safeParse({ ...req, formatted }).success).toBe(false);
  });

  it('routes use the new prompt versions, which quote the buffer', () => {
    expect(systemInstruction('brief')).toContain('"orderBuffer"');
    expect(systemInstruction('brief')).not.toContain('includes a 10% allowance');
    expect(systemInstruction('estimate')).toContain('formatted.orderBuffer');
    expect(systemInstruction('estimate')).not.toContain('includes a 10% allowance');
  });
});

describe('attic stock on the estimate (AC-3.3)', () => {
  const ctx: EstimateContext = {
    system: 'metric', orderQuantity: 30, orderBuffer: '15%', atticTiles: 8,
    roomArea: 3.72, areaUnit: 'm²', roomAreaM2: 3.72, tileFaceArea: 0.18, pattern: 'herringbone',
  };
  const modelLines = [
    { item: 'Tile', category: 'tile' as const, quantity: 99, unit: 'tiles', unitCost: 4, basis: 'model', source: 'engine' as const },
    { item: 'Adhesive', category: 'adhesive' as const, quantity: 20, unit: 'kg', unitCost: 1, basis: 'rate', source: 'estimated' as const },
  ];

  it('adds an attic line after the tile line and keeps the tile quantity the engine’s', () => {
    const out = overrideEngineQuantities(modelLines, ctx);
    expect(out.map((l) => [l.item, l.quantity])).toEqual([['Tile', 30], ['Tile — attic stock', 8], ['Adhesive', 20]]);
    expect(out[1]).toMatchObject({ category: 'tile', source: 'engine', unitCost: 4 });
  });

  it('adds nothing without attic stock', () => {
    expect(overrideEngineQuantities(modelLines, { ...ctx, atticTiles: 0 })).toHaveLength(2);
  });
});
