import { computeAlignmentOffset, computeLayout, DEFAULT_OPTIMIZATION_CONFIG as C, layoutRun, optimize, resolveRun, withMix, type LayoutResult, type RoomMix, type TileConfig } from '@tileflow/geometry';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { bufferOf, EMPTY_ORDER, SINGLE_ROOM, useOrderStore } from '../src/store/orderStore';
import { useProposalStore } from '../src/store/proposalStore';
import { usePriceListStore } from '../src/store/priceListStore';
import { EMPTY_PRICE_LIST } from '../src/components/Proposal/priceList';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { supplierOrder } from '../src/components/Proposal/supplier';
import { tileSize } from '../src/components/Proposal/format';
import { materialLines } from '../src/utils/materials';
import { applyShower, defaultShower } from '../src/store/shower';

/** 037 — the six kinds of job the brief and the estimate have to agree with, laid out for real in the store. */

export const IN = 25.4;
export const FT = 12 * IN;
export const MOSAIC = '50.8x50.8';
export const mosaic: TileConfig = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' };
const plank: TileConfig = { width: 24 * IN, height: 12 * IN, grout: IN / 8, pattern: 'offset-1/3' };
export const s = () => store.getState();
const initial = store.getState();

export function reset() {
  store.setState(initial, true);
  useOrderStore.getState().load(EMPTY_ORDER);
  useProposalStore.getState().reset();
  usePriceListStore.setState({ list: structuredClone(EMPTY_PRICE_LIST) });
  s().setSystem('imperial');
}

/** The worker's steps, for the floor on screen. */
function layFloor(): LayoutResult {
  const st = s();
  const room = layoutRoom(st);
  const o = st.alignment === 'optimize' ? null : computeAlignmentOffset(room, st.tileConfig, st.alignment);
  const l = o ? computeLayout(room, st.tileConfig, o.offsetX, o.offsetY, st.optimizationConfig.weights) : optimize(room, st.tileConfig, C).bestLayout;
  return withMix(l, room, st.tileConfig);
}

/** Lays every room and run, as the app would have by now. */
export function layAll() {
  const { plan } = s();
  if (plan) {
    const active = s().activeRoomId;
    const roomLayouts: Record<string, LayoutResult> = {};
    for (const r of plan.rooms) {
      s().setActiveRoom(r.id);
      roomLayouts[r.id] = layFloor();
    }
    s().setActiveRoom(active);
    store.setState({ roomLayouts, layout: active ? roomLayouts[active] : null });
  } else store.setState({ layout: layFloor() });
  const st = s();
  store.setState({ isComputing: false, runLayouts: Object.fromEntries(st.wallRuns.map((r) => [r.id, layoutRun(resolveRun(r, st.plan, st.derived).run, C)])) });
}

const single = (tile: TileConfig = plank) => {
  store.setState({ room: { width: 8 * FT, height: 10 * FT }, tileConfig: tile, alignment: 'center-tile' });
};
/** A shower run: three walls, a niche on the middle one tiled inside in its own mosaic. */
function nicheRun() {
  s().addRun('shower');
  const id = s().wallRuns[0].id;
  store.setState({
    wallRuns: s().wallRuns.map((r) => ({
      ...r,
      name: 'Shower walls',
      tileConfig: plank,
      panels: r.panels.map((p, i) => (i === 1 ? { ...p, features: [{ id: 'n1', kind: 'niche', x: 24 * IN, y: 48 * IN, width: 12 * IN, height: 24 * IN, interior: { tiled: true, depth: 3.5 * IN, tile: mosaic } }] } : p)),
    })),
    activeRunId: id,
    view: 'walls',
  });
}
const mix: RoomMix = {
  border: { width: 6 * IN, height: 3 * IN, rows: 1, inset: 0, corners: 'mitre' },
  inlay: { x: 2 * FT, y: 3 * FT, width: 3 * FT, height: 4 * FT, tile: { width: 4 * IN, height: 4 * IN, pattern: 'checkerboard' }, alignment: 'center-grout', frame: { width: 6 * IN, height: 2 * IN, rows: 1, corners: 'mitre' } },
};

export const CASES: Record<string, () => void> = {
  'single room': () => {
    single();
    store.setState({ boxSizes: { '304.8x609.6': 8 } });
    useOrderStore.getState().setAttic('304.8x609.6', { count: 1, unit: 'boxes' });
  },
  'plan room': () => {
    s().startEmptyPlan();
    s().addRoomRect({ x: 2000, y: 1000 }, { x: 2000 + 8 * FT, y: 1000 + 10 * FT });
    s().addRoomRect({ x: 2000 + 8 * FT, y: 1000 }, { x: 2000 + 16 * FT, y: 1000 + 10 * FT });
    s().setActiveRoom(s().plan!.rooms[0].id);
  },
  'wall run, niche in another tile': nicheRun,
  'wall run with a niche and an accent band': () => {
    nicheRun();
    store.setState({ wallRuns: s().wallRuns.map((r) => ({ ...r, band: { on: true, bottom: 40 * IN, rows: 1, tile: { width: 6 * IN, height: 3 * IN, grout: IN / 8, pattern: 'grid' } } })) });
  },
  'border and rug': () => {
    single();
    s().setMix(mix);
  },
  'shower floor': () => {
    single(mosaic);
    const { room, alignment } = applyShower({ width: 3 * FT, height: 5 * FT }, 'center-tile', defaultShower({ width: 3 * FT, height: 5 * FT }, 'imperial'));
    store.setState({ room, alignment });
  },
  'mosaic on sheets, floor and niche': () => {
    CASES['shower floor']();
    nicheRun();
    useOrderStore.getState().setSheet(MOSAIC, { pieces: 36, width: 12 * IN, height: 12 * IN, perBox: 10 });
  },
};

export function setUp(name: string) {
  reset();
  CASES[name]();
  layAll();
}

/** What the supplier order and the Materials panel say now. */
export function appFigures() {
  const { surfaces } = captureSurfaces(captureStateNow(), useOrderStore.getState());
  const { system, boxSizes } = s();
  const o = useOrderStore.getState();
  const list = usePriceListStore.getState().list;
  const materials = materialLines(surfaces, o.materials ?? {}, list, system);
  return { surfaces, materials, order: supplierOrder(surfaces, { list, attic: o.attic, boxSizes, unit: system === 'imperial' ? 'ft2' : 'm2', sizeName: (x) => tileSize(x.tile, system), materials }) };
}
export { bufferOf, SINGLE_ROOM, store };
