import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG, computeAlignmentOffset, computeLayout, optimize, withMix, type LayoutResult, type RoomMix } from '@tileflow/geometry';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { bufferOf, EMPTY_ORDER, useOrderStore } from '../src/store/orderStore';
import { tileTotals } from '../src/store/planHelpers';
import { showerCount } from '../src/store/planFeatures';
import { captureSurfaces, geometrySig } from '../src/components/Proposal/capture';
import { materialLines } from '../src/utils/materials';
import { EMPTY_PRICE_LIST } from '../src/components/Proposal/priceList';
import { productLines, rowOrders } from '../src/utils/order';
import { regionCutLists } from '../src/hooks/useCutList';
import { sheetRooms, type SheetRoom } from '../src/components/Print/SetOutSheet';
import { floorJob } from '../src/components/Job/useJobData';

// 031 — the same floor as a single room and as a plan room: the same tiles, cuts, order and materials.
const IN = 25.4;
const FT = 12 * IN;
const initial = store.getState();
beforeEach(() => { store.setState(initial, true); useOrderStore.getState().load(EMPTY_ORDER); });
afterEach(() => { store.setState(initial, true); useOrderStore.getState().load(EMPTY_ORDER); });
const s = () => store.getState();

const band = { width: 6 * IN, height: 3 * IN, rows: 1, corners: 'mitre' as const };
const border: RoomMix = { border: { ...band, inset: 0 } };
const rug: RoomMix = { inlay: { x: 2 * FT, y: 3 * FT, width: 3 * FT, height: 4 * FT, tile: { width: 4 * IN, height: 4 * IN, pattern: 'checkerboard' }, alignment: 'center-grout', frame: { ...band, height: 2 * IN } } };

/** The worker's steps for the floor on screen. */
function lay(): LayoutResult {
  const st = s();
  const room = layoutRoom(st);
  const o = st.alignment === 'optimize' ? null : computeAlignmentOffset(room, st.tileConfig, st.alignment);
  const l = o ? computeLayout(room, st.tileConfig, o.offsetX, o.offsetY, st.optimizationConfig.weights) : optimize(room, st.tileConfig, DEFAULT_OPTIMIZATION_CONFIG).bestLayout;
  return withMix(l, room, st.tileConfig);
}
function finish() {
  const l = lay();
  const { plan, activeRoomId, roomLayouts } = s();
  store.setState({ layout: l, ...(plan && activeRoomId ? { roomLayouts: { ...roomLayouts, [activeRoomId]: l } } : {}) });
  return l;
}
const sheet = (): SheetRoom[] => sheetRooms(s(), true, null).rooms;
function everything() {
  const st = s();
  const l = st.layout!;
  const surfaces = captureSurfaces(st, EMPTY_ORDER).surfaces;
  const r = sheet()[0];
  const job = floorJob(r, Boolean(st.plan), {}, 10, 'imperial');
  const size = (g: { width: number; height: number; count: number }) => `${g.count}× ${g.width.toFixed(1)}×${g.height.toFixed(1)}`;
  return {
    products: productLines(l, st.tileConfig, 10).map((p) => [p.id, p.placed, p.orders, p.pct, Math.round(p.areaMm2)]),
    captured: surfaces.map((x) => [x.id.replace(/^[^:]+/, 'R'), x.product, x.areaMm2, x.placed, x.orders, x.wastePct]),
    sig: geometrySig(surfaces).replace(/^f:[^:]+/, 'f:R'),
    materials: materialLines(surfaces, {}, EMPTY_PRICE_LIST, st.system).map((m) => [m.name, m.qty, m.need]),
    cuts: r.cuts.groups.map(size).sort(),
    showerCuts: r.cuts.shower,
    start: r.setOut.lines.map((l) => [Math.round(l.toNeg), Math.round(l.toPos)].sort((a, b) => a - b)),
    regionCuts: regionCutLists(r.layout, 'imperial').map((x) => [x.id, x.groups.map(size)]),
    shower: r.shower && {
      rise: r.shower.slope.rise.toFixed(5), volume: Math.round(r.shower.slope.volume), curb: r.shower.slope.curb?.aboveDrain.toFixed(5),
      flags: r.shower.slope.flags.map((f) => f.kind), fit: r.shower.suit?.fit,
    },
    joints: r.joints && [r.joints.bays, r.joints.length.perimeter.toFixed(3)],
    job: [job.order, job.rows.reduce((n, x) => n + x.count, 0)],
    drains: showerCount(st),
  };
}

describe('single room = plan room', () => {
  const cases: [string, () => void][] = [
    ['plain', () => {}],
    ['border', () => s().setMix(border)],
    ['rug with a frame', () => s().setMix(rug)],
    ['border and rug', () => s().setMix({ ...border, ...rug })],
    ['shower', () => { s().makeShowerFloor(); s().moveDrain({ x: 20 * IN, y: 15 * IN }); }],
    ['linear shower', () => {
      s().makeShowerFloor();
      s().setShower({ ...s().room.shower!, drain: { kind: 'linear', wall: 3, offset: 50, length: 700, width: 60 } });
    }],
  ];
  for (const [name, set] of cases) {
    it(name, () => {
      set();
      finish();
      const single = everything();
      expect(single.captured.length).toBe(name === 'plain' || name.includes('shower') ? 1 : name === 'border' ? 2 : name === 'border and rug' ? 4 : 3);
      s().convertToPlan();
      finish();
      expect(everything()).toEqual(single);
      // The plan's own totals agree with the room's products.
      const st = s();
      const rows = tileTotals(st.plan!, st.derived, st.roomLayouts, bufferOfNow());
      expect(rows.map((t) => [t.tiles, rowOrders(t), Math.round(t.area)])).toEqual(single.products.map((p) => [(p[1] as number[]).reduce((a, n) => a + n, 0), p[2], p[4]]));
    });
  }
});

function bufferOfNow() {
  const order = useOrderStore.getState();
  return (scope: 'room' | 'run', id: string, pattern: Parameters<typeof bufferOf>[3]) => bufferOf(order, scope, id, pattern);
}

it('two rooms with the same border share its row; the field keeps its own, and names say which room', () => {
  s().startEmptyPlan();
  s().addRoomRect({ x: 0, y: 0 }, { x: 8 * FT, y: 10 * FT });
  s().addRoomRect({ x: 8 * FT, y: 0 }, { x: 16 * FT, y: 10 * FT });
  for (const r of s().plan!.rooms) {
    s().setActiveRoom(r.id);
    s().setMix(border);
    finish();
  }
  const st = s();
  const rows = tileTotals(st.plan!, st.derived, st.roomLayouts, bufferOfNow());
  expect(rows.map((t) => [t.region, t.rooms.length])).toEqual([[undefined, 2], ['Border', 2]]);
  const ids = captureSurfaces(st, EMPTY_ORDER).surfaces.map((x) => x.name);
  expect(ids).toEqual(['Room 1 — field', 'Room 1 — border', 'Room 2 — field', 'Room 2 — border']);
});
