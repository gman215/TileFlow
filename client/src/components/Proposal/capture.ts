/**
 * 022 R1 — an option is the current design, captured: per room and per wall
 * run, the engine's figures at the moment the installer clicked. Nothing here
 * computes a layout; it reads the layouts the worker already made, and the
 * order through 015's one resolver, so a card cannot disagree with the stats
 * card it was captured from (Constitution I).
 *
 * Also the snapshot a client is sent, and the fingerprint that tells the
 * installer an acceptance was for an earlier version (AC-5.4). Pure.
 */
import { resolveRun, sharedEdge, topLength, type DerivedFloors, type DoorStrip, type LayoutResult, type Plan, type RunLayout, type StairFlight, type TileConfig, type WallRun } from '@tileflow/geometry';
import { settingsOf } from '../../store/planHelpers';
import { bufferOf, SINGLE_ROOM, type OrderSettings } from '../../store/orderStore';
import { colourOrders, lineBoxes, productLines } from '../../utils/order';
import { runLines } from '../../utils/runOrder';
import { stairLayout } from '../../store/stairs';
import { stairBoxes, stairLines } from '../../utils/stairOrder';
import { stairWaste } from '../../utils/stairText';
import { boxesForOrders, productKey } from '../../utils/boxes';
import { withSheets } from '../../utils/sheets';
import { finishKey, resolveFinish, type FinishState, type Surface } from '../../utils/finish';
import { OPTION_LETTERS, type Business, type OptionSurface, type ProposalDraft, type ProposalSnapshot } from './types';

/** The store fields a capture reads. */
export interface CaptureState {
  plan: Plan | null;
  derived: DerivedFloors | null;
  layout: LayoutResult | null;
  tileConfig: TileConfig;
  roomLayouts: Record<string, LayoutResult>;
  wallRuns: WallRun[];
  runLayouts: Record<string, RunLayout>;
  /** 042 — flights of stairs, laid as they are read */
  stairs?: StairFlight[];
  /** 045 — doorway strips: no surface, but on the order */
  strips?: DoorStrip[];
  boxSizes: Record<string, number>;
  finishes: FinishState;
  /** 029 R4 — a walls-only job: its single floor is not captured, nor called skipped */
  floorOff?: boolean;
}

function surfaceOf(
  id: string,
  kind: 'floor' | 'wall',
  name: string,
  tile: TileConfig,
  layout: LayoutResult,
  pct: number,
  s: CaptureState,
  look: Surface = kind
): OptionSurface {
  const orders = colourOrders(layout, pct);
  const product = productKey(tile);
  const perBox = s.boxSizes[product] ?? null;
  // Windmill and Versailles are several sizes: no one box size counts them (017).
  const multiSize = orders.length > 1 && tile.pattern !== 'checkerboard' && tile.pattern !== 'chevron';
  const box = multiSize ? null : boxesForOrders(orders, perBox ?? undefined);
  const f = resolveFinish(s.finishes, finishKey(tile, look));
  return {
    id,
    kind,
    name,
    areaMm2: Math.round(layout.roomArea),
    tile: { width: tile.width, height: tile.height, grout: tile.grout, pattern: tile.pattern },
    product,
    look: { color: f.light.color, ...(tile.pattern === 'checkerboard' ? { color2: f.dark.color } : {}), grout: f.grout },
    placed: layout.fullTileCount + layout.cutTileCount,
    orders,
    bufferPct: pct,
    perBox,
    boxes: box ? box.boxes : null,
    wastePct: Math.min(100, Math.max(0, Math.round(layout.wastePercentage * 10) / 10)),
  };
}

/**
 * 017 AC-4.4 — a floor's surfaces, one per product: the field, then the border,
 * rug and frame, their areas adding up to the floor's (the field's is the floor
 * less theirs). The single room and a plan's rooms alike (031).
 */
function floorSurfaces(id: string, name: string, layout: LayoutResult, tile: TileConfig, pct: number, s: CaptureState): OptionSurface[] {
  const lines = productLines(layout, tile, pct);
  // Whole mm² that add up exactly, so a border does not change the floor's signature.
  const floor = Math.round(layout.floorArea ?? layout.roomArea);
  const regions = lines.slice(1).filter((l) => l.id !== 'base');
  const regionAreas = regions.map((l) => Math.round(l.areaMm2));
  // 039 — a curb is not floor: nothing comes off the field for it.
  const onFloor = regionAreas.reduce((a, n, i) => (regions[i].id === 'curb' ? a : a + n), 0);
  return lines.map((l, i) => {
    // 041 — the baseboard is on the walls: its area is its own, and a floor with nothing else keeps its name.
    if (l.id === 'base') {
      const b = surfaceOf(`${id}:base`, 'floor', `${name.slice(0, 88)} — baseboard`, l.tile, l.layout, l.pct, s);
      const box = lineBoxes(l, lines, b.perBox ?? undefined);
      return { ...b, orders: l.orders, boxes: box ? box.boxes : null };
    }
    const area = i === 0 ? (regions.length > 0 ? Math.max(0, floor - onFloor) : Math.round(l.areaMm2)) : regionAreas[i - 1];
    return {
      ...surfaceOf(
        l.id === 'field' ? id : `${id}:${l.id}`,
        'floor',
        l.id === 'field' ? (regions.length > 0 ? `${name} — field` : name) : `${name} — ${l.name.toLowerCase()}`,
        l.tile,
        l.layout,
        l.pct,
        s
      ),
      areaMm2: area,
    };
  });
}

/**
 * Every tiled floor, wall run and flight of stairs with a finished layout. `skipped` counts the
 * ones left out (a room still computing, a run with no layout) so the panel can
 * say so (AC-1.2).
 */
export function captureSurfaces(s: CaptureState, order: OrderSettings): { surfaces: OptionSurface[]; skipped: number } {
  const surfaces: OptionSurface[] = [];
  let skipped = 0;
  if (s.plan) {
    for (const r of s.plan.rooms) {
      const layout = s.roomLayouts[r.id];
      if (!layout || s.derived?.rooms.get(r.id)?.status !== 'ok') {
        skipped++;
        continue;
      }
      const tile = settingsOf(s.plan, r).tileConfig;
      surfaces.push(...floorSurfaces(r.id, r.name, layout, tile, bufferOf(order, 'room', r.id, tile.pattern), s));
    }
  } else if (s.floorOff) {
    // Nothing: the job's surfaces are its walls.
  } else if (s.layout) {
    surfaces.push(...floorSurfaces(SINGLE_ROOM, 'Floor', s.layout, s.tileConfig, bufferOf(order, 'room', SINGLE_ROOM, s.tileConfig.pattern), s));
  } else {
    skipped++;
  }
  for (const run of s.wallRuns) {
    const layout = s.runLayouts[run.id];
    if (!layout?.total) {
      skipped++;
      continue;
    }
    // 032 — niche insides: in the run's own surface when they are its tile, else a surface each product.
    runLines(run, layout, bufferOf(order, 'run', run.id, run.tileConfig.pattern)).forEach((l) => {
      const wall = l.id === 'wall';
      const name = wall ? run.name : `${run.name.slice(0, 88)} — ${l.id.replace(/\d+$/, ' $&')}`;
      surfaces.push({
        ...surfaceOf(wall ? run.id : `${run.id}:${l.id}`, 'wall', name, l.tile, l.counts, l.pct, s),
        areaMm2: l.areaMm2,
        // Trim and niches are the run's, counted once.
        ...(wall ? runEdges(resolveRun(run, s.plan, s.derived).run) : { trimMm: 0, niches: 0 }),
        ...(l.nicheMm2 ? { nicheMm2: l.nicheMm2 } : {}),
      });
    });
  }
  // 042 — a flight's treads are floor and its risers wall, always apart; risers in the treads' tile look like them.
  for (const f of s.stairs ?? []) {
    const lines = stairLines(f, bufferOf(order, 'run', f.id, f.tileConfig.pattern));
    // Its card's one figure on both faces, so that an option says the same.
    const wastePct = Math.min(100, Math.round(stairWaste(f, stairLayout(f)) * 10) / 10);
    for (const l of lines) {
      const x = surfaceOf(`${f.id}:${l.id}`, l.kind, `${f.name} — ${l.name.toLowerCase()}`, l.tile, l.counts, l.pct, s, l.joined ? 'floor' : l.kind);
      surfaces.push({
        ...x,
        orders: l.orders,
        wastePct,
        ...(l.joined && x.boxes !== null ? { boxes: stairBoxes(l, lines, x.perBox ?? undefined)!.boxes } : {}),
        ...(l.kind === 'wall' || l.trimMm ? { trimMm: l.trimMm ?? 0, niches: 0 } : {}),
      });
    }
  }
  // 035 — whole sheets once per product over all of them.
  return { surfaces: withSheets(surfaces, order.sheets), skipped };
}

/**
 * 027 AC-2.3 — what a wall run needs in edge trim and how many niches it has.
 * Trim: the top edge of every panel (043: along its slope), the step where two
 * panels' heights differ at the edge they share, and the lower height there at
 * an outside corner. The run's two
 * ends are taken to meet a wall. An estimate the installer can override.
 */
export function runEdges(run: Pick<WallRun, 'panels'>): { trimMm: number; niches: number } {
  let trim = 0;
  let niches = 0;
  run.panels.forEach((p, i) => {
    trim += topLength(p);
    niches += p.features.filter((f) => f.kind === 'niche').length;
    const next = run.panels[i + 1];
    if (!next) return;
    const { both, step } = sharedEdge(p, next);
    trim += step;
    if (p.corner === 'outside') trim += both;
  });
  return { trimMm: Math.round(trim), niches };
}

/**
 * What the options depend on that is not a tile choice: which rooms and runs
 * there are and their areas. A moved wall changes it; a new pattern does not
 * (that is the next option, not a stale one) (AC-1.5).
 */
export function geometrySig(surfaces: Pick<OptionSurface, 'id' | 'kind' | 'areaMm2'>[]): string {
  // 017 — a border or rug is a tile choice: its surfaces fold into their room,
  // whose areas add up to the floor's, so adding one does not read as a moved wall.
  const areas = new Map<string, number>();
  for (const x of surfaces) {
    if (x.id.endsWith(':base')) continue; // 041 — on the walls, and a tile choice too
    const key = `${x.kind[0]}:${x.id.replace(REGION_SUFFIX, '')}`;
    areas.set(key, (areas.get(key) ?? 0) + x.areaMm2);
  }
  return [...areas]
    .map(([k, a]) => `${k}:${Math.round(a)}`)
    .sort()
    .join('|');
}

/** 017 — a region surface's id is its room's plus this; 032, 038, 039 — a niche's, bench's or cap's own tile and the band, their run's; a curb and a tile baseboard (041), their floor's; 042 — treads and risers, their flight's. */
export const REGION_SUFFIX = /:(border|inlay|frame|curb|niche\d*|band|bench\d*|cap\d*|base|tread|riser)$/;

/**
 * JSON with object keys sorted, so equal data is equal text. With `round`,
 * numbers are cut to 12 significant digits first: a tile of 304.79999999999995
 * mm (12 in through floating point) comes back from Postgres' jsonb as 304.8,
 * and that must not read as an edit.
 */
export function canonicalJson(v: unknown, round = false): string {
  if (typeof v === 'number' && round && Number.isFinite(v)) return JSON.stringify(Number(v.toPrecision(12)));
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map((x) => canonicalJson(x, round)).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k], round)}`)
    .join(',')}}`;
}

/** FNV-1a, 64 bit, as 16 hex characters. Not a security hash — a change detector. */
export function fnv64(text: string): string {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i++) {
    h ^= BigInt(text.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}

/**
 * The draft and the design it stands for, minus what does not change the offer
 * (pictures, capture times). Equal fingerprints: the client saw this proposal.
 */
export function fingerprint(draft: ProposalDraft, currentGeometry: string): string {
  // 027 — the price list is installer cost data and the before photo a picture: neither changes the offer.
  const { priceList: _l, before: _b, ...rest } = draft;
  const core = {
    ...rest,
    options: draft.options.map(({ pictures: _p, capturedAt: _c, ...o }) => o),
    geometry: currentGeometry,
  };
  return fnv64(canonicalJson(core, true));
}

/** Options captured before the rooms or runs changed shape. */
export const isStale = (option: { geometrySig: string }, currentGeometry: string | null) =>
  currentGeometry !== null && option.geometrySig !== currentGeometry;

/**
 * What the client is sent (R3, R4): lettered options, the recommended flag,
 * the business block — and no installer-only figure: the buffer % is dropped,
 * and nothing about cuts or set-out was ever captured (AC-3.3).
 */
export function buildSnapshot(
  draft: ProposalDraft,
  business: Business,
  meta: { projectName: string; system: 'metric' | 'imperial'; geometry: string; now?: Date }
): ProposalSnapshot {
  return {
    v: 1,
    issuedAt: (meta.now ?? new Date()).toISOString(),
    business: { ...business },
    client: { ...draft.client },
    projectName: meta.projectName,
    currency: draft.currency,
    areaUnit: draft.areaUnit,
    system: meta.system,
    options: draft.options.map((o, i) => ({
      id: o.id,
      label: OPTION_LETTERS[i],
      name: o.name,
      note: o.note,
      recommended: draft.recommended === o.id,
      pictures: o.pictures,
      surfaces: o.surfaces.map(({ bufferPct: _b, ...s }) => s),
      prices: o.prices,
    })),
    extras: draft.extras,
    taxPct: draft.taxPct,
    depositPct: draft.depositPct,
    included: draft.included.filter((x) => x.trim()),
    excluded: draft.excluded.filter((x) => x.trim()),
    allowances: draft.allowances.filter((x) => x.trim()),
    timeline: draft.timeline.filter((t) => t.step.trim() || t.when.trim()),
    validUntil: draft.validUntil,
    notes: draft.notes,
    // 027 — the before photo; never the price list (installer-only, AC-1.4)
    ...(draft.before ? { before: draft.before } : {}),
    fingerprint: fingerprint(draft, meta.geometry),
  };
}

/** A short random id: 'o' + 8 hex for an option, 'e' + 8 hex for an extra. */
export function newId(prefix: 'o' | 'e'): string {
  const b = new Uint8Array(4);
  crypto.getRandomValues(b);
  return prefix + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
