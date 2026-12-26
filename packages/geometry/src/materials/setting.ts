/**
 * 040 — what else a tile job buys: backer board, waterproofing, primer,
 * spacers, levelling clips, sealant and edge trim. Rates are the makers', at
 * the low end; sources, and which figures are ours, are in the spec's
 * design.md. Needs stay unrounded and are rounded once per product. These are
 * quantities to buy: nothing here says that an area is waterproof.
 */
import { capEdges, capJoints } from '../walls/cap';
import { sharedEdge } from '../walls/top';
import type { DerivedFloors } from '../plan/derive';
import { partsPerRepeat, patternParts } from '../patterns/p017';
import { movementJoints } from '../shower/joints';
import type { Exposure } from '../shower/rules';
import { MM_PER_FOOT, MM_PER_INCH, type LayoutResult, type Plan, type Room, type RunLayout, type TileConfig, type WallRun } from '../types';
import { frontsExtra, STAIR_PART } from '../stairs/setting';
import { isLargeTile, wholeBags, type MaterialSurface, type MaterialTile } from './index';

type System = 'imperial' | 'metric';
const FT2 = MM_PER_FOOT ** 2;
const M2 = 1e6;

/** Cuts and breakage on everything but liquids — ours, not a maker's. */
export const SETTING_WASTE = 0.1;
const plus = (n: number) => n * (1 + SETTING_WASTE);

// ─── What the user turned on ──────────────────────────────────────────────────

/** Per job; present is on. Places are room and run ids. */
export interface JobSetting {
  board?: { places: string[]; sheet: 'small' | 'large'; /** Screws in a box */ pack?: number };
  /** The places the user says are wet */
  membrane?: { places: string[]; kind: 'liquid' | 'sheet' };
  primer?: { places: string[] };
  spacers?: { pack?: number };
  clips?: { pack?: number };
  sealant?: { places: string[] };
  trim?: { stock: 'short' | 'long' };
}
export type SettingKey = keyof JobSetting;
export const SETTING_KEYS: SettingKey[] = ['board', 'membrane', 'primer', 'spacers', 'clips', 'sealant', 'trim'];
/** Need the walls as they are now, which a captured option does not keep. */
export const NEEDS_GEOMETRY: SettingKey[] = ['board', 'membrane', 'sealant', 'trim'];

/** Usual packs, until the user types their own. */
export const DEFAULT_PACK = { board: 200, spacers: 100, clips: 100 } as const;

// ─── Packages ─────────────────────────────────────────────────────────────────

export const BOARD_SHEETS: Record<System, Record<'small' | 'large', { width: number; height: number }>> = {
  imperial: { small: { width: 3 * MM_PER_FOOT, height: 5 * MM_PER_FOOT }, large: { width: 4 * MM_PER_FOOT, height: 8 * MM_PER_FOOT } },
  metric: { small: { width: 900, height: 1500 }, large: { width: 1200, height: 2400 } },
};
/** mm */
export const TRIM_STOCK: Record<System, Record<'short' | 'long', number>> = {
  imperial: { short: 8 * MM_PER_FOOT, long: 10 * MM_PER_FOOT },
  metric: { short: 2500, long: 3000 },
};
const PAILS: Record<System, [number, number]> = { imperial: [1, 3.5], metric: [3.78, 13.2] };
const L_PER_GAL = 3.785411784;
/** mm² */
const ROLLS: Record<System, [number, number]> = { imperial: [108 * FT2, 323 * FT2], metric: [10 * M2, 30 * M2] };
const BOARD_TAPE = { imperial: 50 * MM_PER_FOOT, metric: 15_000 };
const CORNER_TAPE = { imperial: 16 * MM_PER_FOOT + 5 * MM_PER_INCH, metric: 5000 };

/** The small package while two of them do, else the large. */
export function packFor(need: number, [small, large]: [number, number]): { size: number; qty: number } {
  const n = wholeBags(need / small);
  return n <= 2 ? { size: small, qty: n } : { size: large, qty: wholeBags(need / large) };
}

// ─── Rates ────────────────────────────────────────────────────────────────────

/** RedGard as a shower pan liner, both coats: ft² per gallon. */
export const MEMBRANE_FT2_PER_GAL = 40;
/** One more coat 6 in either side of a corner, at 80 ft² per gallon. */
const PRECOAT_GAL_PER_FT = 1 / 80;
/** ECO Prim Grip, the low end. */
export const PRIMER_FT2_PER_GAL = 150;
/** A roll 1 m wide, lapped 2 in. */
export const ROLL_LAP = 1 / (1 - (2 * MM_PER_INCH) / 1000);
/** One 10.1 oz (300 mL) tube in a 1/4 × 1/4 in joint, mm. */
export const SEALANT_MM_PER_TUBE = 24 * MM_PER_FOOT;

const FASTENER = 8 * MM_PER_INCH;
const STUD = 16 * MM_PER_INCH;
const FROM_EDGE = (3 / 8) * MM_PER_INCH;
const lines = (length: number, apart: number) => Math.ceil(length / apart - 1e-9) + 1;

/** Fasteners in one sheet: 8 in both ways on a floor; on a wall 8 in up each stud its long side crosses. */
export function screwsPerSheet(s: { width: number; height: number }, on: 'floor' | 'wall'): number {
  const long = Math.max(s.width, s.height);
  const short = Math.min(s.width, s.height);
  const up = lines(short - 2 * FROM_EDGE, FASTENER);
  return on === 'floor' ? up * lines(long - 2 * FROM_EDGE, FASTENER) : up * lines(long, STUD);
}

/** Clips on one edge: one near each end from a foot up, and one more a foot. 600 mm is a 24 in. */
const clipsOnEdge = (mm: number) => 1 + Math.floor(mm / (12 * MM_PER_INCH * 0.97));

/** Each piece of one repeat, and how many of it there are. */
function pieces(t: MaterialTile): { width: number; height: number; n: number }[] {
  const n = partsPerRepeat(t as TileConfig);
  return n ? patternParts(t as TileConfig)!.map((p, i) => ({ width: p.width, height: p.height, n: n[i] })) : [{ width: t.width, height: t.height, n: 1 }];
}

/** Levelling clips for one tile laid: an edge's clips are shared with the tile across it. */
export function clipsPerTile(t: MaterialTile): number {
  if (t.pattern === 'hexagon') return 3 * clipsOnEdge(t.width / Math.sqrt(3));
  const all = pieces(t);
  return all.reduce((a, p) => a + p.n * (clipsOnEdge(p.width) + clipsOnEdge(p.height)), 0) / all.reduce((a, p) => a + p.n, 0);
}

const FOUR_MEET = new Set(['grid', 'diagonal-45', 'checkerboard', 'chevron']);
/** Spacers for one tile laid, one at each joint crossing: four corners meet there, or two and a side (three in a hexagon's). */
export const spacersPerTile = (t: Pick<MaterialTile, 'pattern'>): number => (FOUR_MEET.has(t.pattern) ? 1 : 2);

// ─── The job's geometry ───────────────────────────────────────────────────────

/** What a room or run has that its areas do not say. Lengths mm, areas mm². */
export interface SettingPlace {
  id: string;
  kind: 'floor' | 'wall';
  /** A floor's edge, cut-outs included; a run's bottom edge that is on no known room */
  edge: number;
  /** A run's bottom edge along each plan room it stands in */
  onRooms: { id: string; mm: number; bench?: number }[];
  /** 039 — what the benches on or beside the walls of `edge` add to that foot, or take off it; `bench` is a room's */
  benchFoot?: number;
  /** Inside corners, and those of the niches tiled inside, the benches and the curb */
  corners: number;
  /** 016's movement joints across the floor */
  field: number;
  /** A sloped shower floor: tiled on its mud bed */
  sloped: boolean;
  /** Tiled on board the plan's wall already has */
  boarded: number;
  /** Edges that stand out: the niches' openings, the benches' and the curb's */
  nicheEdge: number;
  /** 042 — a flight's step fronts: trim that has to be in one piece each, inside its surfaces' `trimMm` */
  fronts?: { count: number; mm: number };
  /** 042 — pieces set, by surface, where offcuts make them more than the tiles used */
  laid?: Record<string, number>;
}

/** 039 — a tiled curb's two long edges, mm. */
export const curbEdges = (layout: Pick<LayoutResult, 'curb'> | null): number => (layout?.curb ? 2 * layout.curb.length : 0);

/** 039 — the edges of the benches that stand out, mm: along the front and the ends that show, and down their corners. A slab has its own edge. */
export const benchEdges = (layout: Pick<RunLayout, 'benches'>): number =>
  (layout.benches ?? []).reduce((a, b) => {
    const ends = b.faces.filter((f) => f.id === 'left' || f.id === 'right');
    return a + (b.slab ? 0 : b.box.width + ends.length * b.depth) + ends.reduce((s, f) => s + f.height, 0);
  }, 0);

export function floorPlace(id: string, room: Room, layout: LayoutResult | null, tile: TileConfig, exposure: Exposure): SettingPlace {
  const { length } = movementJoints(room, layout, tile, exposure);
  // 039 — a tiled curb meets the floor outside it and, at each end, a wall; its inside foot is on the pan's edge.
  const c = layout?.curb;
  const corners = c ? c.length + 2 * (2 * c.height + c.width) : 0;
  return { id, kind: 'floor', edge: length.perimeter, onRooms: [], corners, field: length.field, sloped: Boolean(room.shower), boarded: 0, nicheEdge: curbEdges(layout) };
}

/** The plan wall has board to tile on, by its layer's name, on the side this room sees. */
export function boardedToward(plan: Plan, derived: DerivedFloors, wallId: string, roomId: string): boolean {
  const wall = plan.walls.find((w) => w.id === wallId);
  const at = (id?: string) => plan.nodes.find((n) => n.id === id)?.position;
  const [a, b, p] = [at(wall?.a), at(wall?.b), derived.rooms.get(roomId)?.labelPoint];
  const assembly = wall && plan.assemblies.find((x) => x.id === wall.assemblyId);
  if (!wall || !a || !b || !p || !assembly) return false;
  const layers = wall.flipped ? [...assembly.layers].reverse() : assembly.layers;
  const core = layers.findIndex((l) => l.function === 'core');
  if (core < 0) return false;
  // As the takeoff has it: y is down, so a positive cross product is the right side.
  const right = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0;
  const side = right ? layers.slice(core + 1) : layers.slice(0, core);
  return side.some((l) => l.thickness > 0 && /cement|backer|durock|cbu/i.test(l.material));
}

/** `run` with its plan walls resolved (`resolveRun`). */
export function runPlace(run: WallRun, layout: RunLayout, plan: Plan | null, derived: DerivedFloors | null): SettingPlace {
  const out: SettingPlace = { id: run.id, kind: 'wall', edge: 0, onRooms: [], corners: 0, field: 0, sloped: false, boarded: 0, nicheEdge: 0 };
  // What the bench on wall `j` covers of the foot of the wall its `side` end meets.
  const hidden = (j: number, side: 'left' | 'right') => {
    const b = layout.benches?.find((x) => x.panelId === run.panels[j]?.id);
    return b && !b.faces.some((f) => f.id === side) ? b.depth : 0;
  };
  run.panels.forEach((p, i) => {
    const next = run.panels[i + 1];
    if (next && p.corner !== 'outside') out.corners += sharedEdge(p, next).both;
    // 039 — a bench's front stands where the wall's foot was; an end that shows adds its own foot, one that does not covers the next wall's.
    const bench = layout.benches?.find((b) => b.panelId === p.id);
    const ends = bench?.faces.filter((f) => f.id === 'left' || f.id === 'right') ?? [];
    const net = (bench ? ends.length * bench.depth : 0) - hidden(i - 1, 'right') - hidden(i + 1, 'left');
    // Its top meets the wall behind and, at an end that does not show, the wall beside; an end that shows meets the wall behind.
    if (bench) out.corners += bench.box.width + (2 - ends.length) * bench.depth + ends.reduce((a, f) => a + f.height, 0);
    const room = p.source && derived?.rooms.get(p.source.roomId)?.status === 'ok' ? p.source : null;
    if (!room) {
      out.edge += p.width;
      if (net) out.benchFoot = (out.benchFoot ?? 0) + net;
      return;
    }
    out.onRooms.push({ id: room.roomId, mm: p.width, ...(net ? { bench: net } : {}) });
    if (plan && derived && boardedToward(plan, derived, room.wallId, room.roomId)) {
      const of = (list: { panelId: string; result: LayoutResult }[] | undefined) => list?.find((x) => x.panelId === p.id)?.result.roomArea ?? 0;
      out.boarded += of(layout.panels) + of(layout.band?.panels);
    }
  });
  for (const n of layout.interiors ?? []) {
    const round = 2 * (n.box.width + n.box.height);
    out.nicheEdge += round;
    out.corners += round + 4 * n.depth;
  }
  out.nicheEdge += benchEdges(layout) + capEdges(layout);
  out.corners += capJoints(layout);
  return out;
}

/**
 * Where planes meet in the ticked places, mm, each joint once: a wall standing on
 * a ticked room shares that room's edge, and walls not linked to a plan are taken
 * to stand round the ticked sloped showers, as far as those go. `skip` leaves
 * out one kind's: a joint between the two is the floor's.
 */
export function changesOfPlane(places: SettingPlace[], ticked: string[], skip: (kind: 'floor' | 'wall') => boolean = () => false): number {
  const on = places.filter((p) => ticked.includes(p.id));
  const floors = new Set(on.filter((p) => p.kind === 'floor').map((p) => p.id));
  const sum = (of: (p: SettingPlace) => number) => on.reduce((a, p) => a + of(p), 0);
  const floorEdge = sum((p) => (p.kind === 'floor' ? p.edge + p.corners : 0));
  const showers = sum((p) => (p.sloped ? p.edge : 0));
  const loose = sum((p) => (p.kind === 'wall' ? p.edge : 0));
  const linked = sum((p) => p.onRooms.reduce((a, r) => a + (floors.has(r.id) ? 0 : r.mm + (r.bench ?? 0)), 0));
  // A floor's whole edge stands in for the foot of its walls, so a bench there changes the floor's.
  const stoodIn = sum((p) => p.onRooms.reduce((a, r) => a + (floors.has(r.id) ? r.bench ?? 0 : 0), 0));
  const benches = sum((p) => p.benchFoot ?? 0);
  const looseIsFloors = loose <= showers;
  return (
    (skip('floor') ? 0 : floorEdge + stoodIn + (looseIsFloors ? benches : 0)) +
    (skip('wall') ? 0 : sum((p) => (p.kind === 'wall' ? p.corners : 0)) + Math.max(0, loose - showers) + (looseIsFloors ? 0 : benches) + linked)
  );
}

// ─── Needs ────────────────────────────────────────────────────────────────────

/** A tiled surface, whatever it is: a floor, a wall, a border, a niche. Its place is its id before ':'. */
export interface SettingSurface {
  id: string;
  kind: 'floor' | 'wall';
  name: string;
  areaMm2: number;
  tile: MaterialTile;
  /** Tiles laid, cut ones included */
  placed: number;
  /** Sold on sheets: spaced already */
  onSheets: boolean;
  trimMm: number;
}

export type SettingItem = SettingKey | 'screws' | 'board-tape' | 'corner-tape';

export interface SettingNeed {
  item: SettingItem;
  /** Board is a different thickness on floors and walls */
  on?: 'floor' | 'wall';
  /** Packages to buy, and what one holds: a sheet's mm², gallons or litres, mm, or pieces */
  qty: number;
  size: number;
  /** In `size`'s unit, unrounded */
  need: number;
  /** The rooms and runs it is for; empty for the whole job */
  places: string[];
  /** Of the places' area, already boarded in the plan's walls, mm² */
  boarded?: number;
  /** Tape and sealant: the length to do, without the waste, mm */
  length?: number;
}

export const placeId = (surfaceId: string) => surfaceId.split(':')[0];

/** A place's kind is its own surface's; what is on it can be another. A tile baseboard is a floor's by kind, but on its walls (041). */
function ownKind(surfaces: SettingSurface[]): (s: SettingSurface) => boolean {
  const kinds = new Map<string, 'floor' | 'wall'>();
  for (const s of surfaces) if (s.id === placeId(s.id) || !kinds.has(placeId(s.id))) kinds.set(placeId(s.id), s.kind);
  // 042 — a flight's treads and risers are both its own.
  return (s) => STAIR_PART.test(s.id) || (kinds.get(placeId(s.id)) === s.kind && !s.id.endsWith(':base'));
}

/** What My prices has already: that item on that kind of surface is not counted here. What goes with it still is. */
export type Covered = (item: SettingItem, kind: 'floor' | 'wall') => boolean;

const sumArea = (list: SettingSurface[]) => list.reduce((a, s) => a + s.areaMm2, 0);
const idsOf = (list: SettingSurface[]) => [...new Set(list.map((s) => placeId(s.id)))];

/** What gets board, by kind of surface: the area left after sloped showers and boarded plan walls. */
function boardAreas(surfaces: SettingSurface[], places: SettingPlace[], setting: JobSetting) {
  const own = ownKind(surfaces);
  const by = new Map(places.map((p) => [p.id, p]));
  return (['floor', 'wall'] as const).flatMap((on) => {
    if (!setting.board) return [];
    const list = surfaces.filter((s) => s.kind === on && own(s) && setting.board!.places.includes(placeId(s.id)) && !by.get(placeId(s.id))?.sloped);
    let area = 0;
    let boarded = 0;
    const used: string[] = [];
    for (const id of idsOf(list)) {
      const all = sumArea(list.filter((s) => placeId(s.id) === id));
      const has = Math.min(all, by.get(id)?.boarded ?? 0);
      boarded += has;
      // A whole mm² of rounding is not a strip to board.
      if (all - has > 100) {
        area += all - has;
        used.push(id);
      }
    }
    return area > 0 ? [{ on, area, boarded, places: used }] : [];
  });
}

/** The wet places' surfaces that need a membrane, all kinds: a curb or a base in a shower is wet too. */
const wetSurfaces = (surfaces: SettingSurface[], setting: JobSetting) =>
  setting.membrane ? surfaces.filter((s) => setting.membrane!.places.includes(placeId(s.id)) && s.areaMm2 > 0) : [];

/** The mortar board on a floor and a sheet membrane are set in, for `thinsetNeeds` to round with the tile's. */
export function settingBeds(surfaces: SettingSurface[], places: SettingPlace[] | null, setting: JobSetting): (MaterialSurface & { kind: 'floor' | 'wall' })[] {
  if (!places) return [];
  const tile: MaterialTile = { width: 100, height: 100, grout: 0, pattern: 'grid' };
  const bed = (name: string, kind: 'floor' | 'wall', areaMm2: number, notch: 'sq1-4' | 'v3-16') => ({ name, kind, areaMm2, tile, product: '', groutColour: '', bed: notch });
  const boards = boardAreas(surfaces, places, setting).filter((b) => b.on === 'floor').map((b) => bed('under the backer board', 'floor', b.area, 'sq1-4'));
  const wet = setting.membrane?.kind === 'sheet' ? wetSurfaces(surfaces, setting) : [];
  const sheets = (['floor', 'wall'] as const).flatMap((k) => {
    const area = sumArea(wet.filter((s) => s.kind === k));
    return area > 0 ? [bed('under the membrane', k, area * ROLL_LAP, 'v3-16')] : [];
  });
  return [...boards, ...sheets];
}

/**
 * Everything turned on, one entry per product bought. `places` null: the walls
 * have changed since these surfaces were captured, so what needs them is left
 * out (`NEEDS_GEOMETRY`) and the caller says so.
 */
export function settingNeeds(surfaces: SettingSurface[], places: SettingPlace[] | null, setting: JobSetting, system: System, covered: Covered = () => false): SettingNeed[] {
  const out: SettingNeed[] = [];
  const own = ownKind(surfaces);
  const add = (n: Omit<SettingNeed, 'qty' | 'size'> & { sizes: number | [number, number] }) => {
    if (!(n.need > 0)) return;
    const { sizes, ...rest } = n;
    out.push({ ...rest, ...(Array.isArray(sizes) ? packFor(n.need, sizes) : { size: sizes, qty: wholeBags(n.need / sizes) }) });
  };
  const free = (item: SettingItem) => (s: SettingSurface) => !covered(item, s.kind);
  const laid = (s: SettingSurface) => places?.find((p) => p.laid?.[s.id] !== undefined)?.laid![s.id] ?? s.placed;
  const planes = (item: SettingItem, ids: string[]) => changesOfPlane(counted, ids, (kind) => covered(item, kind));
  const counted = places?.filter((p) => surfaces.some((s) => placeId(s.id) === p.id)) ?? [];

  if (places && setting.board) {
    const sheet = BOARD_SHEETS[system][setting.board.sheet];
    const size = sheet.width * sheet.height;
    const boards = boardAreas(surfaces, counted, setting);
    const need = (item: SettingItem) => boards.filter((b) => !covered(item, b.on));
    for (const b of need('board')) add({ item: 'board', on: b.on, need: plus(b.area), sizes: size, places: b.places, ...(b.boarded > 0 ? { boarded: b.boarded } : {}) });
    const ids = boards.flatMap((b) => b.places);
    add({ item: 'screws', need: need('screws').reduce((a, b) => a + (plus(b.area) / size) * screwsPerSheet(sheet, b.on), 0), sizes: setting.board.pack ?? DEFAULT_PACK.board, places: ids });
    const joints = need('board-tape').reduce((a, b) => a + (b.area / size) * (sheet.width + sheet.height), 0);
    add({ item: 'board-tape', need: plus(joints), length: joints, sizes: BOARD_TAPE[system], places: ids });
  }

  const wet = places ? wetSurfaces(surfaces, setting) : [];
  if (setting.membrane && wet.length > 0) {
    const ids = idsOf(wet);
    const own = wet.filter(free('membrane'));
    if (setting.membrane.kind === 'liquid') {
      const gal = sumArea(own) / FT2 / MEMBRANE_FT2_PER_GAL + (planes('membrane', ids) / MM_PER_FOOT) * PRECOAT_GAL_PER_FT;
      add({ item: 'membrane', need: system === 'imperial' ? gal : gal * L_PER_GAL, sizes: PAILS[system], places: idsOf(own) });
    } else {
      add({ item: 'membrane', need: plus(sumArea(own) * ROLL_LAP), sizes: ROLLS[system], places: idsOf(own) });
      const length = planes('corner-tape', ids);
      add({ item: 'corner-tape', need: plus(length), length, sizes: CORNER_TAPE[system], places: ids });
    }
  }

  if (setting.primer) {
    const list = surfaces.filter((s) => own(s) && setting.primer!.places.includes(placeId(s.id)) && free('primer')(s));
    const gal = sumArea(list) / FT2 / PRIMER_FT2_PER_GAL;
    add({ item: 'primer', need: system === 'imperial' ? gal : gal * L_PER_GAL, sizes: PAILS[system], places: idsOf(list) });
  }

  if (setting.spacers) {
    const list = surfaces.filter((s) => !s.onSheets && free('spacers')(s));
    add({ item: 'spacers', need: plus(list.reduce((a, s) => a + laid(s) * spacersPerTile(s.tile), 0)), sizes: setting.spacers.pack ?? DEFAULT_PACK.spacers, places: [] });
  }
  if (setting.clips) {
    const list = surfaces.filter((s) => own(s) && !s.onSheets && isLargeTile(s.tile) && free('clips')(s));
    add({ item: 'clips', need: plus(list.reduce((a, s) => a + laid(s) * clipsPerTile(s.tile), 0)), sizes: setting.clips.pack ?? DEFAULT_PACK.clips, places: idsOf(list) });
  }

  if (places && setting.sealant) {
    const ticked = setting.sealant.places;
    const on = counted.filter((p) => ticked.includes(p.id) && !covered('sealant', p.kind));
    const length = planes('sealant', ticked) + on.reduce((a, p) => a + p.field, 0);
    add({ item: 'sealant', need: plus(length), length, sizes: SEALANT_MM_PER_TUBE, places: on.map((p) => p.id) });
  }
  if (places && setting.trim) {
    const length = surfaces.filter(free('trim')).reduce((a, s) => a + s.trimMm, 0) + (covered('trim', 'wall') ? 0 : counted.reduce((a, p) => a + p.nicheEdge, 0));
    const stock = TRIM_STOCK[system][setting.trim.stock];
    add({ item: 'trim', need: Math.max(plus(length), length + frontsExtra(counted, surfaces.filter(free('trim')), stock)), length, sizes: stock, places: [] });
  }
  return out;
}
