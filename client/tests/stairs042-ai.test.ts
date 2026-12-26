import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FactDTO } from '../../api/_lib/types';
import { BRIEF_V5 } from '../../api/_lib/prompts';
import { resetGuardForTest } from '../../api/_lib/guard';
import { BriefIn, EstimateIn } from '../../api/_lib/schemas';
import { POST as brief } from '../../api/ai/brief';
import { estimateJob } from '../src/ai/job';
import { buildEstimateView } from '../src/ai/estimate';
import { buildBriefRequest, buildEstimateRequest } from '../src/api/ai';
import { floorPictureInput } from '../src/components/Proposal/picture';
import { useOrderStore } from '../src/store/orderStore';
import { appFigures } from './helpers037';
import { IN, layAll, reset, s, twoRooms } from './helpers041';

// 042 T6 — what the brief, the estimate and the proposal's pictures say of stairs. The model is a stand-in: no live call.
const create = vi.hoisted(() => vi.fn());
vi.mock('../../api/_lib/genai', async (original) => ({
  ...(await original<typeof import('../../api/_lib/genai')>()),
  getClient: () => ({ interactions: { create } }),
}));
async function* stream(text: string) {
  yield { event_type: 'step.delta', delta: { type: 'text', text } };
  yield { event_type: 'interaction.completed' };
}
const prices = { tile: 4, tileUnit: 'tile' as const, adhesive: 0.6, grout: 2, labour: 55 };
const mosaic = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' as const };
const get = (facts: FactDTO[], label: string) => facts.find((f) => f.label === label)?.value;
const make = (patch = {}) => {
  s().addStair();
  s().setStair(s().stairs[0].id, { thickness: 10, ...patch });
  return s().stairs[0];
};
beforeEach(() => {
  reset();
  resetGuardForTest();
  create.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  reset();
  vi.restoreAllMocks();
});

describe('the estimate', () => {
  it('stairs alone: one tile line of 55 with both faces behind it, the trim once, no floor or wall area', () => {
    make();
    const job = estimateJob()!;
    const { order, materials } = appFigures();
    const tile = job.lines.filter((l) => l.category === 'tile');
    expect(tile.map((l) => l.quantity)).toEqual([55]);
    expect(tile.map((l) => l.quantity)).toEqual(order.tiles.map((t) => t.pieces));
    expect(job.lines.filter((l) => l.category === 'adhesive' || l.category === 'grout').map((l) => [l.item, l.quantity])).toEqual(materials.map((m) => [m.name, m.qty]));
    const trim = job.lines.filter((l) => l.id === 'trim');
    expect(trim.map((l) => [l.item, l.quantity])).toEqual([['Edge trim on the stairs', 39]]);
    expect(trim[0].basis).toContain('39 ft');
    const req = buildEstimateRequest(prices, '$')!;
    const { facts, products } = req.stats.job!;
    expect([get(facts, 'Floor area'), get(facts, 'Wall area')]).toEqual([undefined, undefined]);
    // 33 + 23.1 by hand.
    expect(get(facts, 'Stairs area')).toMatch(/^56\.1 ft²$/);
    expect(get(facts, 'Stairs')).toContain('13 risers');
    expect(products.map((p) => p.name.split(', ').pop())).toEqual(['stair treads', 'stair risers']);
    const parsed = EstimateIn.safeParse(req);
    expect(parsed.success ? null : parsed.error.issues).toBeNull();
    // Nothing of the engine's is dropped, and a model's own tile line is.
    const view = buildEstimateView({ lineItems: [{ item: 'Tile', category: 'tile', quantity: 9, unit: 'tiles', unitCost: 1, basis: 'r', source: 'estimated' }], assumptions: [], confidence: 0.5, notes: '' }, prices, job)!;
    expect(view.lines.filter((l) => l.category === 'tile').map((l) => l.quantity)).toEqual([55]);
  });
  it('with rooms: their areas are the rooms’, and the stairs’ stand apart', () => {
    twoRooms();
    layAll();
    const before = get(buildEstimateRequest(prices, '$')!.stats.job!.facts, 'Floor area');
    make();
    const { facts } = buildEstimateRequest(prices, '$')!.stats.job!;
    expect(get(facts, 'Floor area')).toBe(before);
    expect(get(facts, 'Stairs area')).toMatch(/^56\.1/);
  });
});

describe('the brief', () => {
  it('has the flight’s sizes, set-out and orders as its card has them', () => {
    const f = make({ riserTile: mosaic });
    const req = buildBriefRequest(f.id)!;
    expect(BriefIn.safeParse(req).success).toBe(true);
    const { job } = req.stats;
    expect(job!.facts[0].label).toBe('Stairs');
    expect(get(job!.facts, 'Stair edge trim')).toContain('39 ft');
    expect(get(job!.facts, 'Set out from')).toContain('with a joint on it');
    expect(job!.products.map((p) => get(p.facts, 'Order'))).toEqual(['27 tiles, incl. 10%', '973 tiles, incl. 10%']);
  });
  it('one tile on both: the risers’ part of the order, said to be bought with the treads', () => {
    const f = make();
    const { job } = buildBriefRequest(f.id)!.stats;
    expect(job!.products.map((p) => get(p.facts, 'Order'))).toEqual(['27 tiles, incl. 10%', '28 tiles, incl. 10%']);
    expect(get(job!.products[1].facts, 'Bought with')).toContain('the treads');
    expect(useOrderStore.getState().sheets).toEqual({});
  });
  it('the route names it stairs, and asks for walls and floors as before', async () => {
    const f = make();
    create.mockResolvedValue(stream('ok'));
    const post = (body: unknown) => brief(new Request('http://localhost/api/ai/brief', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    expect(await (await post(buildBriefRequest(f.id)!)).text()).toBe('ok');
    const sent = create.mock.calls[0][0];
    expect(JSON.parse(sent.input).kind).toBe('stairs');
    expect(sent.system_instruction).toContain(BRIEF_V5);
    expect(sent.system_instruction).toContain('THIS ONE IS FOR STAIRS');
    s().addRun('shower');
    layAll();
    create.mockResolvedValue(stream('ok'));
    await (await post(buildBriefRequest(s().wallRuns[0].id)!)).text();
    expect(JSON.parse(create.mock.calls[1][0].input).kind).toBe('walls');
    expect(create.mock.calls[1][0].system_instruction).not.toContain('STAIRS');
  });
});

describe('the proposal’s pictures', () => {
  it('no floor picture of a floor nobody is laying', () => {
    make();
    expect([floorPictureInput(s() as never)]).toEqual([null]);
  });
});
