import { useMemo } from 'react';
import {
  boundingBox,
  jointMarks,
  runJointMarks,
  runSetOut,
  runSurfaces,
  polygonCentroid,
  type CutGroup,
  type CutKind,
  type LayoutResult,
  type LineMarks,
  type PanelMarks,
  type Polygon,
  type RegionId,
  type RunCutList,
  type RunCutPiece,
  type RunLayout,
  type RunSetOut,
  type RunSurfaces,
  type TileConfig,
  type TileVariant,
  type Vec2,
  type WallRun,
  clipPolygon,
  panelOutline,
  type Slant,
} from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useResolvedActiveRun } from '../../store/tileTarget';
import { useSheetRooms, type SheetRoom } from '../Print/SetOutSheet';
import { benchFaces, buildRunCutList, nicheFaces, nicheTitle, panelNames } from '../Controls/RunStatsPanel';
import { colourOrders as colourOrdersOf, layoutOrder, lineNames, productLines, roomBoxes } from '../../utils/order';
import { baseCutList, baseRows, baseSummary, type BaseRow } from '../../utils/baseboard';
import { runLines } from '../../utils/runOrder';
import { useBufferOf } from '../../store/orderStore';
import type { StairFlight, StairLayout } from '@tileflow/geometry';
import { stairLayout } from '../../store/stairs';
import { selectActiveStair } from '../../store/tileTarget';
import { stairJob } from '../Stairs/stairJob';
import { useSheets } from '../../hooks/useSheets';
import { sheetRows } from '../../utils/sheets';
import { heatText, type HeatText } from '../../utils/heat';
import { productKey, type BoxOrder } from '../../utils/boxes';
import { formatWithUnit, tileDisplay, type MeasurementSystem } from '../../utils/measurements';
import { curbFaces, cutTileName, regionCutList } from '../../hooks/useCutList';

/**
 * 021 — one shape for the job view, whatever is being tiled: the floor on
 * screen (in a plan, the active room) or the open wall run. Every figure is
 * read from what the set-out sheet and the cut drawers already use — the same
 * `useSheetRooms` (frame, finish faces), `buildCutList` / `buildRunCutList`,
 * `setOutLines` / `runSetOut` — so the phone and the paper never disagree.
 */

export type JobScope = 'floor' | 'run' | 'stair';

export interface JobPiece {
  /** In drawing coordinates (the room's layout space, or the run's engine space) */
  poly: Polygon;
  labelAt: Vec2;
  /** 034 — the largest letter that fits there, mm; on a region's pieces, often too thin for one */
  labelSize?: number;
}

export interface JobRow {
  /** The cut letter, or "Hole 1" */
  id: string;
  kind: CutKind | 'hole';
  variant?: TileVariant;
  /** Which tile it is cut from where the product has several: "Dark", "Left", a size (034) */
  from?: string;
  width: number;
  height: number;
  notch?: { width: number; height: number };
  /** 041 — a baseboard's piece mitred at an outside corner */
  mitre?: 'left' | 'right' | 'both';
  /** 043 — cut along a wall's sloped top */
  slant?: Slant;
  /** A drilled hole is round */
  round?: boolean;
  /** A hole's centre on its tile, from the left and bottom edges */
  holeAt?: { fromLeft: number; fromBottom: number };
  count: number;
  /** 042 — on stairs, how many steps have the pieces drawn on one */
  steps?: number;
  /** Wall runs: "Wall 1, Wall 3"; inside a niche, "Niche on wall 2 — sill, top" */
  walls?: string;
  pieces: JobPiece[];
}

/** 034 — a border's, rug's or frame's cuts, or a run's band's (038) or benches' (039), or a tile baseboard's (041): a product of its own, ticked apart from the field. */
export interface JobRegion {
  id: RegionId | 'riser' | 'band' | 'base' | `bench${number | ''}` | `cap${number | ''}`;
  /** "Border", "Rug", "Rug frame", "Curb", "Band", "Bench", "Cap", "Baseboard" */
  name: string;
  tileConfig: TileConfig;
  rows: JobRow[];
  /** Where it lies: a letter that does not fit a piece stands beside it, toward the middle */
  box: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface JobDrawing {
  /** What is outlined: the room's walls, or each wall of a run */
  outlines: Polygon[];
  /** Cut-outs and features, drawn as gaps */
  holes: Polygon[];
  /** Every placed piece, full and cut */
  tiles: Polygon[];
}

export interface JobOrder {
  order: number;
  /** 015 — the room's or run's overage, in whole percent */
  bufferPct: number;
  colourOrders: number[];
  /** 017 — what each of colourOrders is (Light/Dark, Left/Right, sizes) */
  names: string[];
  /** 017 — the border, rug and frame: products of their own, in `order` too */
  regions: { name: string; order: number; pct: number; placed: number; tile: TileConfig; /** 041 — cut from the field's tile and bought with it */ joined?: true }[];
  /** 034 — tiles placed: the field's (a run's walls'), and with every region */
  placed: { field: number; all: number };
  box: BoxOrder | null;
  perBox: number | undefined;
  /** 035 — products on sheets, in the job's whole sheets */
  sheets?: ReturnType<typeof sheetRows>;
}

export interface JobData {
  scope: JobScope;
  /** Storage scope: 'floor', 'room:<id>', 'run:<id>' or 'stair:<id>' */
  scopeKey: string;
  title: string;
  tileConfig: TileConfig;
  /** The field's cuts, or the run's */
  rows: JobRow[];
  /** 034 — then each region's; on a run, its band's (038) and benches' (039) */
  regions: JobRegion[];
  drawing: JobDrawing;
  order: JobOrder;
  /** Total pieces / tiles cut, for the footers */
  precision: string;
  /** 041 — the tile baseboard, wall by wall */
  base?: { summary: string; rows: BaseRow[] };
  /** 044 — the heating under this floor */
  heat?: HeatText;
  strips?: string;
  floor?: { room: SheetRoom; isPlan: boolean; marks: [LineMarks, LineMarks] };
  run?: { run: WallRun; layout: RunLayout; setOut: RunSetOut; surfaces: RunSurfaces; marks: PanelMarks[] };
  stair?: { flight: StairFlight; layout: StairLayout };
}

/** "Walls", "Field" beside a border or rug, "Floor" beside a baseboard alone (041). */
export const fieldName = (job: Pick<JobData, 'scope' | 'regions'>) => (job.scope === 'stair' ? 'Treads' : job.scope === 'run' ? 'Walls' : job.regions.every((g) => g.id === 'base') ? 'Floor' : 'Field');

/** Every product with cuts to make, in order. The field is named only beside others. */
export const jobSections = (job: JobData): { id: 'field' | JobRegion['id']; name: string; tileConfig: TileConfig; rows: JobRow[] }[] => [
  { id: 'field', name: !job.regions.length ? '' : fieldName(job), tileConfig: job.tileConfig, rows: job.rows },
  ...job.regions,
];

const pieceOf = (layout: LayoutResult) => {
  const byId = new Map(layout.tiles.map((t) => [t.id, t]));
  return (tileId: number, piece: number): Polygon | null => {
    const t = byId.get(tileId);
    return t ? t.pieces?.[piece] ?? t.clipped : null;
  };
};
const allPieces = (layout: LayoutResult, d: Vec2 = { x: 0, y: 0 }): Polygon[] =>
  layout.tiles
    .filter((t) => !t.isOutside)
    .flatMap((t) => (t.pieces?.length ? t.pieces : [t.clipped]))
    .map((p) => shift(p, d));
const shift = (p: Polygon, d: Vec2): Polygon => (d.x === 0 && d.y === 0 ? p : { vertices: p.vertices.map((v) => ({ x: v.x + d.x, y: v.y + d.y })) });
const rect = (x: number, y: number, w: number, h: number): Polygon => ({
  vertices: [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ],
});

const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);

// 015 — the same buffer the stats card and the sheet read for this room or run.
function orderOf(l: LayoutResult, perBox: number | undefined, bufferPct: number, tile: TileConfig): JobOrder {
  const colourOrders = colourOrdersOf(l, bufferPct);
  const lines = productLines(l, tile, bufferPct);
  const regions = lines.slice(1).map((p) => ({ name: p.name, order: p.order, pct: p.pct, placed: sum(p.placed), tile: p.tile, ...(p.joined ? { joined: p.joined } : {}) }));
  const field = l.fullTileCount + l.cutTileCount;
  const multiSize = colourOrders.length > 1 && tile.pattern !== 'checkerboard' && tile.pattern !== 'chevron';
  return {
    order: layoutOrder(l, bufferPct),
    bufferPct,
    colourOrders,
    names: lineNames(tile, l),
    regions,
    placed: { field, all: field + sum(regions.map((g) => g.placed)) },
    box: multiSize ? null : roomBoxes(lines, perBox),
    perBox,
  };
}

/** 032 — a run's order: its tile with the niche insides in it, then the niches' own tiles and the band's (038). */
function runOrderOf(run: WallRun, layout: RunLayout, boxSizes: Record<string, number>, bufferPct: number): JobOrder {
  const [wall, ...rest] = runLines(run, layout, bufferPct);
  const o = orderOf(wall.counts, boxSizes[wall.key], bufferPct, run.tileConfig);
  if (!rest.length) return o;
  return {
    ...o,
    order: o.order + sum(rest.map((l) => l.order)),
    regions: rest.map((l) => ({ name: l.name, order: l.order, pct: l.pct, placed: l.placed, tile: l.tile })),
    placed: { field: o.placed.field, all: o.placed.field + sum(rest.map((l) => l.placed)) },
    box: null,
  };
}

function rowsOf(groups: CutGroup[], layout: LayoutResult, tile: TileConfig): JobRow[] {
  const piece = pieceOf(layout);
  return groups.map((g) => ({
    id: g.label,
    kind: g.kind,
    ...(g.variant !== undefined ? { variant: g.variant } : {}),
    ...(cutTileName(g, tile) ? { from: cutTileName(g, tile) } : {}),
    width: g.width,
    height: g.height,
    ...(g.notch ? { notch: g.notch } : {}),
    count: g.count,
    pieces: g.pieces.flatMap((p) => {
      const poly = piece(p.tileId, p.piece);
      return poly ? [{ poly, labelAt: p.labelAt, labelSize: p.labelSize }] : [];
    }),
  }));
}

export function floorJob(r: SheetRoom, isPlan: boolean, boxSizes: Record<string, number>, bufferPct: number, system: MeasurementSystem): JobData {
  // 016 — a shower floor's cuts are read from its split layout (slope lines, drain).
  const field = r.cutLayout ?? r.layout;
  const regions = r.layout.regions ?? [];
  const names = r.baseNames ?? !r.room.shape;
  const base = baseCutList(r.layout.base, system, names);
  const curb = r.layout.curb;
  return {
    scope: 'floor',
    scopeKey: isPlan ? `room:${r.id}` : 'floor',
    title: isPlan ? r.name : 'Floor',
    tileConfig: r.tileConfig,
    rows: rowsOf(r.cuts.groups, field, r.tileConfig),
    regions: [
      ...regions.map((x): JobRegion => {
        const list = regionCutList(x, system);
        return { id: x.id, name: list.name, tileConfig: x.tileConfig, rows: rowsOf(list.groups, x.result, x.tileConfig), box: boundingBox(x.outline[0]) };
      }),
      // 039 — the curb stands beside the floor: its cuts have no place on this drawing.
      ...(curb
        ? [curb].map((x): JobRegion => {
            const list = regionCutList(x, system);
            const where = curbFaces(x);
            return { id: x.id, name: list.name, tileConfig: x.tileConfig, rows: rowsOf(list.groups, x.result, x.tileConfig).map((row, i) => ({ ...row, walls: `Curb — ${where(list.groups[i])}`, pieces: [] })), box: boundingBox(x.outline[0]) };
          })
        : []),
    ...(base
      ? [
          {
            id: base.id,
            name: base.name,
            tileConfig: base.tileConfig,
            rows: rowsOf(base.groups, base.base.result, base.tileConfig).map((row, i) => ({ ...row, ...(base.groups[i].mitre ? { mitre: base.groups[i].mitre } : {}), walls: base.wallsOf(base.groups[i]) })),
            box: boundingBox(r.walls),
          },
        ]
      : []),
    ],
    drawing: { outlines: [r.walls], holes: r.room.shape?.holes ?? [], tiles: [...allPieces(field), ...regions.flatMap((x) => allPieces(x.result))] },
    order: orderOf(r.layout, boxSizes[productKey(r.tileConfig)], bufferPct, r.tileConfig),
    precision: r.cuts.precision,
    ...(r.heat && r.room.heat ? { heat: heatText(r.heat, r.room.heat, system) } : {}),
    ...(r.strips ? { strips: r.strips } : {}),
    ...(base ? { base: { summary: baseSummary(base, system), rows: baseRows(base, system, names) } } : {}),
    floor: { room: r, isPlan, marks: jointMarks(r.setOut, r.layout, r.tileConfig) },
  };
}

export function runJob(run: WallRun, layout: RunLayout, system: MeasurementSystem, boxSizes: Record<string, number>, bufferPct: number): JobData {
  const surfaces = runSurfaces(run);
  const setOut = runSetOut(run, layout, surfaces);
  const list = buildRunCutList(layout, run, system);
  const origin = new Map(surfaces.panels.map((p) => [p.panelId, p.origin]));
  const pieceIn = new Map(layout.panels.map((p) => [p.panelId, pieceOf(p.result)]));
  const tileIn = new Map(layout.panels.map((p) => [p.panelId, new Map(p.result.tiles.map((t) => [t.id, t]))]));
  const bandTiles = new Map((layout.band?.panels ?? []).flatMap((p) => p.result.tiles.map((t) => [t.id, t] as const)));
  const at = (panelId: string) => origin.get(panelId) ?? { x: 0, y: 0 };

  const onWalls = (groups: RunCutList['groups'], piece: (p: RunCutPiece) => Polygon | null | undefined, sized?: true): JobRow[] =>
    groups.map((g) => ({
      id: g.label,
      kind: g.kind,
      ...(g.variant !== undefined ? { variant: g.variant } : {}),
      width: g.width,
      height: g.height,
      ...(g.notch ? { notch: g.notch } : {}),
      ...(g.slant ? { slant: g.slant } : {}),
      count: g.count,
      walls: panelNames(run, g.pieces.map((p) => p.panelId)),
      pieces: g.pieces.flatMap((p) => {
        const poly = piece(p);
        const d = at(p.panelId);
        return poly ? [{ poly: shift(poly, d), labelAt: { x: p.labelAt.x + d.x, y: p.labelAt.y + d.y }, ...(sized ? { labelSize: p.labelSize } : {}) }] : [];
      }),
    }));
  const rows = onWalls(list.groups, (p) => pieceIn.get(p.panelId)?.(p.tileId, p.piece));
  // 032 — inside the niches. The back is drawn in its opening; the rest has no place on the walls.
  for (const n of list.niches) {
    const laid = layout.interiors!.find((x) => x.featureId === n.featureId)!;
    const d = at(n.panelId);
    for (const g of n.groups) {
      rows.push({
        id: g.label,
        kind: g.kind,
        ...(g.variant !== undefined ? { variant: g.variant } : {}),
        width: g.width,
        height: g.height,
        ...(g.notch ? { notch: g.notch } : {}),
        count: g.count,
        walls: `${nicheTitle(run, n, system)} — ${nicheFaces(g)}`,
        pieces: g.pieces.flatMap((p) => {
          const face = laid.faces.find((x) => x.id === p.faceId)!;
          if (face.kind !== 'back') return [];
          const t = face.result.tiles.find((x) => x.id === p.tileId)!;
          const o = { x: d.x + face.at.x, y: d.y + face.at.y };
          return [{ poly: shift(t.pieces?.[p.piece] ?? t.clipped, o), labelAt: { x: p.labelAt.x + o.x, y: p.labelAt.y + o.y } }];
        }),
      });
    }
  }
  // Drilled holes: a different tool, but still a piece of work to tick off.
  for (const h of list.holes) {
    const t = h.band ? bandTiles.get(h.tileId) : tileIn.get(h.panelId)?.get(h.tileId);
    const d = at(h.panelId);
    const poly = t ? shift(t.original, d) : null;
    rows.push({
      id: h.label,
      kind: 'hole',
      width: h.width,
      height: h.height,
      round: h.round,
      holeAt: { fromLeft: h.fromLeft, fromBottom: h.fromBottom },
      count: 1,
      walls: `${panelNames(run, [h.panelId])}${h.band ? ', in the band' : ''}`,
      pieces: poly ? [{ poly, labelAt: polygonCentroid(poly) }] : [],
    });
  }
  // 039 — the benches. Their fronts are drawn in place; tops and ends have no place on the walls.
  const boxes = (layout.benches ?? []).map((b) => ({ b, d: { x: at(b.panelId).x + b.box.x, y: at(b.panelId).y + b.box.y + (b.slab ?? 0) } }));
  const benchRegions: JobRegion[] = list.bench.map((x, i) => {
    const mine = boxes.filter(({ b }) => x.panelIds.includes(b.panelId));
    return {
      id: i === 0 ? 'bench' : `bench${i + 1}`,
      name: list.bench.length > 1 ? `Bench, ${panelNames(run, x.panelIds).toLowerCase()}` : 'Bench',
      tileConfig: x.tileConfig,
      rows: x.groups.map((g) => ({
        id: g.label,
        kind: g.kind,
        ...(g.variant !== undefined ? { variant: g.variant } : {}),
        width: g.width,
        height: g.height,
        ...(g.notch ? { notch: g.notch } : {}),
        count: g.count,
        walls: `Bench on ${benchFaces(run, g).toLowerCase()}`,
        pieces: g.pieces.flatMap((p) => {
          if (p.faceId !== 'front') return [];
          const { b, d } = mine.find((m) => m.b.panelId === p.panelId)!;
          const t = b.faces.find((f) => f.id === 'front')!.result.tiles.find((q) => q.id === p.tileId)!;
          return [{ poly: shift(t.pieces?.[p.piece] ?? t.clipped, d), labelAt: { x: p.labelAt.x + d.x, y: p.labelAt.y + d.y }, labelSize: p.labelSize }];
        }),
      })),
      box: boundingBox({ vertices: mine.flatMap(({ b, d }) => rect(d.x, d.y, b.box.width, b.box.height - (b.slab ?? 0)).vertices) }),
    };
  });
  // 043 — the caps, seen from above: no place on the walls, so the letter's row says where.
  const capRegions: JobRegion[] = (list.caps ?? []).map((x, i) => {
    const on = surfaces.panels.filter((p) => x.panelIds.includes(p.panelId));
    return {
      id: i === 0 ? 'cap' : `cap${i + 1}`,
      name: list.caps!.length > 1 ? `Cap, ${panelNames(run, x.panelIds).toLowerCase()}` : 'Cap',
      tileConfig: x.tileConfig,
      rows: x.groups.map((g) => ({
        id: g.label,
        kind: g.kind,
        ...(g.variant !== undefined ? { variant: g.variant } : {}),
        width: g.width,
        height: g.height,
        ...(g.notch ? { notch: g.notch } : {}),
        count: g.count,
        walls: `Cap on ${panelNames(run, g.pieces.map((p) => p.panelId)).toLowerCase()}`,
        pieces: [],
      })),
      box: boundingBox({ vertices: on.flatMap((p) => rect(p.origin.x, p.origin.y, p.width, 1).vertices) }),
    };
  });
  return {
    scope: 'run',
    scopeKey: `run:${run.id}`,
    title: run.name,
    tileConfig: run.tileConfig,
    rows,
    regions: [
      ...(layout.band
      ? [
          {
            id: 'band' as const,
            name: 'Band',
            tileConfig: layout.band.tileConfig,
            rows: onWalls(
              list.band,
              (p) => {
                const t = bandTiles.get(p.tileId);
                return t?.pieces?.[p.piece] ?? t?.clipped;
              },
              true
            ),
            box: { minX: 0, maxX: surfaces.width, minY: surfaces.height - layout.band.bottom - layout.band.height, maxY: surfaces.height - layout.band.bottom },
          },
        ]
      : []),
      ...benchRegions,
      ...capRegions,
    ],
    drawing: {
      outlines: surfaces.panels.map((p) => (p.top ? shift(panelOutline(p), p.origin) : rect(p.origin.x, p.origin.y, p.width, p.height))),
      holes: surfaces.panels.flatMap((p) => [
        ...(p.room.shape?.holes ?? []).map((h) => shift(h, p.origin)),
        // 039 — where a bench's end stands against the next wall.
        ...(p.covered ?? []).filter((c) => c.bench !== p.panelId).map((c) => shift(p.top ? clipPolygon(rect(c.x, c.y, c.width, c.height), panelOutline(p)) : rect(c.x, c.y, c.width, c.height), p.origin)),
      ]),
      tiles: [
        ...layout.panels.flatMap((p) => allPieces(p.result, at(p.panelId))),
        ...(layout.band?.panels ?? []).flatMap((p) => allPieces(p.result, at(p.panelId))),
        ...boxes.flatMap(({ b, d }) => b.faces.filter((f) => f.id === 'front').flatMap((f) => allPieces(f.result, d))),
        ...(layout.interiors ?? []).flatMap((n) => n.faces.filter((x) => x.kind === 'back').flatMap((x) => allPieces(x.result, { x: at(n.panelId).x + x.at.x, y: at(n.panelId).y + x.at.y }))),
      ],
    },
    order: runOrderOf(run, layout, boxSizes, bufferPct),
    precision: system === 'metric' ? '1 mm' : '1/16 in',
    run: { run, layout, setOut, surfaces, marks: runJointMarks(run, layout, setOut, surfaces) },
  };
}

/** The job for a scope, or null while there is no layout. */
export function useJobData(scope: JobScope): JobData | null {
  const system = useTileFlowStore((s) => s.system) as MeasurementSystem;
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const { rooms, isPlan } = useSheetRooms();
  const resolved = useResolvedActiveRun();
  const run = resolved?.run;
  const flight = useTileFlowStore(selectActiveStair);
  const runLayout = useTileFlowStore((s) => (run ? s.runLayouts[run.id] : undefined));
  const bufferOf = useBufferOf();
  const sheets = useSheets(scope === 'stair' ? flight?.id ?? '' : scope === 'run' ? run?.id ?? '' : isPlan ? activeRoomId ?? '' : rooms[0]?.id);
  const job = useMemo(() => {
    const boxSizes = sheets.boxes.order;
    if (scope === 'run') return run && runLayout ? runJob(run, runLayout, system, boxSizes, bufferOf('run', run.id, run.tileConfig.pattern)) : null;
    if (scope === 'stair') return flight ? stairJob(flight, stairLayout(flight), system, boxSizes, bufferOf('run', flight.id, flight.tileConfig.pattern)) : null;
    const r = isPlan ? rooms.find((x) => x.id === activeRoomId) : rooms[0];
    return r ? floorJob(r, isPlan, boxSizes, bufferOf('room', r.id, r.tileConfig.pattern), system) : null;
  }, [scope, run, runLayout, flight, system, sheets, rooms, isPlan, activeRoomId, bufferOf]);
  return useMemo(() => {
    if (!job || !sheets.lines.length) return job;
    const name = (tile: { width: number; height: number }) => (sheets.lines.length > 1 || !sheets.all ? `Sheets, ${formatWithUnit(tile.width, tileDisplay(system))} × ${formatWithUnit(tile.height, tileDisplay(system))}` : '');
    return { ...job, order: { ...job.order, sheets: sheetRows(sheets.lines, (l) => name(l.tile)) } };
  }, [job, sheets, system]);
}
