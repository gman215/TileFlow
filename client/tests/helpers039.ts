import { DEFAULT_OPTIMIZATION_CONFIG as C, computeAlignmentOffset, computeLayout, optimize, withMix, type LayoutResult, type RoomMix, type TileConfig, type WallRun } from '@tileflow/geometry';
import { sheetRooms } from '../src/components/Print/SetOutSheet';
import { floorJob } from '../src/components/Job/useJobData';
import { cutListSignature } from '../src/components/Job/ticks';
import { canonicalJson, captureSurfaces, fnv64 } from '../src/components/Proposal/capture';
import { projectPayload } from '../src/hooks/useProjectActions';
import { regionCutLists } from '../src/hooks/useCutList';
import { EMPTY_ORDER } from '../src/store/orderStore';
import { defaultPlanShower } from '../src/store/planFeatures';
import { tileTotals } from '../src/store/planHelpers';
import { bufferOf } from '../src/store/orderStore';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { floorTiles } from '@tileflow/geometry';
import { productLines, rowOrders } from '../src/utils/order';
import { banded, fitted, IN, mosaicOf, onPanel, printOf, type System } from './helpers038';

/** 039 — the floors and runs a bench or curb could touch, and every figure they have in the app. */
const s = () => store.getState();
const hash = (v: unknown) => fnv64(canonicalJson(JSON.parse(JSON.stringify(v))));
export const U = (system: System, inches: number, mm: number) => (system === 'metric' ? mm : inches * IN);

/** The worker's steps for the floor on screen. */
export function layFloor(): LayoutResult {
  const st = s();
  const room = layoutRoom(st);
  const o = st.alignment === 'optimize' ? null : computeAlignmentOffset(room, st.tileConfig, st.alignment);
  const l = withMix(o ? computeLayout(room, st.tileConfig, o.offsetX, o.offsetY, st.optimizationConfig.weights) : optimize(room, st.tileConfig, C).bestLayout, room, st.tileConfig);
  const { plan, activeRoomId, roomLayouts } = s();
  store.setState({ layout: l, ...(plan && activeRoomId ? { roomLayouts: { ...roomLayouts, [activeRoomId]: l } } : {}) });
  return l;
}

/** Ids are random: each by where it first comes. */
const tidy = (v: unknown): unknown => {
  const { plan } = s();
  let text = JSON.stringify(v);
  [...(plan?.nodes ?? []), ...(plan?.walls ?? []), ...(plan?.rooms ?? [])].forEach((x, i) => (text = text.split(`"${x.id}"`).join(`"#${i}"`)));
  return JSON.parse(text);
};

export function floorFigures(system: System) {
  const st = s();
  const l = st.layout!;
  const r = sheetRooms(st, true, 'interior').rooms[0];
  const job = floorJob(r, Boolean(st.plan), {}, 10, system);
  const id = (x: string) => x.replace(/^[^:]+/, 'R');
  const surfaces = captureSurfaces(st, EMPTY_ORDER).surfaces.map((x) => ({ ...x, id: id(x.id) }));
  return {
    counts: [l.fullTileCount, l.cutTileCount, l.regions?.length ?? 0],
    products: productLines(l, st.tileConfig, 10).map((p) => [p.id, p.placed, p.orders, Math.round(p.areaMm2)]),
    totals: st.plan ? tileTotals(st.plan, st.derived, st.roomLayouts, (k, i, p) => bufferOf(EMPTY_ORDER, k, i, p)).map((t) => [t.region ?? '', rowOrders(t), Math.round(t.area)]) : [],
    layout: hash([l.tiles, l.regions, l.floorArea ?? null]),
    cuts: hash([r.cuts, regionCutLists(l, system)]),
    ticks: cutListSignature(job.rows),
    job: hash([job.rows, job.regions, job.drawing, { ...job.order }]),
    shower: hash(r.shower?.slope ?? null),
    scene: hash(Object.values(floorTiles(l, { x: 0, y: 0 }).faces).map((f) => f.positions.length)),
    surfaces,
    ...printOf(surfaces),
  };
}

export const floorTile = (system: System): TileConfig => mosaicOf(system);
const border = (system: System): RoomMix => ({ border: { width: U(system, 6, 150), height: U(system, 3, 75), rows: 1, inset: 0, corners: 'mitre' } });

const setTile = (t: TileConfig) => {
  const { plan, activeRoomId } = s();
  if (plan) store.setState({ plan: { ...plan, rooms: plan.rooms.map((r) => (r.id === activeRoomId ? { ...r, tileConfig: t } : r)) } });
  store.setState({ tileConfig: t });
};

/** Sets the store up; the caller resets it. */
export const floors: [string, (system: System) => void][] = [
  ['a plain floor', (sys) => { s().setSystem(sys); setTile(floorTile(sys)); }],
  ['a floor with a border', (sys) => { s().setSystem(sys); s().setMix(border(sys)); }],
  ['a shower with a curb', (sys) => { s().setSystem(sys); s().makeShowerFloor(); setTile(floorTile(sys)); }],
  ['a shower, large tile, linear drain', (sys) => {
    s().setSystem(sys);
    s().makeShowerFloor();
    setTile({ width: U(sys, 24, 600), height: U(sys, 12, 300), grout: U(sys, 0.125, 3), pattern: 'offset-1/3' });
    s().setShower({ ...s().room.shower!, drain: { kind: 'linear', wall: 0, offset: 25, length: U(sys, 36, 900), width: 60 } });
  }],
  ['a plan shower with a curb and a border', (sys) => {
    s().setSystem(sys);
    s().startEmptyPlan();
    s().addRoomRect({ x: 2000, y: 1000 }, { x: 2000 + U(sys, 60, 1500), y: 1000 + U(sys, 36, 900) });
    const { plan, activeRoomId, derived, room, roomOrigins } = s();
    setTile(floorTile(sys));
    s().setShower(defaultPlanShower(plan!, derived!.rooms.get(activeRoomId!)!, room, roomOrigins[activeRoomId!], sys));
    s().setMix(border(sys));
  }],
];

/** What the project saves of the design. */
export const savedDesign = () => {
  const { room, plan, walls, mix } = projectPayload();
  return hash(tidy({ room, plan, walls, mix }));
};

/** Runs with a band, a window by it and the niche in either tile. */
export const bandRuns = (system: System): [string, WallRun][] => [
  ['band, niche and valve', banded(fitted(system), system)],
  ['band, own niche tile, ledger', banded({ ...fitted(system, true), startHeight: 250 }, system)],
  ['band, a window through it', banded(onPanel(fitted(system), 0, (p) => ({ ...p, features: [{ id: 'w1', kind: 'window', x: 200, y: 900, width: 400, height: 600 }] })), system)],
];
