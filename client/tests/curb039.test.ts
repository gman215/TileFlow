import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TileConfig } from '@tileflow/geometry';
import { ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import { buildSnapshot, captureSurfaces, geometrySig } from '../src/components/Proposal/capture';
import { supplierOrder } from '../src/components/Proposal/supplier';
import { EMPTY_BUSINESS, EMPTY_DRAFT, SurfaceSchema } from '../src/components/Proposal/types';
import { sheetRooms } from '../src/components/Print/SetOutSheet';
import { floorJob, jobSections } from '../src/components/Job/useJobData';
import { floorCutLists, regionCutLists } from '../src/hooks/useCutList';
import { bufferOf, EMPTY_ORDER } from '../src/store/orderStore';
import { tileTotals } from '../src/store/planHelpers';
import { layoutOrder, productLines, rowOrders } from '../src/utils/order';
import { statsDto } from '../src/api/ai';
import { curbText, validCurbTile } from '../src/utils/shower';
import { materialLines } from '../src/utils/materials';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { captureOf, fitted, IN, type System } from './helpers038';
import { floors, layFloor } from './helpers039';

// 039 — a tiled curb in every list, in a single room and in a plan.

const initial = store.getState();
beforeEach(() => store.setState(initial, true));
afterEach(() => store.setState(initial, true));
const s = () => store.getState();
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const own: TileConfig = { width: 300, height: 600, grout: 3, pattern: 'grid' };
const surfaces = () => captureSurfaces(s(), EMPTY_ORDER).surfaces;
const cases = (['imperial', 'metric'] as System[]).flatMap((sys) =>
  floors.filter(([n]) => n.includes('shower')).flatMap(([n, make]) => [undefined, own].map((tile): [string, System, () => void, TileConfig | undefined] => [`${sys}: ${n}${tile ? ', its own tile' : ''}`, sys, () => make(sys), tile]))
);

describe('the curb in every list', () => {
  it.each(cases)('%s', (_n, sys, make, tile) => {
    make();
    const plain = layFloor();
    const [wasSurfaces, wasSig] = [surfaces(), geometrySig(surfaces())];
    // Off until it is asked for.
    expect('curb' in plain).toBe(false);
    s().setCurbTile({ on: true, ...(tile ? { tile } : {}) });
    const layout = layFloor();
    const { curb, ...floor } = layout;
    expect(floor).toEqual(plain);

    const st = s();
    const lines = productLines(layout, st.tileConfig, 10);
    const line = lines[lines.length - 1];
    const placed = curb!.result.fullTileCount + curb!.result.cutTileCount;
    expect(line).toMatchObject({ id: 'curb', name: 'Curb', pct: 10, tile: tile ?? st.tileConfig });
    expect(sum(line.placed)).toBe(placed);
    // The floor's own lines are what they were.
    expect(lines.slice(0, -1).map((l) => [l.order, l.areaMm2])).toEqual(productLines(plain, st.tileConfig, 10).map((l) => [l.order, l.areaMm2]));
    const orders = lines.map((l) => l.order);
    expect(layoutOrder(layout, 10)).toBe(sum(orders));
    expect(statsDto()!.layout.totalTiles).toBe(sum(lines.map((l) => sum(l.placed))));
    if (st.plan) expect(tileTotals(st.plan, st.derived, st.roomLayouts, (k, i, p) => bufferOf(EMPTY_ORDER, k, i, p)).map((t) => sum(rowOrders(t)))).toEqual(orders);

    const now = surfaces();
    expect(now.map((x) => sum(x.orders))).toEqual(orders);
    expect(now.slice(0, -1).map((x) => x.areaMm2)).toEqual(wasSurfaces.map((x) => x.areaMm2));
    expect(now[now.length - 1]).toMatchObject({ kind: 'floor', areaMm2: Math.round(curb!.result.roomArea) });
    expect(now[now.length - 1].id).toMatch(/:curb$/);
    expect(sum(supplierOrder(now, { list: null, attic: {}, boxSizes: {}, unit: 'ft2', sizeName: (x) => x.product }).tiles.map((t) => t.pieces))).toBe(sum(orders));
    // More is tiled, so an option taken before is out of date; one key each, all known.
    expect(geometrySig(now)).not.toBe(wasSig);
    expect(geometrySig(now).split('|')).toHaveLength(wasSig.split('|').length);
    const known = new Set(captureOf(fitted(sys, true)).flatMap(Object.keys));
    expect(now.flatMap(Object.keys).filter((k) => !known.has(k))).toEqual([]);
    for (const x of now) expect(SurfaceSchema.safeParse(x).success).toBe(true);
    const sig = geometrySig(now);
    const snap = buildSnapshot({ ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces: now, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] }, EMPTY_BUSINESS, { projectName: 'P', system: sys, geometry: sig });
    expect(ProposalSnapshotSchema.safeParse(JSON.parse(JSON.stringify(snap))).success).toBe(true);

    // Cuts: c1, c2 …, each piece once; not on any drawing of the floor.
    const cuts = regionCutLists(layout, sys).find((x) => x.id === 'curb')!;
    expect(cuts.groups.map((g) => g.label)).toEqual(cuts.groups.map((_, i) => `c${i + 1}`));
    expect([cuts.pieces, cuts.tiles]).toEqual([curb!.pieces, curb!.result.cutTileCount]);
    expect(floorCutLists(layout, sys).some((x) => x.id === 'curb')).toBe(false);
    const job = floorJob(sheetRooms(st, true, 'interior').rooms[0], Boolean(st.plan), {}, 10, sys);
    expect(job.order.order).toBe(sum(orders));
    const section = jobSections(job).find((x) => x.id === 'curb')!;
    expect(sum(section.rows.map((r) => r.count))).toBe(curb!.pieces);
    for (const r of section.rows) {
      expect(r.walls).toMatch(/^Curb — (top|inside face|outside face)/);
      expect(r.pieces).toEqual([]);
    }
    expect(curbText(curb!, sys)).toContain(`${placed} tiles`);
  });
});

describe('thinset and grout', () => {
  it.each(floors.filter(([n]) => n.includes('with a curb')))('%s: the curb is set and grouted too', (_n, make) => {
    make('imperial');
    layFloor();
    const need = () => materialLines(surfaces(), {}, null, 'metric').filter((m) => m.kind === 'grout').map((m) => parseFloat(m.need))[0];
    const names = () => materialLines(surfaces(), {}, null, 'metric').filter((m) => m.kind === 'thinset').length;
    const was = need();
    s().setCurbTile({ on: true, width: 1000 });
    layFloor();
    expect(need()).toBeGreaterThan(was);
    expect(names()).toBeGreaterThan(0);
  });
});

describe('the store', () => {
  it.each(floors.filter(([n]) => n.includes('with a curb')))('%s: one undo step an edit, kept through an outline edit and while off, gone with the shower', (_n, make) => {
    make('imperial');
    const past = () => s().shapePast.length;
    const n = past();
    s().setCurbTile({ on: true });
    expect(s().room.curbTile).toEqual({ on: true, width: 5 * IN });
    expect(past()).toBe(n + 1);
    s().undoShape();
    expect(s().room.curbTile).toBeUndefined();
    s().redoShape();
    s().setCurbTile({ length: 700, tile: own });
    for (const bad of [{ width: 0 }, { length: NaN }, { width: 5000 }]) s().setCurbTile(bad);
    expect(s().room.curbTile).toEqual({ on: true, width: 5 * IN, length: 700, tile: own });
    s().setShower({ ...s().room.shower!, curb: { ...s().room.shower!.curb!, height: 150 } });
    expect(s().room.curbTile!.length).toBe(700);
    if (!s().plan) {
      s().setRoomWidthMM(2000);
      expect(s().room.curbTile!.length).toBe(700);
      const room = s().room;
      s().convertToPlan();
      expect(s().plan!.rooms[0].curbTile).toEqual(room.curbTile);
      expect(s().room.curbTile).toEqual(room.curbTile);
    }
    s().setShower(null);
    expect(s().room.curbTile).toBeUndefined();
    expect(JSON.stringify(s().plan ?? {})).not.toContain('curbTile');
    // No shower, nothing to tile.
    s().setCurbTile({ on: true });
    expect(s().room.curbTile).toBeUndefined();
  });

  it('a stored one is read with care', () => {
    expect(validCurbTile({ on: true, width: 100, length: 'x', tile: { width: 1 }, more: 1 })).toEqual({ on: true, width: 100 });
    for (const bad of [null, 3, { width: 100 }, { on: true, width: 0 }, { on: true }]) expect(validCurbTile(bad)).toBeNull();
    const tile = { ...own, pattern: 'constructor' };
    expect(validCurbTile({ on: false, width: 100, tile })).toEqual({ on: false, width: 100 });
  });
});
