import { describe, expect, it, beforeEach } from 'vitest';
import { BriefIn, EstimateIn } from '../../api/_lib/schemas';
import { buildBriefRequest, buildEstimateRequest } from '../src/api/ai';
import { captureSurfaces, geometrySig } from '../src/components/Proposal/capture';
import { fillOption } from '../src/components/Proposal/fill';
import { EMPTY_PRICE_LIST, type PriceList } from '../src/components/Proposal/priceList';
import { DraftSchema, EMPTY_DRAFT } from '../src/components/Proposal/types';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { jobExtras } from '../src/hooks/useMaterials';
import { useOrderStore } from '../src/store/orderStore';
import { unheated } from '../src/store/heat';
import { materialLines } from '../src/utils/materials';
import { BEFORE, IN, layAll, reset, s, setUp } from './helpers041';

// 044 R6 — heating beside everything else a floor can have: nothing of the tile changes, and nothing new is sent.
beforeEach(reset);
const TUB = [{ kind: 'tub' as const, x: 0, y: 0, width: 30 * IN, height: 20 * IN }];
const base = { on: true, height: 4 * IN, source: 'floor', corner: 'mitre' } as const;
const FLOORS = Object.keys(BEFORE).filter((n) => !/^wall run/.test(n));
const heatAll = () => {
  const { plan, activeRoomId } = s();
  for (const id of plan ? plan.rooms.map((r) => r.id) : [null]) {
    if (id) s().setActiveRoom(id);
    s().setHeat({ system: 'cable-warmup', keepOuts: TUB, shower: true });
  }
  if (plan) s().setActiveRoom(activeRoomId!);
};
const tile = () => {
  const { surfaces } = captureSurfaces(captureStateNow(), useOrderStore.getState());
  const st = s();
  return JSON.stringify({ surfaces, sig: geometrySig(surfaces), layouts: st.plan ? st.roomLayouts : st.layout });
};

describe.each(FLOORS)('%s', (name) => {
  const start = (withBase: boolean) => {
    setUp(name);
    if (s().room.shower) s().setCurbTile({ on: true });
    else if (withBase) s().setBaseboard(base);
    layAll();
  };
  it('its tiles, border, rug, sheets, baseboard, curb, surfaces and fingerprint are the same heated', () => {
    start(true);
    const was = tile();
    heatAll();
    layAll();
    expect(captureStateNow().plan?.rooms.every((r) => r.heat?.on) ?? s().room.heat?.on).toBe(true);
    expect(tile()).toBe(was);
  });
  it('what goes to the assistant and into a proposal still fits their schemas', () => {
    start(false);
    heatAll();
    layAll();
    const b = JSON.parse(JSON.stringify(buildBriefRequest()));
    expect(BriefIn.safeParse(b).error?.issues ?? []).toEqual([]);
    const e = JSON.parse(JSON.stringify(buildEstimateRequest({ tile: 4, tileUnit: 'tile', adhesive: 0.6, grout: 2, labour: 55 }, '$')));
    expect(EstimateIn.safeParse(e).error?.issues ?? []).toEqual([]);
    if (jobExtras()?.heat?.some((r) => r.plan.picks.length)) expect(JSON.stringify(e)).toMatch(/Heating cable/);
    const { surfaces } = captureSurfaces(captureStateNow(), useOrderStore.getState());
    const list = { ...structuredClone(EMPTY_PRICE_LIST), unit: 'ft2', materials: [{ id: 'm1', name: 'Heating cable', kind: 'other', unit: 'box', price: 90, coverage: 40, on: 'all' }, { id: 'm2', name: 'Sealer', kind: 'other', unit: 'bottle', price: 20, coverage: 100, on: 'all' }] } as PriceList;
    const f = fillOption({ surfaces, prices: { tile: {}, labour: null } }, list, 'ft2', undefined, 0, materialLines(surfaces, {}, list, 'imperial', jobExtras()));
    const draft = { ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '2026-12-25T10:00:00.000Z', geometrySig: geometrySig(surfaces), surfaces: f.surfaces, pictures: { plan: null, walls: [] }, prices: f.prices }] };
    expect(DraftSchema.safeParse(JSON.parse(JSON.stringify(draft))).error?.issues ?? []).toEqual([]);
  });
});

it('undoing or redoing a heating edit keeps the layout: the worker would not lay it again', () => {
  setUp('single room');
  const laid = s().layout;
  s().setHeat({ keepOuts: TUB });
  s().setHeat({ system: 'mesh-nuheat' });
  s().undoShape();
  expect(s().layout).toBe(laid);
  s().undoShape();
  s().redoShape();
  expect(s().layout).toBe(laid);
  // What the worker is given is the same too; another size is not.
  expect(unheated(s().room)).toEqual({ width: s().room.width, height: s().room.height });
  s().resizeRoomRect(3000, 3000);
  s().undoShape();
  expect(s().layout).toBeNull();
});
