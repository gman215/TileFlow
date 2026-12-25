import { planFloorScene, singleRoomScene, type LayoutResult, type PatternType } from '@tileflow/geometry';
import { estimateJob } from '../src/ai/job';
import { cutListSignature } from '../src/components/Job/ticks';
import { floorJob } from '../src/components/Job/useJobData';
import { sheetRooms } from '../src/components/Print/SetOutSheet';
import { canonicalJson, fingerprint, fnv64, geometrySig } from '../src/components/Proposal/capture';
import { EMPTY_DRAFT } from '../src/components/Proposal/types';
import { orderCsv, orderText } from '../src/components/Proposal/supplier';
import { projectPayload } from '../src/hooks/useProjectActions';
import { regionCutLists } from '../src/hooks/useCutList';
import { bufferOf, useOrderStore } from '../src/store/orderStore';
import { tileTotals } from '../src/store/planHelpers';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { layoutOrder, productLines } from '../src/utils/order';
import { appFigures, CASES as JOBS, FT, IN, layAll, reset, s } from './helpers037';

export { FT, IN, layAll, reset, s };

/** 041 — every kind of floor there was before baseboards, laid for real in the store. */
const rect = (w: number, h: number, pattern: PatternType = 'grid', tw = 12, th = 24) => {
  store.setState({ room: { width: w * FT, height: h * FT }, alignment: 'center-tile', tileConfig: { width: tw * IN, height: th * IN, grout: IN / 8, pattern } });
};
export const L_ROOM = {
  width: 12 * FT, height: 10 * FT,
  shape: {
    boundary: { vertices: [[0, 0], [12, 0], [12, 6], [7, 6], [7, 10], [0, 10]].map(([x, y]) => ({ x: x * FT, y: y * FT })) },
    holes: [{ vertices: [[2, 2], [4, 2], [4, 4], [2, 4]].map(([x, y]) => ({ x: x * FT, y: y * FT })) }],
  },
};
/** Two 8 × 10 ft rooms with a door between them. */
export function twoRooms(linked = false) {
  s().startEmptyPlan();
  s().addRoomRect({ x: 2000, y: 1000 }, { x: 2000 + 8 * FT, y: 1000 + 10 * FT });
  s().addRoomRect({ x: 2000 + 8 * FT, y: 1000 }, { x: 2000 + 16 * FT, y: 1000 + 10 * FT });
  const p = s().plan!;
  const x = (id: string) => p.nodes.find((n) => n.id === id)!.position.x;
  const mid = 2000 + 8 * FT;
  const wall = p.walls.find((w) => Math.abs(x(w.a) - mid) < 1 && Math.abs(x(w.b) - mid) < 1)!;
  s().addOpening(wall.id, 'door');
  s().setActiveRoom(s().plan!.rooms[0].id);
  if (linked) s().continuePattern(s().plan!.rooms[1].id);
}
export const FLOORS: Record<string, () => void> = {
  'L with a cut-out': () => store.setState({ room: L_ROOM, tileConfig: { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'offset-1/2' } }),
  checkerboard: () => rect(9, 11, 'checkerboard', 12, 12),
  chevron: () => rect(9, 11, 'chevron', 6, 24),
  versailles: () => rect(9, 11, 'versailles', 16, 16),
  hexagon: () => rect(9, 11, 'hexagon', 8, 8),
  'diagonal, metric': () => {
    s().setSystem('metric');
    store.setState({ room: { width: 3000, height: 4000 }, alignment: 'center-grout', tileConfig: { width: 300, height: 300, grout: 3, pattern: 'diagonal-45' } });
  },
  'plan with a door': () => twoRooms(),
  'plan, linked rooms': () => twoRooms(true),
};
export const BEFORE = { ...JOBS, ...FLOORS };

export function setUp(name: string) {
  reset();
  BEFORE[name]();
  layAll();
}

/** Ids are random; the figures are not. */
const steady = (v: unknown): unknown => {
  const seen = new Map<string, string>();
  const st = s();
  [...(st.plan?.rooms ?? []), ...(st.plan?.walls ?? []), ...(st.plan?.nodes ?? []), ...(st.plan?.openings ?? []), ...(st.plan?.groups ?? []), ...st.wallRuns, ...st.wallRuns.flatMap((r) => r.panels)].forEach((x, i) => seen.set(x.id, `id${i}`));
  return JSON.parse([...seen].reduce((t, [id, to]) => t.split(id).join(to), JSON.stringify(v ?? null)));
};
const hash = (v: unknown) => fnv64(canonicalJson(steady(v), true));
const tally = (l: LayoutResult) => [l.fullTileCount, l.cutTileCount, ...(l.regions ?? []).map((r) => `${r.id} ${r.result.fullTileCount}+${r.result.cutTileCount}`)];

/** Every figure a floor has anywhere in the app; the long ones as hashes. */
export function everything() {
  const st = s();
  const layouts = st.plan ? st.plan.rooms.map((r) => st.roomLayouts[r.id]) : [st.layout!];
  const { surfaces, materials, order } = appFigures();
  const sig = steady(geometrySig(surfaces)) as string;
  const rooms = sheetRooms(st, true, null).rooms;
  const buffer = bufferOf.bind(null, useOrderStore.getState());
  const jobs = rooms.map((r) => floorJob(r, !!st.plan, st.boxSizes, buffer('room', r.id, r.tileConfig.pattern), st.system));
  const est = estimateJob()!;
  const scene = st.plan
    ? planFloorScene(st.plan, st.derived!, st.roomLayouts, st.roomOrigins, st.plan.rooms.map((r) => r.id))
    : singleRoomScene(st.room, st.layout!, st.tileConfig, { alignment: st.alignment, weights: st.optimizationConfig.weights });
  const option = { id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces: steady(surfaces) as typeof surfaces, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } };
  return JSON.parse(JSON.stringify({
    counts: layouts.map(tally),
    layouts: hash(layouts),
    orders: rooms.map((r) => [layoutOrder(r.layout, 10), ...productLines(r.layout, r.tileConfig, 10).map((p) => [p.id, p.placed, p.orders, Math.round(p.areaMm2)])]),
    totals: st.plan ? tileTotals(st.plan, st.derived, st.roomLayouts, buffer).map((t) => [t.key, t.tiles, t.cuts, Math.round(t.area), t.units, t.buffers]) : null,
    surfaces: (steady(surfaces) as typeof surfaces).map((x) => [x.id, x.name, x.product, x.areaMm2, x.placed, x.orders, x.boxes, x.sheets ? JSON.stringify(x.sheets) : null]),
    surfaceHash: hash(surfaces),
    sig,
    fingerprint: fingerprint({ ...EMPTY_DRAFT, options: [option as never] }, sig),
    supplier: [orderText(order, 'Order'), orderCsv(order)].map((t) => hash(t)),
    materials: materials.map((m) => [m.name, m.qty, m.need]),
    cuts: rooms.map((r) => [r.cuts.groups.length, ...regionCutLists(r.layout, st.system).map((x) => x.groups.length)]),
    job: hash(jobs.map((j) => [j.rows, j.regions, j.order, j.drawing])),
    ticks: jobs.map((j) => [j.scopeKey, cutListSignature(j.rows), ...j.regions.map((g) => [g.id, cutListSignature(g.rows)])]).map(hash),
    estimate: hash([est.job, est.lines, est.areas, est.areaM2]),
    facts: est.job.facts,
    payload: hash(projectPayload()),
    payloadKeys: [Object.keys(projectPayload()).sort(), Object.keys(projectPayload().mix ?? {}).sort()],
    room: hash(layoutRoom(st)),
    scene: hash([scene.rooms.map((r) => [r.key, r.tiles.tiles.length]), scene.presets]),
  }));
}
