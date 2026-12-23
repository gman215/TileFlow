import { useMemo } from 'react';
import {
  jointMarks,
  runJointMarks,
  runSetOut,
  runSurfaces,
  polygonCentroid,
  type CutKind,
  type LayoutResult,
  type LineMarks,
  type PanelMarks,
  type Polygon,
  type RunLayout,
  type RunSetOut,
  type RunSurfaces,
  type TileConfig,
  type TileVariant,
  type Vec2,
  type WallRun,
} from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useResolvedActiveRun } from '../../store/tileTarget';
import { useSheetRooms, type SheetRoom } from '../Print/SetOutSheet';
import { buildRunCutList, nicheFaces, nicheTitle, panelNames } from '../Controls/RunStatsPanel';
import { colourOrders as colourOrdersOf, layoutOrder, lineNames, productLines } from '../../utils/order';
import { runLines } from '../../utils/runOrder';
import { useBufferOf } from '../../store/orderStore';
import { useSheets } from '../../hooks/useSheets';
import { sheetRows } from '../../utils/sheets';
import { boxesForOrders, productKey, type BoxOrder } from '../../utils/boxes';
import { formatWithUnit, tileDisplay, type MeasurementSystem } from '../../utils/measurements';

/**
 * 021 — one shape for the job view, whatever is being tiled: the floor on
 * screen (in a plan, the active room) or the open wall run. Every figure is
 * read from what the set-out sheet and the cut drawers already use — the same
 * `useSheetRooms` (frame, finish faces), `buildCutList` / `buildRunCutList`,
 * `setOutLines` / `runSetOut` — so the phone and the paper never disagree.
 */

export type JobScope = 'floor' | 'run';

export interface JobPiece {
  /** In drawing coordinates (the room's layout space, or the run's engine space) */
  poly: Polygon;
  labelAt: Vec2;
}

export interface JobRow {
  /** The cut letter, or "Hole 1" */
  id: string;
  kind: CutKind | 'hole';
  variant?: TileVariant;
  width: number;
  height: number;
  notch?: { width: number; height: number };
  /** A drilled hole is round */
  round?: boolean;
  /** A hole's centre on its tile, from the left and bottom edges */
  holeAt?: { fromLeft: number; fromBottom: number };
  count: number;
  /** Wall runs: "Wall 1, Wall 3"; inside a niche, "Niche on wall 2 — sill, top" */
  walls?: string;
  pieces: JobPiece[];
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
  regions: { name: string; order: number; pct: number }[];
  box: BoxOrder | null;
  perBox: number | undefined;
  /** 035 — products on sheets, in the job's whole sheets */
  sheets?: ReturnType<typeof sheetRows>;
}

export interface JobData {
  scope: JobScope;
  /** Storage scope: 'floor', 'room:<id>' or 'run:<id>' */
  scopeKey: string;
  title: string;
  tileConfig: TileConfig;
  rows: JobRow[];
  drawing: JobDrawing;
  order: JobOrder;
  /** Total pieces / tiles cut, for the footers */
  precision: string;
  floor?: { room: SheetRoom; isPlan: boolean; marks: [LineMarks, LineMarks] };
  run?: { run: WallRun; layout: RunLayout; setOut: RunSetOut; surfaces: RunSurfaces; marks: PanelMarks[] };
}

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

// 015 — the same buffer the stats card and the sheet read for this room or run.
function orderOf(l: LayoutResult, perBox: number | undefined, bufferPct: number, tile: TileConfig): JobOrder {
  const colourOrders = colourOrdersOf(l, bufferPct);
  const regions = productLines(l, tile, bufferPct).slice(1).map((p) => ({ name: p.name, order: p.order, pct: p.pct }));
  const multiSize = colourOrders.length > 1 && tile.pattern !== 'checkerboard' && tile.pattern !== 'chevron';
  return {
    order: layoutOrder(l, bufferPct),
    bufferPct,
    colourOrders,
    names: lineNames(tile, l),
    regions,
    box: multiSize || regions.length ? null : boxesForOrders(colourOrders, perBox),
    perBox,
  };
}

/** 032 — a run's order: its tile with the niche insides in it, then the niches' own tiles. */
function runOrderOf(run: WallRun, layout: RunLayout, boxSizes: Record<string, number>, bufferPct: number): JobOrder {
  const [wall, ...rest] = runLines(run, layout, bufferPct);
  const o = orderOf(wall.counts, boxSizes[wall.key], bufferPct, run.tileConfig);
  if (!rest.length) return o;
  return { ...o, order: o.order + rest.reduce((a, l) => a + l.order, 0), regions: rest.map((l) => ({ name: l.name, order: l.order, pct: l.pct })), box: null };
}

export function floorJob(r: SheetRoom, isPlan: boolean, boxSizes: Record<string, number>, bufferPct: number): JobData {
  // 016 — a shower floor's cuts are read from its split layout (slope lines, drain).
  const piece = pieceOf(r.cutLayout ?? r.layout);
  const rows: JobRow[] = r.cuts.groups.map((g) => ({
    id: g.label,
    kind: g.kind,
    ...(g.variant !== undefined ? { variant: g.variant } : {}),
    width: g.width,
    height: g.height,
    ...(g.notch ? { notch: g.notch } : {}),
    count: g.count,
    pieces: g.pieces.flatMap((p) => {
      const poly = piece(p.tileId, p.piece);
      return poly ? [{ poly, labelAt: p.labelAt }] : [];
    }),
  }));
  return {
    scope: 'floor',
    scopeKey: isPlan ? `room:${r.id}` : 'floor',
    title: isPlan ? r.name : 'Floor',
    tileConfig: r.tileConfig,
    rows,
    drawing: { outlines: [r.walls], holes: r.room.shape?.holes ?? [], tiles: allPieces(r.cutLayout ?? r.layout) },
    order: orderOf(r.layout, boxSizes[productKey(r.tileConfig)], bufferPct, r.tileConfig),
    precision: r.cuts.precision,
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
  const at = (panelId: string) => origin.get(panelId) ?? { x: 0, y: 0 };

  const rows: JobRow[] = list.groups.map((g) => ({
    id: g.label,
    kind: g.kind,
    ...(g.variant !== undefined ? { variant: g.variant } : {}),
    width: g.width,
    height: g.height,
    ...(g.notch ? { notch: g.notch } : {}),
    count: g.count,
    walls: panelNames(run, g.pieces.map((p) => p.panelId)),
    pieces: g.pieces.flatMap((p) => {
      const poly = pieceIn.get(p.panelId)?.(p.tileId, p.piece);
      const d = at(p.panelId);
      return poly ? [{ poly: shift(poly, d), labelAt: { x: p.labelAt.x + d.x, y: p.labelAt.y + d.y } }] : [];
    }),
  }));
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
    const t = tileIn.get(h.panelId)?.get(h.tileId);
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
      walls: panelNames(run, [h.panelId]),
      pieces: poly ? [{ poly, labelAt: polygonCentroid(poly) }] : [],
    });
  }
  return {
    scope: 'run',
    scopeKey: `run:${run.id}`,
    title: run.name,
    tileConfig: run.tileConfig,
    rows,
    drawing: {
      outlines: surfaces.panels.map((p) => rect(p.origin.x, p.origin.y, p.width, p.height)),
      holes: surfaces.panels.flatMap((p) => (p.room.shape?.holes ?? []).map((h) => shift(h, p.origin))),
      tiles: [
        ...layout.panels.flatMap((p) => allPieces(p.result, at(p.panelId))),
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
  const runLayout = useTileFlowStore((s) => (run ? s.runLayouts[run.id] : undefined));
  const bufferOf = useBufferOf();
  const sheets = useSheets(scope === 'run' ? run?.id ?? '' : isPlan ? activeRoomId ?? '' : rooms[0]?.id);
  const job = useMemo(() => {
    const boxSizes = sheets.boxes.order;
    if (scope === 'run') return run && runLayout ? runJob(run, runLayout, system, boxSizes, bufferOf('run', run.id, run.tileConfig.pattern)) : null;
    const r = isPlan ? rooms.find((x) => x.id === activeRoomId) : rooms[0];
    return r ? floorJob(r, isPlan, boxSizes, bufferOf('room', r.id, r.tileConfig.pattern)) : null;
  }, [scope, run, runLayout, system, sheets, rooms, isPlan, activeRoomId, bufferOf]);
  return useMemo(() => {
    if (!job || !sheets.lines.length) return job;
    const name = (tile: { width: number; height: number }) => (sheets.lines.length > 1 || !sheets.all ? `Sheets, ${formatWithUnit(tile.width, tileDisplay(system))} × ${formatWithUnit(tile.height, tileDisplay(system))}` : '');
    return { ...job, order: { ...job.order, sheets: sheetRows(sheets.lines, (l) => name(l.tile)) } };
  }, [job, sheets, system]);
}
