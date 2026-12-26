/**
 * 037 — what a brief or an estimate is told: the app's own figures for the room
 * or run on screen, or for the whole job.
 *
 * Nothing is counted here. Tiles, sheets, bags and lengths come from the lists
 * the stats card, the Materials panel, the supplier order and the set-out sheet
 * read (`captureSurfaces`, `productLines`, `runLines`, `sheetLines`,
 * `materialLines`, `supplierOrder`); this file words them and gives them ids
 * (Constitution I). Products are whatever those lists hold.
 */
import { wallSizeText } from '../utils/wallText';
import {
  movementJoints,
  placeId,
  resolveRun,
  STAIR_PART,
  runQuality,
  runSetOut,
  showerSlope,
  toLayoutRoom,
  type LayoutResult,
  type PatternType,
  type BaseLayout,
  type Room,
  type RunAnchor,
  type RunLayout,
  type SettingItem,
  type StairFlight,
  type TileConfig,
  type WallRun,
  stripsOf,
} from '@tileflow/geometry';
import type { BriefFormattedDTO, EstimateCategory, FactDTO, JobDTO, JobLineDTO, LayoutStatsDTO } from '@api/_lib/types';
import { ALIGNMENTS } from '../components/Controls/OptimizationPanel';
import { bandText, benchTexts, capTexts, insideText, trimText } from '../components/Controls/RunStatsPanel';
import { PATTERNS } from '../components/Controls/TilePanel';
import { FEATURE_NAMES, wallDisplay } from '../components/Controls/WallRunPanel';
import { captureSurfaces } from '../components/Proposal/capture';
import { convertRate, listProductKey } from '../components/Proposal/fill';
import { groutWidth, tileSize } from '../components/Proposal/format';
import { areaQty, LENGTH_UNIT, lenQty } from '../components/Proposal/math';
import { supplierOrder } from '../components/Proposal/supplier';
import type { AreaUnit, OptionSurface } from '../components/Proposal/types';
import { captureStateNow } from '../components/Proposal/useCapture';
import { currentScreenBuffer } from '../hooks/useOrder';
import { jobExtras } from '../hooks/useMaterials';
import { cardSurfaces } from '../hooks/useSheets';
import { showerView } from '../hooks/useShower';
import { bufferOf, SINGLE_ROOM, useOrderStore } from '../store/orderStore';
import { planWallNames } from '../store/planFeatures';
import { settingsOf } from '../store/planHelpers';
import { effectiveList } from '../store/priceListStore';
import { effectiveSetOut } from '../store/shower';
import { closerJoints, exposureFor, useJointPrefs } from '../store/showerPrefs';
import { useTileFlowStore } from '../store/tileFlowStore';
import { stairLayout, trimOf } from '../store/stairs';
import { offcutText } from '../components/Stairs/stairOrders';
import { boughtWith, stairBoxes, stairLines } from '../utils/stairOrder';
import { FACE_NAME, faceText, stairFeet, stairLength, stairRows, stairSummary, stairWaste } from '../utils/stairText';
import { boxesForOrders, ordersArea, type BoxOrder } from '../utils/boxes';
import { materialLines, materialNeed } from '../utils/materials';
import { formatArea, formatWaste, formatWithUnit, type MeasurementSystem } from '../utils/measurements';
import { atticLine, bufferLabel, lineBoxes, productLines } from '../utils/order';
import { runRows } from '../utils/runCheck';
import { benchEdges, capEdges, nicheEdges, runLines } from '../utils/runOrder';
import { rowText, sheetBoxSizes, sheetLines, buyText, type SheetLine } from '../utils/sheets';
import { heatedRooms, heatText, roomHeat } from '../utils/heat';
import { jobStrips, roomStrips, stripsText } from '../utils/strips';
import { curbText, jointsNote, lengthText, mortarText, showerCheckRows, showerOrderText } from '../utils/shower';

const store = () => useTileFlowStore.getState();
const patternLabel = (p: string) => PATTERNS.find((x) => x.value === p)?.label ?? p;
const alignmentLabel = (a: string) => ALIGNMENTS.find((x) => x.value === a)?.label ?? a;
const pct = (n: number) => `${n}%`;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One printable line within the route's cap: a room called with a line break must not cost the user the brief. */
export const clip = (s: string, max: number) =>
  s
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .slice(0, max)
    .replace(/[\uD800-\uDBFF]$/, '');
/** A card's sentence may start with its own label ("Smallest cut 1 in"): once is enough. */
const fact = (label: string, value: string): FactDTO => {
  const bare = value.startsWith(`${label} `) || value.startsWith(`${label}: `) ? value.slice(label.length).replace(/^:? /, '') : value;
  return { label: clip(label, 60), value: clip(bare, 600) };
};

/** The caps of `JobIn` (api/_lib/schemas.ts); the body stays well under its 32 KB. */
function bounded(j: JobDTO): JobDTO {
  const out: JobDTO = {
    ...j,
    name: clip(j.name, 120),
    covers: j.covers.slice(0, 40).map((c) => clip(c, 120)),
    note: j.note && clip(j.note, 500),
    facts: j.facts.slice(0, 24),
    products: j.products.slice(0, 24).map((p) => ({ name: clip(p.name, 120), facts: p.facts.slice(0, 24) })),
    checks: j.checks.slice(0, 20).map((c) => clip(c, 500)),
    ...(j.lines ? { lines: j.lines.slice(0, 60).map((l) => ({ ...l, item: clip(l.item, 160), unit: clip(l.unit, 24) })) } : {}),
  };
  return new TextEncoder().encode(JSON.stringify(out)).length > 24_000 ? { ...out, covers: out.covers.slice(0, 8), products: out.products.slice(0, 12), checks: out.checks.slice(0, 8) } : out;
}

// ─── The job ──────────────────────────────────────────────────────────────────


/** The rooms and runs behind some surfaces, by name: a border is part of its room, a niche of its run. */
function placesOf(surfaces: Pick<OptionSurface, 'id'>[]): Map<string, string> {
  const { plan, wallRuns, stairs } = store();
  const name = (id: string) => plan?.rooms.find((r) => r.id === id)?.name ?? wallRuns.find((r) => r.id === id)?.name ?? stairs.find((f) => f.id === id)?.name ?? 'Floor';
  return new Map(surfaces.map((s) => [placeId(s.id), name(placeId(s.id))]));
}

/** Everything the supplier order and the Materials panel count now. */
export function jobNow() {
  const { surfaces, skipped } = captureSurfaces(captureStateNow(), useOrderStore.getState());
  const { system, boxSizes } = store();
  const { attic, materials: settings } = useOrderStore.getState();
  const list = effectiveList();
  const unit: AreaUnit = system === 'imperial' ? 'ft2' : 'm2';
  const materials = materialLines(surfaces, settings ?? {}, list, system, jobExtras());
  const order = supplierOrder(surfaces, { list, attic, boxSizes, unit, sizeName: (s) => tileSize(s.tile, system), materials });
  return { surfaces, skipped, materials, order, list, unit, system: system as MeasurementSystem, places: placesOf(surfaces) };
}

/** What a floor without its finished layout, or a floor nobody is laying, means for the reader. */
const skippedNote = (n: number) => (n > 0 ? `${count(n, 'room or run', 'rooms or runs')} not laid out yet, so not counted.` : null);

// ─── The brief: one room or run ───────────────────────────────────────────────

interface Product {
  name: string;
  tile: TileConfig;
  counts: Pick<LayoutResult, 'fullTileCount' | 'cutTileCount'>;
  areaMm2: number;
  orders: number[];
  names: string[];
  pct: number;
  /** 041 — its boxes, where they are not just its order's */
  boxes?: (perBox: number | undefined) => BoxOrder | null;
  /** Its surface in the capture */
  surface: string;
  key: string;
}

/** A product as its card words it. */
function productFacts(p: Product, surfaces: OptionSurface[], boxSizes: Record<string, number>, system: MeasurementSystem): FactDTO[] {
  const order = p.orders.reduce((a, n) => a + n, 0);
  const full = p.counts.fullTileCount;
  const cut = p.counts.cutTileCount;
  const sheets = sheetLines(surfaces, (id) => id === p.surface);
  // Windmill and Versailles are several sizes: no one box size counts them (017).
  const multiSize = p.orders.length > 1 && p.tile.pattern !== 'checkerboard' && p.tile.pattern !== 'chevron';
  const box = sheets.length || multiSize ? null : (p.boxes ?? ((n) => boxesForOrders(p.orders, n)))(boxSizes[p.key]);
  return [
    fact('Tile size', tileSize(p.tile, system)),
    fact('Pattern', patternLabel(p.tile.pattern)),
    fact('Grout joint', groutWidth(p.tile.grout, system)),
    fact('Area', formatArea(p.areaMm2, system)),
    fact('Tiles laid', `${full + cut} (${full} full, ${cut} cut)`),
    fact('Order', `${count(order, 'tile')}, incl. ${pct(p.pct)}`),
    ...(p.orders.length > 1 ? [fact('Order, each', p.orders.map((n, i) => `${p.names[i] ?? `#${i + 1}`} ${n}`).join(' · '))] : []),
    ...sheets.map((l) => fact(l.colour ? `Sheets, ${l.colour.toLowerCase()}` : 'Sheets', sheetWords(l))),
    ...(box ? [fact('Boxes', `${count(box.boxes, 'box', 'boxes')} of ${boxSizes[p.key]}`)] : []),
  ];
}
const sheetWords = (l: SheetLine) => `${rowText(l).buy} (${rowText(l).more})`;

/** The rest of the job, and whether this place counts in it. */
function scopeNote(id: string, what: string): string | null {
  const job = jobNow();
  const others = [...job.places].filter(([k]) => k !== id).map(([, n]) => n);
  if (!others.length) return null;
  const rest = `${others.slice(0, 6).join(', ')}${others.length > 6 ? ` and ${others.length - 6} more` : ''}`;
  return job.places.has(id) ? `This is for ${what} only. Also in the job: ${rest}.` : `This is for ${what} only, which is not counted in the job’s order. The job is ${rest}.`;
}

/** Thinset, grout and My prices' materials, as the set-out sheet's rows. The job's other items (040) are not one room's. */
function materialFacts(id: string, surfaces: OptionSurface[], system: MeasurementSystem): FactDTO[] {
  const own = surfaces.filter((s) => placeId(s.id) === id);
  const several = placesOf(surfaces).size > 1;
  return materialLines(own, useOrderStore.getState().materials ?? {}, effectiveList(), system, jobExtras()).filter((m) => !m.item).map((m) => fact(m.name, materialNeed(m, several)));
}

/** The floor on screen, for the brief. `figures`: 004's own strings for it. Null without a layout. */
export function roomJob(stats: LayoutStatsDTO, figures: BriefFormattedDTO): JobDTO | null {
  const s = store();
  const { layout, room, tileConfig, plan, activeRoomId, derived } = s;
  if (!layout) return null;
  const system = s.system as MeasurementSystem;
  const id = plan && activeRoomId ? activeRoomId : SINGLE_ROOM;
  const name = plan ? plan.rooms.find((r) => r.id === id)?.name ?? 'Room' : 'Floor';
  const order = useOrderStore.getState();
  const surfaces = cardSurfaces(captureSurfaces(captureStateNow(), order).surfaces, id);
  const boxes = sheetBoxSizes(s.boxSizes, order.sheets);
  const lines = productLines(layout, tileConfig, currentScreenBuffer().pct);
  const products = lines.map((l) => ({
    name: lines.length > 1 ? l.name : 'Tile',
    facts: productFacts({ ...l, counts: l.layout, ...(l.joined ? { boxes: (n: number | undefined) => lineBoxes(l, lines, n) } : {}), surface: l.id === 'field' ? id : `${id}:${l.id}` }, surfaces, boxes.order, system),
  }));

  const key = lines[0].key;
  const attic = plan ? null : atticLine(order.attic[key], boxes.attic[key], lines[0].orders.length, tileConfig.pattern, order.sheets?.[key]?.pieces);
  const several = lines.length > 1;
  const facts = [
    fact('Floor area', figures.roomArea),
    fact('Perimeter', figures.perimeter),
    fact('Walls', figures.wallCount),
    ...(stats.room.holeCount > 0 ? [fact('Cut-outs, not tiled', figures.holeCount)] : []),
    ...(layout.base ? [baseFact([layout.base], system)] : []),
    fact('Alignment', figures.alignment),
    ...setOutFact(room, s.alignment, stats),
    fact(several ? 'Waste, field' : 'Waste', figures.waste),
    ...(stats.layout.cutTileCount > 0 ? [fact(several ? 'Smallest cut, field' : 'Smallest cut', figures.smallestCut)] : []),
    ...materialFacts(id, surfaces, system),
    ...(attic ? [fact('Spare tile for repairs, on top of the order', attic.text)] : []),
  ];

  const checks: string[] = [];
  const shower = room.shower ? showerView(room, tileConfig, layout) : null;
  const joints = jointsFor(room, tileConfig, layout);
  if (shower) {
    const names = plan ? planWallNames(plan, derived?.rooms.get(id)) : !room.shape;
    facts.push(fact('Drain', shower.slope.kind === 'centre' ? 'Centre drain' : 'Linear drain'));
    const split = shower.split && { foldTiles: shower.split.foldTiles.length, drainTiles: shower.split.drainTiles.length };
    for (const r of showerCheckRows(shower.slope, shower.suit, split, system, names)) {
      if (r.tone === 'good') facts.push(fact({ rise: 'Slope', slope: 'Slope', curb: 'Curb', tile: 'Tile on the slope', cuts: 'Shower cuts', flag: 'Shower' }[r.id], r.text));
      else checks.push(r.text);
    }
    if (layout.curb) facts.push(fact('Curb tile', curbText(layout.curb, system)));
    if (shower.slope.ok) facts.push(fact('Also order for the shower', showerOrderText(shower.slope, inTubes(id) ? null : joints, system)));
  }
  if (joints) facts.push(fact('Movement joints', jointsNote(joints, system)));
  // 044
  const heat = room.heat && roomHeat(s, room, id, s.roomOrigins[id]);
  if (heat) {
    const t = heatText(heat, room.heat!, system);
    if (t.heated) facts.push(fact('Electric floor heating', `${t.heated}; ${t.load}, for the electrician`));
    checks.push(...t.notes.map((n) => `Floor heating: ${n}`));
  }
  // 045
  const strips = plan ? roomStrips(store(), id) : stripsOf(store().strips, null);
  if (strips.length) facts.push(fact('Doorway strips', stripsText(strips, system)));

  return bounded({ scope: 'room', name, covers: [name], note: scopeNote(id, plan ? name : 'the floor'), facts, products, checks });
}

/** 041 — a tile baseboard as the card and the sheet word it. */
function baseFact(bases: BaseLayout[], system: MeasurementSystem): FactDTO {
  const b = bases[0];
  const long = lengthText(bases.reduce((a, x) => a + x.length, 0), system);
  return fact('Tile baseboard', bases.length > 1 ? `${long} in all` : `${long}, ${b.source === 'own' ? 'in its own tile' : `strips cut from the floor tile, ${b.perTile} from a tile`}`);
}

function setOutFact(room: Room, alignment: Parameters<typeof effectiveSetOut>[1], stats: LayoutStatsDTO): FactDTO[] {
  const drain = effectiveSetOut(room, alignment);
  const from =
    drain !== 'free'
      ? `the middle of the drain, ${drain === 'tile' ? 'a full tile centred on it' : 'a joint through it'}`
      : stats.room.anchor ?? (stats.room.referenceWall ? `the middle of wall ${stats.room.referenceWall}, lines parallel to it` : null);
  return from ? [fact('Set out from', from)] : [];
}

/** 040 — this floor's sealant is in the job's tubes. */
const inTubes = (roomId: string) => Boolean(useOrderStore.getState().setting?.sealant?.places.includes(roomId));

/** The joints where the app is showing them (016): off, they are nobody's figure yet. */
function jointsFor(room: Room, tile: TileConfig, layout: LayoutResult | null) {
  const { joints, exposure } = useJointPrefs.getState();
  return joints ? movementJoints(room, layout, tile, exposureFor(exposure, closerJoints(room))) : null;
}

/** A run as laid: linked walls take their size from the plan. */
export function laidRun(runId: string): { run: WallRun; layout: RunLayout } | null {
  const { wallRuns, plan, derived, runLayouts } = store();
  const stored = wallRuns.find((r) => r.id === runId);
  const layout = runLayouts[runId];
  return stored && layout?.total ? { run: resolveRun(stored, plan, derived).run, layout } : null;
}

/** 042 — a flight of stairs, for the brief. It goes as a run does; its first fact says what it is. */
function flightJob(f: StairFlight): JobDTO {
  const system = store().system as MeasurementSystem;
  const l = stairLayout(f);
  const order = useOrderStore.getState();
  const { surfaces } = captureSurfaces(captureStateNow(), order);
  const boxes = sheetBoxSizes(store().boxSizes, order.sheets).order;
  const lines = stairLines(f, bufferOf(order, 'run', f.id, f.tileConfig.pattern));
  const rows = stairRows(f, l, system);
  const offcuts = offcutText(l);
  const facts = [
    fact('Stairs', stairSummary(f, l, system)),
    ...stairFacts([f], system),
    ...l.faces.map((x) => fact(FACE_NAME[x.id], faceText(x, system).replace(/^[^·]+· /, ''))),
    fact('Set out from', `the middle of the width, with a ${l.faces[0].on} ${f.shift ? `${stairLength(Math.abs(f.shift), system)} to the ${f.shift < 0 ? 'left' : 'right'} of it` : 'on it'}; the tile’s own edge at each nose, cut at the back`),
    fact('Waste', formatWaste(stairWaste(f, l))),
    ...rows.filter((r) => r.tone === 'good' && r.id !== 'waste').map((r) => fact({ side: 'Sides', back: 'Backs of the treads', foot: 'Feet of the risers', line: 'Joint line', note: 'Steps', waste: 'Waste' }[r.id], r.text)),
    ...(offcuts ? [fact('Offcuts', offcuts)] : []),
    ...materialFacts(f.id, surfaces, system),
  ];
  return bounded({
    scope: 'run',
    name: f.name,
    covers: [f.name],
    note: scopeNote(f.id, f.name),
    facts,
    products: lines.map((x) => ({
      name: x.name,
      facts: [
        ...productFacts({ ...x, surface: `${f.id}:${x.id}`, ...(x.joined ? { boxes: (n: number | undefined) => stairBoxes(x, lines, n) } : {}) }, surfaces, boxes, system),
        ...(x.joined ? [fact('Bought with', 'the treads: the same tile, so this is what the risers add to that order')] : []),
      ],
    })),
    checks: rows.filter((r) => r.tone !== 'good' && r.id !== 'waste').map((r) => r.text),
  });
}

/** The edges to finish, for the flights given. */
function stairFacts(list: StairFlight[], system: MeasurementSystem): FactDTO[] {
  const trimmed = list.filter((f) => f.edge === 'trim');
  const tiled = list.filter((f) => f.edge === 'tile');
  return [
    ...(trimmed.length ? [fact('Stair edge trim', stairFeet(trimmed.reduce((a, f) => a + trimOf(f), 0), system))] : []),
    ...(tiled.length ? [fact('Tile edges to finish on the stairs', stairFeet(tiled.reduce((a, f) => a + stairLayout(f).fronts.length + stairLayout(f).openSides, 0), system))] : []),
  ];
}

/** An open wall run, or flight of stairs, for the brief. Null until it is laid. */
export function runJob(runId: string): JobDTO | null {
  const flight = store().stairs.find((f) => f.id === runId);
  if (flight) return flightJob(flight);
  const laid = laidRun(runId);
  if (!laid) return null;
  const { run, layout } = laid;
  const system = store().system as MeasurementSystem;
  const f = (mm: number) => formatWithUnit(mm, wallDisplay(system));
  const wallNo = (panelId: string) => run.panels.findIndex((p) => p.id === panelId) + 1;
  const order = useOrderStore.getState();
  const { surfaces } = captureSurfaces(captureStateNow(), order);
  const boxes = sheetBoxSizes(store().boxSizes, order.sheets).order;
  const lines = runLines(run, layout, bufferOf(order, 'run', run.id, run.tileConfig.pattern));
  const products = lines.map((l) => ({
    name: l.name,
    facts: productFacts({ ...l, surface: l.id === 'wall' ? run.id : `${run.id}:${l.id}` }, surfaces, boxes, system),
  }));

  const quality = runQuality(run, layout);
  const setOut = runSetOut(run, layout);
  const rows = runRows(quality, run.tileConfig, system, run.panels.length);
  const inside = insideText(layout, system);
  const corners = run.panels.slice(0, -1).map((p, i) => `walls ${i + 1} and ${i + 2}: ${p.corner === 'outside' ? 'outside' : 'inside'}, the pattern ${p.continuity === 'restart' ? 'starts again' : 'carries on round it'}`);
  const facts = [
    // 038 — the band is a product of its own, so its area is not in the field's.
    fact('Tiled area', formatArea(layout.total.roomArea + (layout.band?.total.roomArea ?? 0), system)),
    fact('Walls', run.panels.map((p, i) => `wall ${i + 1}: ${wallSizeText(p, f)}`).join('; ')),
    ...(corners.length ? [fact('Corners', corners.join('; '))] : []),
    fact('Alignment', alignmentLabel(run.alignment)),
    ...(run.alignment === 'optimize' ? [] : [fact('Set out from', runFrom(run, run.anchor, f))]),
    ...(setOut.ledger !== undefined
      ? [fact('Ledger', `${f(setOut.ledger)} up on every wall${layout.ledger && layout.ledger.bottomCourse > 0 ? `; the course below is cut to ${f(layout.ledger.bottomCourse)}` : ''}`)]
      : []),
    ...(layout.band ? [fact('Accent band', bandText(layout, system)!)] : []),
    ...(layout.benches ? [fact('Bench', benchTexts(run, layout, system).join(' '))] : []),
    ...(layout.caps ? [fact('Cap', capTexts(run, layout, system).join(' '))] : []),
    fact('Plumb lines', setOut.plumbs.map((p) => `wall ${wallNo(p.panelId)}: ${f(p.fromLeft)} from the left, ${f(p.fromRight)} from the right`).join('; ')),
    fact('Waste', formatWaste(layout.total.wastePercentage)),
    ...rows.filter((r) => r.id === 'smallest' || (r.id === 'rows' && r.tone === 'good')).map((r) => fact(r.id === 'smallest' ? 'Smallest cut' : 'Rows', r.text)),
    ...(layout.holes.length ? [fact('Drilled holes', String(layout.holes.length))] : []),
    ...(inside ? [fact('Inside the niche', inside)] : []),
    fact('Edge trim', trimText(run, layout, system)),
    ...materialFacts(run.id, surfaces, system),
  ];
  const checks = rows.filter((r) => r.tone !== 'good' && r.id !== 'smallest').map((r) => (r.detail ? `${r.text}. ${r.detail}` : r.text));
  return bounded({ scope: 'run', name: run.name, covers: [run.name], note: scopeNote(run.id, run.name), facts, products, checks });
}

function runFrom(run: WallRun, a: RunAnchor | undefined, f: (mm: number) => string): string {
  const feature = (id: string) => {
    const i = run.panels.findIndex((p) => p.features.some((x) => x.id === id));
    const kind = run.panels[i]?.features.find((x) => x.id === id)?.kind;
    return kind ? `${FEATURE_NAMES[kind].toLowerCase()} on wall ${i + 1}` : 'marked feature';
  };
  switch (a?.kind) {
    case 'panel-centre':
      return `the middle of wall ${run.panels.findIndex((p) => p.id === a.panelId) + 1}`;
    case 'point':
      return `a point ${f(a.at.x)} along, ${f(a.at.y)} up`;
    case 'feature-centre':
      return `the centre of the ${feature(a.featureId)}`;
    case 'feature-edge':
      return `the ${a.edge} edge of the ${feature(a.featureId)}${a.fullTilesFromEdge ? ', full tiles from it' : ''}`;
    default:
      return 'the middle of the run';
  }
}

// ─── The estimate: the whole job ──────────────────────────────────────────────

/** How an app line is priced; `estimate.ts` does the sum. */
export type LinePrice =
  /** By the tile price: pieces and area bought (null when they are not known) */
  | { by: 'tile'; pieces: number | null; area: number | null }
  /** By a price per lb or kg, for a bag of this weight */
  | { by: 'adhesive' | 'grout'; weight: number }
  /** My prices: `rate` for each of `qty` */
  | { by: 'list'; rate: number; qty: number; unit: string }
  | { by: 'model' }
  | { by: 'none'; why: string };

export interface AppLine {
  id: string;
  item: string;
  category: EstimateCategory;
  quantity: number;
  unit: string;
  basis: string;
  price: LinePrice;
  /** What the app counts here, so the model's own line for it is left out */
  counts: 'tile' | 'thinset' | 'grout' | 'membrane' | 'material' | 'trim' | 'drain' | 'mortar bed' | 'sealant' | 'waterproofing' | 'heating' | 'strip' | SettingItem;
}

export interface EstimateJob {
  job: JobDTO;
  lines: AppLine[];
  surfaces: OptionSurface[];
  skipped: number;
  system: MeasurementSystem;
  /** Floor, wall and all tiled area in the user's unit: the only areas a sundry may call the app's */
  areas: number[];
  areaM2: number;
  patterns: string[];
  places: number;
}

/** Every line the app can count for the job, costed or not. Null when nothing is laid. */
export function estimateJob(): EstimateJob | null {
  const { surfaces, skipped, materials, order, list, unit, system, places } = jobNow();
  if (!surfaces.length) return null;
  const AREA = unit === 'm2' ? 'm²' : 'ft²';
  const lines: AppLine[] = [];
  const priced = new Map((list?.products ?? []).filter((p) => p.price !== null).map((p) => [listProductKey(p), p]));

  /** My prices' price for so much of a product, else the estimate's own tile price. */
  const tilePrice = (product: string, q: { pieces: number | null; area: number | null; boxes: number | null; sheets: number | null }): LinePrice => {
    const p = priced.get(product);
    if (!p) return { by: 'tile', pieces: q.pieces, area: q.area };
    const [qty, one, many] = { tile: [q.pieces, 'tile', 'tiles'], area: [q.area, AREA, AREA], box: [q.boxes, 'box', 'boxes'], sheet: [q.sheets, 'sheet', 'sheets'] }[p.per] as [number | null, string, string];
    if (qty === null) return { by: 'none', why: { tile: 'Priced per tile, but the tiles are not known', area: 'Priced by the area, but the area is not known', box: 'Priced per box in My prices, but the box size is not set', sheet: 'Priced per sheet in My prices, but this tile is not set to sheets' }[p.per] };
    return { by: 'list', rate: p.per === 'area' ? convertRate(p.price!, list!.unit, unit, 'area') : p.price!, qty, unit: qty === 1 ? one : many };
  };

  order.tiles.forEach((l, i) => {
    // 042 — risers bought with their treads are on the treads' line.
    const used = surfaces.filter((s) => s.product === l.product && (l.on === 'both' || (boughtWith(s, surfaces)?.kind ?? s.kind) === l.on));
    const words = l.perSheet !== null ? `${count(l.pieces, 'tile')}, ${buyText({ sheets: l.sheets!, pieces: l.perSheet, boxes: l.boxes, perBox: l.perBox && l.perBox / l.perSheet })}` : l.boxes !== null ? `${count(l.boxes, 'box', 'boxes')}${l.perBox ? ` of ${l.perBox}` : ''}` : null;
    lines.push({
      id: `tile:${i}`,
      item: [l.name, l.colour].filter(Boolean).join(' — '),
      category: 'tile',
      quantity: l.sheets ?? l.pieces,
      unit: l.sheets !== null ? (l.sheets === 1 ? 'sheet' : 'sheets') : l.pieces === 1 ? 'tile' : 'tiles',
      basis: [`${[...new Set(used.map((s) => s.name))].join(', ')}, incl. ${bufferLabel([...new Set(used.map((s) => s.bufferPct ?? 0))])}`, words].filter(Boolean).join(' · '),
      // Whole sheets are what is bought, however they are priced (035).
      price: tilePrice(l.product, { pieces: l.sheets !== null ? l.sheets * l.perSheet! : l.pieces, area: l.area, boxes: l.boxes, sheets: l.sheets }),
      counts: 'tile',
    });
  });

  order.attic.forEach((a, i) => {
    const s = surfaces.find((x) => x.product === a.product)!;
    const area = a.sheets !== undefined && s.sheets ? areaQty(a.sheets * s.sheets.areaMm2, unit) : a.tiles !== null ? areaQty(ordersArea({ ...s.tile, pattern: s.tile.pattern as PatternType }, [a.tiles]), unit) : null;
    const [quantity, one, many] = a.sheets !== undefined ? [a.sheets, 'sheet', 'sheets'] : a.tiles !== null ? [a.tiles, 'tile', 'tiles'] : [a.boxes ?? 0, 'box', 'boxes'];
    lines.push({
      id: `spare:${i}`,
      item: a.name,
      category: 'tile',
      quantity,
      unit: quantity === 1 ? one : many,
      basis: [`Left with the owner, as entered in the Tile step`, a.boxes !== null && one !== 'box' ? count(a.boxes, 'box', 'boxes') : null].filter(Boolean).join(' · '),
      price: tilePrice(a.product, { pieces: a.sheets !== undefined && s.sheets ? a.sheets * s.sheets.pieces : a.tiles, area, boxes: a.boxes, sheets: a.sheets ?? null }),
      counts: 'tile',
    });
  });

  materials.forEach((m, i) => {
    lines.push({
      id: `material:${i}`,
      item: m.name,
      category: m.kind === 'thinset' ? 'adhesive' : m.kind === 'grout' ? 'grout' : 'other',
      quantity: m.qty,
      unit: m.unit,
      basis: `Needs ${m.need}, ${m.how}`,
      price: m.item === 'trim' && list?.labour.trim !== undefined ? { by: 'list', rate: convertRate(list.labour.trim, list.unit, unit, 'length'), qty: lenQty(m.lengthMm!, unit), unit: LENGTH_UNIT[unit] } : m.price ? { by: 'list', rate: m.price, qty: m.qty, unit: m.unit } : m.bag ? { by: m.kind === 'grout' ? 'grout' : 'adhesive', weight: m.bag } : { by: 'model' },
      counts: m.item === 'membrane' ? 'waterproofing' : m.item ?? (m.kind === 'other' ? 'material' : m.kind),
    });
  });

  const each = (rate: number | undefined, qty: number, u: string): LinePrice => (rate !== undefined ? { by: 'list', rate, qty, unit: u } : { by: 'model' });
  const showers = showersNow();
  showers.forEach(({ id, name, room, tile, layout, slope }, i) => {
    const at = showers.length > 1 ? ` — ${name}` : '';
    const linear = 'line' in slope.drain ? slope.drain.line : null;
    lines.push({
      id: `drain:${i}`,
      item: `${linear ? 'Linear' : 'Centre'} drain${at}`,
      category: 'other',
      quantity: 1,
      unit: 'each',
      basis: linear ? `${lengthText(Math.hypot(linear[1].x - linear[0].x, linear[1].y - linear[0].y), system)} long, as drawn` : 'The drain drawn on the shower floor',
      price: each(list?.labour.drain, 1, 'each'),
      counts: 'drain',
    });
    const mud = mortarText(slope.volume, system);
    lines.push({ id: `mud:${i}`, item: `Deck mud${at}`, category: 'other', quantity: mud.bags, unit: `${mud.bags === 1 ? 'bag' : 'bags'} (60 lb)`, basis: `${mud.text}, for the slope`, price: { by: 'model' }, counts: 'mortar bed' });
    const joints = jointsFor(room, tile, layout);
    if (joints && !inTubes(id)) {
      const mm = joints.length.field + joints.length.perimeter;
      lines.push({ id: `sealant:${i}`, item: `Joint sealant${at}`, category: 'other', quantity: lenQty(mm, unit), unit: LENGTH_UNIT[unit], basis: `${lengthText(mm, system)} of movement joint`, price: { by: 'model' }, counts: 'sealant' });
    }
  });

  const runs = store().wallRuns.map((r) => laidRun(r.id)).filter((r): r is NonNullable<typeof r> => r !== null);
  const trim = surfaces.reduce((a, s) => a + (s.trimMm ?? 0), 0) + runs.reduce((a, r) => a + nicheEdges(r.layout) + benchEdges(r.layout) + capEdges(r.layout), 0);
  const flights = store().stairs;
  const trimmed = flights.filter((f) => trimOf(f) > 0);
  // 040 — in stock lengths instead, when that is on.
  if (trim > 0 && !useOrderStore.getState().setting?.trim) {
    const qty = lenQty(trim, unit);
    lines.push({
      id: 'trim',
      item: !trimmed.length ? 'Edge trim on the walls' : runs.length ? 'Edge trim on the walls and stairs' : 'Edge trim on the stairs',
      category: 'other',
      quantity: qty,
      unit: LENGTH_UNIT[unit],
      basis: [...runs.map((r) => `${r.run.name}: ${trimText(r.run, r.layout, system)}`), ...trimmed.map((f) => `${f.name}: ${stairFeet(trimOf(f), system)}`)].join('; '),
      price: each(list?.labour.trim !== undefined ? convertRate(list.labour.trim, list.unit, unit, 'length') : undefined, qty, LENGTH_UNIT[unit]),
      counts: 'trim',
    });
  }

  // ── What the model reads to judge the labour ──
  const sum = (of: OptionSurface[]) => of.reduce((a, s) => a + s.areaMm2, 0);
  const areaOf = (mm2: number) => Number(formatArea(mm2, system).split(' ')[0]);
  // 041 — a baseboard is counted with the floor's tile, but is no part of its area.
  // 042 — nor are treads a floor, or risers a wall: narrow faces take a tiler longer, so they are given apart.
  const onStairs = surfaces.filter((s) => STAIR_PART.test(s.id));
  const floors = surfaces.filter((s) => s.kind === 'floor' && !s.id.endsWith(':base') && !onStairs.includes(s));
  const bases = basesNow();
  const walls = surfaces.filter((s) => s.kind === 'wall' && !onStairs.includes(s));
  const whatOf = (s: OptionSurface) => (s.id.endsWith(':base') ? 'baseboard' : onStairs.includes(s) ? (s.kind === 'floor' ? 'stair treads' : 'stair risers') : s.kind);
  const groups = new Map<string, OptionSurface[]>();
  for (const s of surfaces) {
    // 041 — a baseboard apart from its floor, so the floor's area is the floor's.
    const k = `${whatOf(s)}|${s.product}|${s.tile.pattern}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const niches = surfaces.reduce((a, s) => a + (s.niches ?? 0), 0);
  const names = [...places.values()];
  const strips = jobStrips(captureStateNow());
  const heated = heatedRooms(captureStateNow()).filter((r) => r.plan.picks.length > 0);
  const job = bounded({
    scope: 'job',
    name: 'the whole job',
    covers: names,
    note: skippedNote(skipped),
    facts: [
      ...(floors.length ? [fact('Floor area', formatArea(sum(floors.filter((x) => !x.id.endsWith(':curb'))), system))] : []),
      ...(floors.some((x) => x.id.endsWith(':curb')) ? [fact('Curb tile', formatArea(sum(floors.filter((x) => x.id.endsWith(':curb'))), system))] : []),
      ...(walls.length ? [fact('Wall area', formatArea(sum(walls), system))] : []),
      ...(onStairs.length ? [fact('Stairs area', formatArea(sum(onStairs), system)), fact('Stairs', flights.map((f) => `${f.name}: ${stairSummary(f, stairLayout(f), system)}`).join('; ')), ...stairFacts(flights, system)] : []),
      ...(bases.length ? [baseFact(bases, system)] : []),
      ...(niches ? [fact('Niches', String(niches))] : []),
      ...(showers.length ? [fact('Sloped shower floors', showers.map((s) => s.name).join(', '))] : []),
      ...(heated.length ? [fact('Electric floor heating', `under ${heated.map((r) => places.get(r.id) ?? 'Floor').join(', ')}, ${formatArea(heated.reduce((a, r) => a + r.plan.heatedMm2, 0), system)} heated`)] : []),
      ...(strips.length ? [fact('Doorway strips', stripsText(strips, system))] : []),
    ],
    products: [...groups.values()].map((g) => ({
      name: `${tileSize(g[0].tile, system)}, ${whatOf(g[0])}`,
      facts: [
        fact('Pattern', patternLabel(g[0].tile.pattern)),
        fact('Grout joint', groutWidth(g[0].tile.grout, system)),
        fact('Area', formatArea(sum(g), system)),
        fact('Tiles laid', String(g.reduce((a, s) => a + s.placed, 0))),
        fact('Where', [...new Set(g.map((s) => s.name))].join(', ')),
      ],
    })),
    checks: [],
    lines: lines.map((l): JobLineDTO => ({ id: l.id, item: l.item, quantity: l.quantity, unit: l.unit, needsPrice: l.price.by === 'model' })),
  });
  return {
    job,
    lines,
    surfaces,
    skipped,
    system,
    areas: [sum(floors.filter((x) => !x.id.endsWith(':curb'))), sum(walls), sum(onStairs), sum(surfaces)].filter((a) => a > 0).map(areaOf),
    areaM2: sum(surfaces) / 1e6,
    patterns: [...new Set(surfaces.map((s) => s.tile.pattern))],
    places: places.size,
  };
}

/** The job's tile baseboards, as laid (041). */
function basesNow(): BaseLayout[] {
  const s = captureStateNow();
  const layouts = s.plan ? s.plan.rooms.filter((r) => s.derived?.rooms.get(r.id)?.status === 'ok').map((r) => s.roomLayouts[r.id]) : s.floorOff ? [] : [s.layout];
  return layouts.flatMap((l) => (l?.base?.result.tiles.length ? [l.base] : []));
}

/** The job's shower floors that can be sloped, in the order its rooms are. */
function showersNow() {
  const s = captureStateNow();
  const rooms: { id: string; name: string; room: Room; tile: TileConfig; layout: LayoutResult }[] = [];
  if (s.plan) {
    for (const r of s.plan.rooms) {
      const d = s.derived?.rooms.get(r.id);
      const lr = d ? toLayoutRoom(d, r) : null;
      const layout = s.roomLayouts[r.id];
      if (lr?.room.shower && layout) rooms.push({ id: r.id, name: r.name, room: lr.room, tile: settingsOf(s.plan, r).tileConfig, layout });
    }
  } else if (!s.floorOff && s.layout && s.room.shower) rooms.push({ id: SINGLE_ROOM, name: 'Floor', room: s.room, tile: s.tileConfig, layout: s.layout });
  return rooms.flatMap((r) => {
    const slope = showerSlope(r.room);
    return slope?.ok ? [{ ...r, slope }] : [];
  });
}

// ─── The assistant ────────────────────────────────────────────────────────────

/** 037 R4 — strings beside the snapshot's: what is bought by the sheet, and each product of a floor with several. */
export function floorDisplay(layout: LayoutResult, id: string): Pick<LayoutStatsDTO['display'], 'toBuy' | 'products'> {
  const { tileConfig, system } = store();
  const order = useOrderStore.getState();
  const lines = productLines(layout, tileConfig, currentScreenBuffer().pct);
  const surfaces = Object.keys(order.sheets ?? {}).length ? cardSurfaces(captureSurfaces(captureStateNow(), order).surfaces, id) : [];
  const sheets = (surface?: string) => sheetLines(surfaces, (x) => (surface === undefined ? placeId(x) === id : x === surface)).map((l) => `${l.colour && `${l.colour} `}${sheetWords(l)}`);
  const all = sheets();
  return {
    ...(all.length ? { toBuy: clip(all.join('; '), 300) } : {}),
    ...(lines.length > 1
      ? {
          products: lines.map((l) => {
            const on = sheets(l.id === 'field' ? id : `${id}:${l.id}`);
            return clip(`${l.name}, ${tileSize(l.tile, system as MeasurementSystem)}: ${count(l.order, 'tile')} to order, incl. ${pct(l.pct)}${on.length ? `; ${on.join('; ')}` : ''}`, 300);
          }),
        }
      : {}),
  };
}
