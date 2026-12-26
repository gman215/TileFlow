import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  setOutLines,
  toLayoutRoom,
  groupFrame,
  pointInPolygon,
  type LayoutResult,
  type Polygon,
  type Room,
  type TileConfig,
  type AlignmentMode,
  type Vec2,
  type SetOut,
  type PatternFrame,
  movementJoints,
  type MovementJoints,
  type HeatPlan,
  stripsOf,
} from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { baseTilesIn, settingsOf, tileTotals, stairTotals, wallTotals } from '../../store/planHelpers';
import { describeAnchor } from '../../api/ai';
import { atticLine, bufferLabel, colourOrders as colourOrdersOf, lineName, productLines, projectAttic, roomBoxes, rowOrders, COLOUR_NAMES, type ProductLine } from '../../utils/order';
import { useBufferOf, useOrderStore } from '../../store/orderStore';
import { roomReuse, reuseHeadline } from '../../utils/reuse';
import { PATTERNS, overOffsetWarning } from '../Controls/TilePanel';
import { ALIGNMENTS } from '../Controls/OptimizationPanel';
import { buildCutList, cutLength, cutKindText, cutTileName, floorCutLists, type CutList } from '../../hooks/useCutList';
import { showerView, type ShowerView } from '../../hooks/useShower';
import { closerJoints, exposureFor, useJointPrefs } from '../../store/showerPrefs';
import { mixNotes, planWallNames, showerDoorNote } from '../../store/planFeatures';
import type { WallNames } from '../../utils/shower';
import { HeatRows, HeatSvg } from './HeatSheet';
import { ShowerRows, ShowerSvg } from './ShowerSheet';
import { roomHeat } from '../../utils/heat';
import { roomStrips, stripsText } from '../../utils/strips';
import { CurbPage } from './FacesPage';
import StairPage from '../Stairs/StairPage';
import CountFloor from '../Controls/CountFloor';
import { useFloorLeftOut } from '../../store/floorCount';
import { useMaterialLines, useSealantCounted } from '../../hooks/useMaterials';
import { materialNeed, WATERPROOF_NOTE } from '../../utils/materials';
import { baseCutList, baseNames } from '../../utils/baseboard';
import { baseNotes } from '../../store/baseboard';
import BasePages from './BasePages';
import { productBoxes, productKey } from '../../utils/boxes';
import { useSheets } from '../../hooks/useSheets';
import { buyText, sheetRows, toBuyText } from '../../utils/sheets';
import {
  formatArea,
  formatImperialFeetInches,
  formatWithUnit,
  groutDisplay,
  tileDisplay,
  type MeasurementSystem,
} from '../../utils/measurements';
import PartBoundary from '../Shell/PartBoundary';
import { Markdown } from '../AI/markdown';
import { sheetLetters, type SheetLetter } from './cutLetters';
import WallRunPage, { useSheetRuns } from './WallRunPage';
import { FinishRows, SheetFinishContext, sheetTileFill, useSheetFinish } from './sheetLook';
import { polygonPoints } from '../../utils/svg';

/**
 * 012 R2 — the set-out sheet: what an installer takes to the job. A preview
 * over the app, printed (or saved as PDF) by the browser. Everything on it is
 * the engine's: the tiles, the cut list (`cutPieces`/`groupCuts`), the start
 * lines (`setOutLines`), the counts; this component lays them out on paper.
 */

export const PAPER = {
  metric: { name: 'A4 landscape', w: 297, h: 210 },
  imperial: { name: 'letter landscape', w: 279.4, h: 215.9 },
} as const;
export const PAD = 9; // mm
export const SIDE = 82; // mm — the right-hand column
/** Most cut rows the first page tries; fewer when the side column would overflow. */
export const FIRST_PAGE_ROWS = 18;
export const MORE_ROWS = 30; // per column, two columns on a continuation page; 34 ran past the foot of an A4 one

export interface SheetRoom {
  id: string;
  name: string;
  room: Room;
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  layout: LayoutResult;
  setOut: SetOut;
  /** What the drawing outlines and dimensions: the finish faces in a plan */
  walls: Polygon;
  cuts: CutList;
  anchorText: string | null;
  referenceWall: boolean;
  grouped: boolean;
  brief: string | null;
  handMoved: boolean;
  /** 016 — a shower floor: its slope and tile reading; `cutLayout` is the layout the cuts were read from */
  shower?: ShowerView;
  cutLayout?: LayoutResult;
  /** 016 — movement joints, when the overlay is on */
  joints?: MovementJoints | null;
  /** 031 — what its walls are called, and what of its border, rug or shower the reader must know */
  wallNames?: WallNames;
  /** 041 — and its baseboard's walls, in a plan */
  baseNames?: WallNames;
  notes?: string[];
  /** 045 — the strips at its doorways, in words */
  strips?: string;
  /** 044 — its heating, when it is on */
  heat?: HeatPlan;
}

/** Set-out distances: whole mm, or feet and inches to 1/16. */
export function setOutLength(mm: number, system: MeasurementSystem): string {
  return system === 'metric' ? `${Math.round(mm).toLocaleString('en-US').replace(/,/g, ' ')} mm` : formatImperialFeetInches(mm / 25.4);
}

/** Which way a direction points on the page (y down). */
export function sideWord(v: Vec2): string {
  return Math.abs(v.x) > Math.abs(v.y) ? (v.x > 0 ? 'right' : 'left') : v.y > 0 ? 'bottom' : 'top';
}

const shift = (p: Polygon, d: Vec2): Polygon => ({ vertices: p.vertices.map((v) => ({ x: v.x - d.x, y: v.y - d.y })) });
const rectPoly = (w: number, h: number): Polygon => ({
  vertices: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});

/** What the sheet reads of the store. */
export type SheetState = Pick<
  ReturnType<typeof useTileFlowStore.getState>,
  'system' | 'manualOffsets' | 'lastBrief' | 'plan' | 'derived' | 'layout' | 'room' | 'tileConfig' | 'alignment' | 'projectName' | 'roomLayouts' | 'activeRoomId' | 'strips'
>;

/** Every floor the sheet and Job mode show, with its cuts, start lines and shower. Pure. */
export function sheetRooms(
  s: SheetState,
  jointsOn: boolean,
  exposure: ReturnType<typeof useJointPrefs.getState>['exposure']
): { rooms: SheetRoom[]; projectName: string; isPlan: boolean } {
  const sys = s.system as MeasurementSystem;
  const handMoved = Object.keys(s.manualOffsets).length > 0;
  const briefFor = (layout: LayoutResult) => (s.lastBrief && s.lastBrief.layout === layout ? s.lastBrief.text : null);

  if (!s.plan || !s.derived) {
    if (!s.layout) return { rooms: [], projectName: s.projectName, isPlan: false };
    const room = s.room;
    const heat = roomHeat({ ...s, plan: null }, room);
    const strips = stripsOf(s.strips, null);
    const sv = room.shower ? showerView(room, s.tileConfig, s.layout) : null;
    return {
      projectName: s.projectName,
      isPlan: false,
      rooms: [
        {
          id: 'room',
          name: 'Floor',
          room,
          tileConfig: s.tileConfig,
          alignment: s.alignment,
          layout: s.layout,
          setOut: setOutLines(room, s.tileConfig, s.layout),
          walls: room.shape?.boundary ?? rectPoly(room.width, room.height),
          cuts: sv?.split
            ? { ...buildCutList(sv.split.layout, s.tileConfig, sys), shower: { fold: sv.split.foldTiles.length, drain: sv.split.drainTiles.length } }
            : buildCutList(s.layout, s.tileConfig, sys),
          ...(sv ? { shower: sv, cutLayout: sv.split?.layout } : {}),
          joints: jointsOn ? movementJoints(room, s.layout, s.tileConfig, exposureFor(exposure, closerJoints(room))) : null,
          ...(heat ? { heat } : {}),
          ...(strips.length ? { strips: stripsText(strips, sys) } : {}),
          anchorText: describeAnchor(room, sys, 0),
          referenceWall: room.shape?.referenceWall != null,
          grouped: false,
          brief: briefFor(s.layout),
          handMoved,
        },
      ],
    };
  }

  const plan = s.plan;
  const derived = s.derived;
  const rooms: SheetRoom[] = [];
  for (const r of plan.rooms) {
    const d = derived.rooms.get(r.id);
    const layout = s.roomLayouts[r.id];
    const lr = d ? toLayoutRoom(d, r) : null;
    if (!d || !lr || !layout || d.status !== 'ok') continue;
    const settings = settingsOf(plan, r);
    const group = r.groupId ? plan.groups.find((g) => g.id === r.groupId) : undefined;
    let frame: PatternFrame | undefined;
    if (group) {
      const f = groupFrame(plan, group, derived.rooms);
      if (f) frame = { origin: { x: f.origin.x - lr.origin.x, y: f.origin.y - lr.origin.y }, angle: f.angle };
    }
    // Distances are taken to the finish faces: the tiled edge sits an
    // expansion gap inside them, under the baseboard.
    const walls = d.finishBoundary ? shift(d.finishBoundary, lr.origin) : lr.room.shape?.boundary ?? rectPoly(lr.room.width, lr.room.height);
    const islands = d.holes.length - r.holes.length;
    const sv = lr.room.shower ? showerView(lr.room, settings.tileConfig, layout) : null;
    const door = showerDoorNote(plan, r, d);
    const heat = roomHeat(s, lr.room, r.id, lr.origin);
    const strips = roomStrips(s, r.id);
    rooms.push({
      id: r.id,
      name: r.name,
      room: lr.room,
      tileConfig: settings.tileConfig,
      alignment: settings.alignment,
      layout,
      setOut: setOutLines(lr.room, settings.tileConfig, layout, frame, walls),
      walls,
      cuts: sv?.split
        ? { ...buildCutList(sv.split.layout, settings.tileConfig, sys), shower: { fold: sv.split.foldTiles.length, drain: sv.split.drainTiles.length } }
        : buildCutList(layout, settings.tileConfig, sys),
      ...(sv ? { shower: sv, cutLayout: sv.split?.layout } : {}),
      joints: jointsOn && !group ? movementJoints(lr.room, layout, settings.tileConfig, exposureFor(exposure, closerJoints(lr.room))) : null,
      wallNames: planWallNames(plan, d),
      baseNames: baseNames(plan, d),
      ...(heat ? { heat } : {}),
      ...(strips.length ? { strips: stripsText(strips, sys) } : {}),
      notes: [...mixNotes(plan, d, r), ...baseNotes(plan, derived, r.id), ...(door ? [door] : [])],
      anchorText: group ? null : describeAnchor(lr.room, sys, islands),
      referenceWall: group ? Boolean(group.referenceWallId) : lr.room.shape?.referenceWall != null,
      grouped: Boolean(group),
      brief: r.id === s.activeRoomId ? briefFor(layout) : null,
      handMoved: handMoved && r.id === s.activeRoomId,
    });
  }
  return { rooms, projectName: s.projectName, isPlan: true };
}

export function useSheetRooms(): { rooms: SheetRoom[]; projectName: string; isPlan: boolean } {
  // Only what the sheet reads, so an unrelated store change (a hover, a
  // notice) does not re-measure every room.
  const system = useTileFlowStore((s) => s.system);
  const manualOffsets = useTileFlowStore((s) => s.manualOffsets);
  const lastBrief = useTileFlowStore((s) => s.lastBrief);
  const planSel = useTileFlowStore((s) => s.plan);
  const derivedSel = useTileFlowStore((s) => s.derived);
  const layout = useTileFlowStore((s) => s.layout);
  const room = useTileFlowStore((s) => s.room);
  const tileConfig = useTileFlowStore((s) => s.tileConfig);
  const alignment = useTileFlowStore((s) => s.alignment);
  const projectName = useTileFlowStore((s) => s.projectName);
  const roomLayouts = useTileFlowStore((s) => s.roomLayouts);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const strips = useTileFlowStore((s) => s.strips);
  const jointsOn = useJointPrefs((s) => s.joints);
  const exposure = useJointPrefs((s) => s.exposure);
  return useMemo(() => sheetRooms({ system, manualOffsets, lastBrief, plan: planSel, derived: derivedSel, layout, room, tileConfig, alignment, projectName, roomLayouts, activeRoomId, strips }, jointsOn, exposure), [system, manualOffsets, lastBrief, planSel, derivedSel, layout, room, tileConfig, alignment, projectName, roomLayouts, activeRoomId, strips, jointsOn, exposure]);
}

// ─── Drawing ──────────────────────────────────────────────────────────────────

/** The drawing's box in layout mm, and `k`, the printed mm of one of them; `fs` is its text size. */
function drawingScale(walls: Polygon, boxW: number, boxH: number) {
  const xs = walls.vertices.map((v) => v.x);
  const ys = walls.vertices.map((v) => v.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = maxX - minX, h = maxY - minY;
  const m = Math.max(w, h) * 0.1;
  const vbW = w + 2 * m, vbH = h + 2 * m;
  // Printed mm per layout mm — text is sized for the paper, not the room.
  const k = Math.min(boxW / vbW, boxH / vbH);
  const fs = 2.6 / k;
  return { minX, maxX, minY, maxY, w, h, m, vbW, vbH, k, fs };
}

function Drawing({ r, letters, system, boxW, boxH }: { r: SheetRoom; letters: SheetLetter[]; system: MeasurementSystem; boxW: number; boxH: number }) {
  const { minX, minY, maxY, w, h, m, vbW, vbH, k, fs } = drawingScale(r.walls, boxW, boxH);
  const hair = 0.15 / k;
  // 019 R4 — the finish look: tiles in their colour, grout between; labels haloed.
  const look = useSheetFinish(r.tileConfig, 'floor');

  // Wall lengths, outside each wall, kept upright.
  const walls = r.walls.vertices.map((a, i) => {
    const b = r.walls.vertices[(i + 1) % r.walls.vertices.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < fs * 4) return null;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
    if (pointInPolygon({ x: mid.x + n.x * fs * 0.5, y: mid.y + n.y * fs * 0.5 }, r.walls)) n = { x: -n.x, y: -n.y };
    let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (deg > 90) deg -= 180;
    if (deg <= -90) deg += 180;
    const at = { x: mid.x + n.x * fs * 1.3, y: mid.y + n.y * fs * 1.3 };
    return (
      <text
        key={i}
        x={at.x}
        y={at.y}
        fontSize={fs}
        textAnchor="middle"
        dominantBaseline="middle"
        transform={`rotate(${deg} ${at.x} ${at.y})`}
        fill="#44403c"
        stroke="#fff"
        strokeWidth={fs * 0.35}
        paintOrder="stroke"
      >
        {setOutLength(len, system)}
      </text>
    );
  });

  // Start lines with their distances to the walls (AC-2.3).
  const lines = r.setOut.lines.map((l, i) => {
    // Past the wall-length labels (at 1.3 fs), so a marker never sits on one.
    const ext = fs * 3;
    const from = { x: l.from.x - l.dir.x * ext, y: l.from.y - l.dir.y * ext };
    const to = { x: l.to.x + l.dir.x * ext, y: l.to.y + l.dir.y * ext };
    // Where along the line its dimension sits: A's near one end, B's near the
    // other, so the two never cross in the middle of the room.
    const t = i === 0 ? 0.12 : 0.88;
    const base = { x: l.from.x + (l.to.x - l.from.x) * t, y: l.from.y + (l.to.y - l.from.y) * t };
    const neg = { x: base.x - l.normal.x * l.toNeg, y: base.y - l.normal.y * l.toNeg };
    const pos = { x: base.x + l.normal.x * l.toPos, y: base.y + l.normal.y * l.toPos };
    const dimText = (p: Vec2, q: Vec2, mm: number, key: string) => {
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      let deg = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      if (deg <= -90) deg += 180;
      const off = { x: l.dir.x * fs * 0.8, y: l.dir.y * fs * 0.8 };
      return (
        <text
          key={key}
          x={mid.x + off.x}
          y={mid.y + off.y}
          fontSize={fs * 0.9}
          fontWeight={600}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#b91c1c"
          stroke="#fff"
          strokeWidth={fs * 0.25}
          paintOrder="stroke"
          transform={`rotate(${deg} ${mid.x + off.x} ${mid.y + off.y})`}
        >
          {setOutLength(mm, system)}
        </text>
      );
    };
    const tick = (p: Vec2, key: string) => (
      <line
        key={key}
        x1={p.x - l.dir.x * fs * 0.5}
        y1={p.y - l.dir.y * fs * 0.5}
        x2={p.x + l.dir.x * fs * 0.5}
        y2={p.y + l.dir.y * fs * 0.5}
        stroke="#b91c1c"
        strokeWidth={hair * 2}
      />
    );
    return (
      <g key={l.id}>
        {look && <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#fff" strokeWidth={hair * 8} />}
        <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#dc2626" strokeWidth={hair * 3} strokeDasharray={`${fs * 0.8} ${fs * 0.4}`} />
        <line x1={neg.x} y1={neg.y} x2={pos.x} y2={pos.y} stroke="#b91c1c" strokeWidth={hair * 1.5} />
        {tick(neg, 'tn')}
        {tick(pos, 'tp')}
        {l.toNeg > fs * 3 && dimText(base, neg, l.toNeg, 'dn')}
        {l.toPos > fs * 3 && dimText(base, pos, l.toPos, 'dp')}
        {[from, to].map((p, j) => (
          <g key={j}>
            <circle cx={p.x} cy={p.y} r={fs * 0.75} fill="#dc2626" />
            <text x={p.x} y={p.y} fontSize={fs} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#fff">
              {l.id}
            </text>
          </g>
        ))}
      </g>
    );
  });

  // Scale bar: 1 m / 3 ft, or half that for a small room.
  const big = Math.max(w, h) > 2500;
  const bar = system === 'metric' ? (big ? 1000 : 500) : big ? 914.4 : 304.8;
  const barLabel = system === 'metric' ? (big ? '1 m' : '50 cm') : big ? '3 ft' : '1 ft';
  const bx = minX - m * 0.6;
  const by = maxY + m * 0.75;

  const p = r.setOut.point;
  return (
    <svg
      viewBox={`${minX - m} ${minY - m} ${vbW} ${vbH}`}
      width={`${vbW * k}mm`}
      height={`${vbH * k}mm`}
      style={{ display: 'block', margin: '0 auto' }}
      aria-label={`${r.name} layout drawing`}
    >
      <defs>
        <pattern id={`hatch-${r.id}`} width={fs} height={fs} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={fs} stroke="#a8a29e" strokeWidth={hair * 2} />
        </pattern>
      </defs>
      <polygon points={polygonPoints(r.walls)} fill={look ? look.grout : '#fafaf9'} />
      {(r.cutLayout ?? r.layout).tiles.map((t) => {
        const polys = t.pieces?.length ? t.pieces : [t.clipped];
        return polys.map((poly, j) => (
          <polygon
            key={`${t.id}:${j}`}
            points={polygonPoints(poly)}
            fill={look ? sheetTileFill(look, t.variant) : t.variant === 1 ? (t.isFull ? '#a8a29e' : '#d6a26f') : t.isFull ? '#f5f5f4' : '#fde7c8'}
            // On paper a real joint is a fraction of a hairline; it is drawn as one, in the grout colour.
            stroke={look ? look.grout : '#a8a29e'}
            strokeWidth={hair * 2}
          />
        ));
      })}
      {/* 017 — the border, rug and frame where they lie */}
      {(r.layout.regions ?? []).flatMap((x) =>
        x.result.tiles.flatMap((t) =>
          (t.pieces?.length ? t.pieces : [t.clipped]).map((poly, j) => (
            <polygon key={`${x.id}:${t.id}:${j}`} points={polygonPoints(poly)} fill={t.variant === 1 ? '#c7c2ba' : t.isFull ? '#e7e5e4' : '#f6dfc0'} stroke="#a8a29e" strokeWidth={hair * 2} />
          ))
        )
      )}
      {r.room.shape?.holes.map((hole, i) => (
        <polygon key={`h${i}`} points={polygonPoints(hole)} fill={`url(#hatch-${r.id})`} stroke="#57534e" strokeWidth={hair * 4} />
      ))}
      <polygon points={polygonPoints(r.walls)} fill="none" stroke="#1c1917" strokeWidth={hair * 6} />
      {r.heat && <HeatSvg heat={r.heat} room={r.room} fs={fs} hair={hair} />}
      {(r.shower || r.joints) && <ShowerSvg shower={r.shower} joints={r.joints} fs={fs} hair={hair} system={system} />}
      {/* Cut letters, the drawer's and the tables' — 034: the border's, rug's and frame's too */}
      {letters.map((l) => (
        <g key={l.key}>
          {l.from && <line x1={l.from.x} y1={l.from.y} x2={l.at.x} y2={l.at.y} stroke="#7c2d12" strokeWidth={hair * 1.5} />}
          <text
            x={l.at.x}
            y={l.at.y}
            fontSize={l.size}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#7c2d12"
            {...(look || l.from ? { stroke: '#fff', paintOrder: 'stroke' as const, strokeWidth: l.size * 0.25 } : {})}
          >
            {l.label}
          </text>
        </g>
      ))}
      {lines}
      <g>
        {look && (
          // A white ground under the set-out mark, so it reads on any tile colour.
          <g stroke="#fff" strokeWidth={hair * 9} fill="none">
            <circle cx={p.x} cy={p.y} r={fs * 0.55} />
            <line x1={p.x - fs} y1={p.y} x2={p.x + fs} y2={p.y} />
            <line x1={p.x} y1={p.y - fs} x2={p.x} y2={p.y + fs} />
          </g>
        )}
        <circle cx={p.x} cy={p.y} r={fs * 0.55} fill="none" stroke="#1d4ed8" strokeWidth={hair * 4} />
        <line x1={p.x - fs} y1={p.y} x2={p.x + fs} y2={p.y} stroke="#1d4ed8" strokeWidth={hair * 3} />
        <line x1={p.x} y1={p.y - fs} x2={p.x} y2={p.y + fs} stroke="#1d4ed8" strokeWidth={hair * 3} />
      </g>
      {walls}
      <g>
        <rect x={bx} y={by - fs * 0.25} width={bar / 2} height={fs * 0.5} fill="#1c1917" />
        <rect x={bx + bar / 2} y={by - fs * 0.25} width={bar / 2} height={fs * 0.5} fill="#fff" stroke="#1c1917" strokeWidth={hair * 2} />
        <text x={bx + bar + fs * 0.6} y={by} fontSize={fs * 0.85} dominantBaseline="middle" fill="#44403c">
          {barLabel}
        </text>
      </g>
    </svg>
  );
}

// ─── Tables ───────────────────────────────────────────────────────────────────

export const th: React.CSSProperties = { textAlign: 'left', fontWeight: 600, color: '#78716c', fontSize: '6.5pt', textTransform: 'uppercase', letterSpacing: '0.04em', padding: '0.6mm 1mm' };
export const td: React.CSSProperties = { padding: '0.55mm 1mm', borderTop: '0.2mm solid #e7e5e4', fontSize: '8pt', verticalAlign: 'top' };
export const mono: React.CSSProperties = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' };
export const h3: React.CSSProperties = { fontSize: '8.5pt', fontWeight: 700, margin: '2.5mm 0 1mm' };

export function CutTable({ groups, system, tile }: { groups: CutList['groups']; system: MeasurementSystem; tile?: TileConfig }) {
  // 034 — a cut's colour, hand or size: which tile to take for it.
  const from = (g: CutList['groups'][number]) => (tile ? cutTileName(g, tile) : g.variant === undefined ? '' : COLOUR_NAMES[g.variant]);
  const coloured = groups.some((g) => from(g) !== '');
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}></th>
          {coloured && <th style={th}>{groups.some((g) => g.part !== undefined) ? 'Piece' : 'Colour'}</th>}
          <th style={th}>Size ({system === 'metric' ? 'mm' : 'in'})</th>
          <th style={th}>Cut</th>
          <th style={{ ...th, textAlign: 'right' }}>Pcs</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <tr key={g.label}>
            <td style={{ ...td, ...mono, fontWeight: 700, color: '#9a3412' }}>{g.label}</td>
            {coloured && <td style={td}>{from(g)}</td>}
            <td style={{ ...td, ...mono, whiteSpace: 'nowrap' }}>
              {cutLength(g.width, system)} × {cutLength(g.height, system)}
            </td>
            <td style={{ ...td, color: '#57534e' }}>{cutKindText(g, system)}</td>
            <td style={{ ...td, ...mono, textAlign: 'right' }}>{g.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <tr>
      <td style={{ ...td, color: '#78716c', width: '27mm' }}>{k}</td>
      <td style={td}>{v}</td>
    </tr>
  );
}

// ─── Pages ────────────────────────────────────────────────────────────────────

export function Header({ title, projectName, page }: { title: string; projectName: string; page: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', borderBottom: '0.4mm solid #1c1917', paddingBottom: '1.5mm', marginBottom: '3mm' }}>
      <div>
        <span style={{ fontSize: '13pt', fontWeight: 700 }}>{title}</span>
        <span style={{ fontSize: '9pt', color: '#78716c', marginLeft: '3mm' }}>{projectName}</span>
      </div>
      <div style={{ fontSize: '7.5pt', color: '#78716c' }}>
        {new Date().toLocaleDateString()} · TileFlow · {page}
      </div>
    </div>
  );
}

type RegionCutsOf = ReturnType<typeof floorCutLists>[number];

function RegionCuts({ x, groups, system }: { x: RegionCutsOf; groups: CutList['groups']; system: MeasurementSystem }) {
  return (
    <>
      <div style={h3}>
        {x.name} cuts <span style={{ fontWeight: 400, color: '#78716c' }}>· {x.pieces} pieces from {x.tiles} tiles</span>
      </div>
      {x.groups.length === 0 ? <p style={{ color: '#78716c' }}>No cuts.</p> : <CutTable groups={groups} system={system} tile={x.tileConfig} />}
    </>
  );
}

/** Region cut tables in columns, two to a page, each short enough for the page. */
function regionPages(lists: RegionCutsOf[]) {
  const rows = MORE_ROWS - 2; // its heading
  const columns = lists.flatMap((x) => {
    const out: { x: RegionCutsOf; groups: CutList['groups'] }[] = [];
    for (let i = 0; i === 0 || i < x.groups.length; i += rows) out.push({ x, groups: x.groups.slice(i, i + rows) });
    return out;
  });
  const pages: (typeof columns[number] | null)[][] = [];
  for (let i = 0; i < columns.length; i += 2) pages.push([columns[i], columns[i + 1] ?? null]);
  return pages;
}

/** 034 — each product's tiles placed and to order, side by side; the rows above add them up. */
function ProductTable({ products, sizeOf }: { products: ProductLine[]; sizeOf: (t: TileConfig) => string }) {
  const num: React.CSSProperties = { ...td, ...mono, textAlign: 'right' };
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="sheet-products">
      <thead>
        <tr>
          <th style={th}></th>
          <th style={th}>Tile</th>
          {['Placed', 'Overage', 'Order'].map((h) => <th key={h} style={{ ...th, textAlign: 'right' }}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {products.map((l) => (
          <tr key={l.id}>
            <td style={{ ...td, color: '#78716c', whiteSpace: 'nowrap' }}>{l.name}</td>
            <td style={{ ...td, whiteSpace: 'nowrap' }}>{sizeOf(l.tile)}</td>
            <td style={num}>{l.placed.reduce((a, n) => a + n, 0)}</td>
            <td style={num}>{l.pct} %</td>
            <td style={{ ...num, fontWeight: 700 }}>{l.joined ? `+${l.order}` : l.order}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RoomPage({
  r,
  system,
  paper,
  projectName,
  isPlan,
}: {
  r: SheetRoom;
  system: MeasurementSystem;
  paper: { w: number; h: number };
  projectName: string;
  isPlan: boolean;
}) {
  const tile = tileDisplay(system);
  const total = r.layout.fullTileCount + r.layout.cutTileCount;
  // 015 — this room's buffer (r.id is the plan room's, or the single room's key).
  const bufferPct = useBufferOf()('room', r.id, r.tileConfig.pattern);
  const colourOrders = colourOrdersOf(r.layout, bufferPct);
  const fieldOrder = colourOrders.reduce((s, n) => s + n, 0);
  // 017 — the border, rug and frame, each at its own overage; the order is every product's.
  const products = productLines(r.layout, r.tileConfig, bufferPct);
  const regionLines = products.slice(1);
  // 034 — placed counts what the order does: every product; each one's own figures follow.
  const placed = (l: LayoutResult[]) => { const full = l.reduce((a, x) => a + x.fullTileCount, 0), cut = l.reduce((a, x) => a + x.cutTileCount, 0); return `${full + cut} (${full} full, ${cut} cut)`; };
  const order = regionLines.reduce((s, l) => s + l.order, fieldOrder);
  // 035 — products on sheets: the job's sheets, with what this room uses of them.
  const sheets = useSheets(r.id);
  const tileKey = productKey(r.tileConfig);
  const perBox = sheets.boxes.order[tileKey];
  const multiSize = colourOrders.length > 1 && r.tileConfig.pattern !== 'checkerboard' && r.tileConfig.pattern !== 'chevron';
  const box = multiSize ? null : roomBoxes(products, perBox);
  // 041 — "Field" beside a border or rug, "Floor" beside a baseboard alone.
  const field = products[0].name;
  const baseNamed = r.baseNames ?? !r.room.shape;
  const baseList = useMemo(() => baseCutList(r.layout.base, system, baseNamed), [r.layout, system, baseNamed]);
  const sizeOf = (t: TileConfig) => (t.pattern === 'hexagon' ? `${formatWithUnit(t.width, tile)} hex` : `${formatWithUnit(Math.min(t.width, t.height), tile)} × ${formatWithUnit(Math.max(t.width, t.height), tile)}`);
  // 015 — attic stock is the project's: on a room page only for a single room (AC-2.3).
  // 029 — this room's thinset and grout; with other rooms or runs, the bags are on the last page.
  const { lines: materials, several } = useMaterialLines(r.id);
  const inTubes = useSealantCounted(r.id);
  const attic = atticLine(useOrderStore((s) => s.attic[tileKey]), sheets.boxes.attic[tileKey], colourOrders.length, r.tileConfig.pattern, sheets.settings[tileKey]?.pieces);
  const atticRow = isPlan ? null : attic;
  const reuse = r.layout.cutTileCount > 0 ? roomReuse(r.layout, r.tileConfig) : null;
  const hexagon = r.tileConfig.pattern === 'hexagon';
  const longTile = overOffsetWarning(r.tileConfig);
  const look = useSheetFinish(r.tileConfig, 'floor');
  // Rows that fit beside the drawing depend on what else is in the column —
  // colours, boxes, a warning, a long anchor, wrapped notch text — so the
  // column is measured and rows move to the continuation page until it fits.
  const sideRef = useRef<HTMLDivElement>(null);
  const [firstRows, setFirstRows] = useState(FIRST_PAGE_ROWS);
  // A new layout starts from the full budget again.
  const regionCuts = useMemo(() => floorCutLists(r.layout, system), [r.layout, system]);
  // 031 — what does not fit goes to a page of its own, never cut off: 1, the border's and
  // rug's cuts; 2, the shower's figures and the movement joints too; 3, the order (034).
  const [moved, setMoved] = useState<0 | 1 | 2 | 3>(0);
  const regionsBeside = moved === 0;
  useLayoutEffect(() => {
    setFirstRows(FIRST_PAGE_ROWS);
    setMoved(0);
  }, [r.layout]);
  useLayoutEffect(() => {
    const el = sideRef.current;
    if (!el || el.scrollHeight <= el.clientHeight + 1) return;
    if (moved === 0 && regionCuts.length > 0) setMoved(1);
    else if (firstRows > 0) setFirstRows((n) => n - 1);
    else if (moved < 2 && (r.shower || r.joints)) {
      setMoved(2);
      setFirstRows(FIRST_PAGE_ROWS);
    } else if (moved < 3) {
      setMoved(3);
      setFirstRows(FIRST_PAGE_ROWS);
    }
  });
  const first = r.cuts.groups.slice(0, firstRows);
  const rest = r.cuts.groups.slice(firstRows);
  const more: CutList['groups'][] = [];
  for (let i = 0; i < rest.length; i += MORE_ROWS * 2) more.push(rest.slice(i, i + MORE_ROWS * 2));

  const pattern = PATTERNS.find((p) => p.value === r.tileConfig.pattern)?.label ?? r.tileConfig.pattern;
  const alignment = ALIGNMENTS.find((a) => a.value === r.alignment)?.label ?? r.alignment;
  const from = r.grouped
    ? 'the pattern group (grout lines run on through the linked rooms)'
    : r.anchorText ??
      (r.alignment === 'optimize'
        ? r.referenceWall
          ? 'least-waste position, square to the reference wall'
          : 'least-waste position'
        : r.referenceWall
          ? 'the reference wall’s midpoint'
          : 'the room centre');
  const herring = r.setOut.lines.every((l) => !l.onJoint);
  const title = isPlan ? `Set-out sheet — ${r.name}` : 'Set-out sheet';
  const wallsFrom = { x: Math.min(...r.walls.vertices.map((v) => v.x)), y: Math.min(...r.walls.vertices.map((v) => v.y)) };
  const showerRows = (
    <ShowerRows shower={r.shower} curb={r.layout.curb} joints={r.joints} inTubes={inTubes} system={system} rect={r.wallNames ?? !r.room.shape} from={wallsFrom} Row={Row} h3={h3} />
  );
  const orderRows = (
    <>
      <div style={h3}>Order</div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          <Row k="Tiles placed" v={placed(products.map((l) => l.layout))} />
          <Row k="Order" v={<b>{order} tiles incl. {regionLines.length > 0 ? 'overage' : `${bufferPct} %`}</b>} />
          {regionLines.length > 0 && (
            <tr>
              <td colSpan={2} style={{ padding: 0 }}>
                <ProductTable products={products} sizeOf={sizeOf} />
              </td>
            </tr>
          )}
          {colourOrders.length > 1 && (
            <Row k={`${regionLines.length > 0 ? `${field} by` : 'By'} ${r.tileConfig.pattern === 'checkerboard' ? 'colour' : 'piece'}`} v={colourOrders.map((n, i) => `${lineName(r.tileConfig, i)} ${n}`).join(' · ')} />
          )}
          {/* 035 — in whole sheets, each product on them. */}
          {sheets.all && !regionLines.length
            ? sheetRows(sheets.lines).map((x) => <Row key={x.id} k={x.k} v={<><b>{x.buy}</b>{` (${x.more})`}</>} />)
            : products.flatMap((l) =>
                sheetRows(sheets.of(l.id === 'field' ? r.id : `${r.id}:${l.id}`), () => `${l.name} sheets`).map((x) => (
                  <Row key={`${l.id}|${x.id}`} k={x.k} v={<><b>{x.buy}</b>{` (${x.more})`}</>} />
                ))
              )}
          {box && <Row k="Boxes" v={<b>{`${box.boxes} × ${perBox} = ${box.tiles} tiles`}</b>} />}
          {atticRow && <Row k="Attic stock" v={`+${atticRow.text}`} />}
          {atticRow && atticRow.sheets !== null && sheets.all && !regionLines.length && (
            <Row k={sheets.lines.some((l) => l.others.length) ? 'To buy, whole job' : 'To buy'} v={<b>{toBuyText(sheets.lines, atticRow)}</b>} />
          )}
          {atticRow && atticRow.sheets === null && !sheets.of(r.id).length && atticRow.tiles !== null && (
            <Row k="To buy" v={<b>{`${order + atticRow.tiles} tiles${box && atticRow.boxes !== null ? ` · ${box.boxes + atticRow.boxes} boxes` : ''}`}</b>} />
          )}
          {materials.map((m, i) => (
            <Row key={`m${i}`} k={m.short} v={materialNeed(m, several)} />
          ))}
          {reuse && (
            <Row k={regionLines.length > 0 ? `${field} offcuts` : 'Offcuts'} v={`${reuseHeadline(reuse, total).replace('With offcut reuse: ', 'reused: ')} — not taken off the order`} />
          )}
        </tbody>
      </table>
    </>
  );
  const pageStyle: React.CSSProperties = { width: `${paper.w}mm`, height: `${paper.h}mm`, padding: `${PAD}mm`, boxSizing: 'border-box' };
  const bodyH = paper.h - 2 * PAD - 12 - 7;
  const drawW = paper.w - 2 * PAD - SIDE - 5;
  const { letters, left } = useMemo(() => {
    const { k, fs } = drawingScale(r.walls, drawW, bodyH);
    return sheetLetters(r.cuts.groups, regionCuts, r.layout.regions, 1.5 / k, fs * 1.1);
  }, [r, regionCuts, drawW, bodyH]);

  return (
    <>
      <section className="sheet-page" style={pageStyle}>
        <Header title={title} projectName={projectName} page={r.name} />
        <div style={{ display: 'flex', gap: '5mm', height: `${bodyH}mm` }}>
          <div style={{ width: `${drawW}mm`, display: 'flex', alignItems: 'center' }}>
            <Drawing r={r} letters={letters} system={system} boxW={drawW} boxH={bodyH} />
          </div>
          <div ref={sideRef} data-testid="sheet-side" style={{ width: `${SIDE}mm`, fontSize: '8pt', height: `${bodyH}mm`, overflow: 'hidden' }}>
            <div style={{ ...h3, marginTop: 0 }}>Layout</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                <Row k="Floor area" v={formatArea(r.layout.floorArea ?? r.layout.roomArea, system)} />
                <Row
                  k="Tile"
                  v={
                    hexagon
                      ? `${formatWithUnit(r.tileConfig.width, tile)} hexagon, across the flats`
                      : `${formatWithUnit(r.tileConfig.width, tile)} × ${formatWithUnit(r.tileConfig.height, tile)}`
                  }
                />
                <Row k="Grout" v={formatWithUnit(r.tileConfig.grout, groutDisplay(system))} />
                {look && <FinishRows f={look} checker={r.tileConfig.pattern === 'checkerboard'} Row={Row} />}
                <Row k="Pattern" v={pattern} />
                <Row k="Alignment" v={alignment} />
                <Row k="Set out from" v={from} />
                {r.strips && <Row k="Doorways" v={r.strips} />}
                {r.notes?.map((t) => <Row key={t} k="Note" v={<b style={{ color: '#b45309' }}>{t}</b>} />)}
                {longTile && (
                  <Row
                    k="Warning"
                    v={<b style={{ color: '#b91c1c' }}>½ offset on a tile over 18 in — ANSI A108.02 recommends at most 33 %; confirm with the maker and a mock-up.</b>}
                  />
                )}
              </tbody>
            </table>

            <div style={h3}>Start lines</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {r.setOut.lines.map((l) => (
                  <tr key={l.id}>
                    <td style={{ ...td, width: '6mm' }}>
                      <span style={{ display: 'inline-block', width: '4mm', height: '4mm', lineHeight: '4mm', borderRadius: '50%', background: '#dc2626', color: '#fff', textAlign: 'center', fontWeight: 700, fontSize: '7pt' }}>
                        {l.id}
                      </span>
                    </td>
                    <td style={td}>
                      <span style={mono}>{setOutLength(l.toNeg, system)}</span> from the {sideWord({ x: -l.normal.x, y: -l.normal.y })} wall ·{' '}
                      <span style={mono}>{setOutLength(l.toPos, system)}</span> from the {sideWord(l.normal)} wall
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ fontSize: '6.8pt', color: '#78716c', margin: '1mm 0 0' }}>
              {herring
                ? `${hexagon ? 'Hexagons have' : 'Herringbone has'} no straight joint: snap A and B through the set-out point (blue) and set the ${hexagon ? 'first tile' : 'weave'} out from it.`
                : 'Both lines are grout-joint centres. Snap A, square B to it, and lay out from where they cross.'}{' '}
              Measured to the {isPlan ? 'finish face of the wall' : 'wall'}, square to the line.
            </p>

            {moved < 3 && orderRows}

            {moved < 2 && showerRows}

            <div style={h3}>
              {regionLines.length > 0 ? `${field} cuts` : 'Cut list'} <span style={{ fontWeight: 400, color: '#78716c' }}>· {r.cuts.pieces} pieces from {r.cuts.tiles} tiles, to {r.cuts.precision}</span>
            </div>
            {r.cuts.shower && (r.cuts.shower.fold > 0 || r.cuts.shower.drain > 0) && (
              <p style={{ fontSize: '6.8pt', color: '#0369a1', margin: '0 0 1mm' }}>
                Includes {[r.cuts.shower.fold > 0 ? `${r.cuts.shower.fold} tiles cut along the slope lines` : '', r.cuts.shower.drain > 0 ? `${r.cuts.shower.drain} round the drain` : ''].filter(Boolean).join(' and ')} — a tile cut in two is still one tile to buy, so the order is unchanged.
              </p>
            )}
            {r.cuts.groups.length === 0 ? <p style={{ color: '#78716c' }}>No cuts — every tile is full.</p> : first.length > 0 && <CutTable groups={first} system={system} tile={r.tileConfig} />}
            {rest.length > 0 && <p style={{ fontSize: '7pt', color: '#78716c', margin: '1mm 0 0' }}>Continued on the next page ({rest.length} more sizes).</p>}
            {moved === 3 && <p style={{ fontSize: '7pt', color: '#78716c', margin: 0 }}>Order: on its own page.</p>}
            {r.heat && <p style={{ fontSize: '7pt', color: '#78716c', margin: 0 }}>Floor heating (orange on the drawing): on its own page.</p>}
            {baseList && <p style={{ fontSize: '7pt', color: '#78716c', margin: 0 }}>Tile baseboard: wall by wall on its own page.</p>}
            {/* 017 AC-4.3 — the border's, rug's and frame's cuts, labelled b1, r1, f1 */}
            {regionsBeside
              ? regionCuts.map((x) => <RegionCuts key={x.id} x={x} groups={x.groups} system={system} />)
              : regionCuts.length > 0 && <p style={{ fontSize: '7pt', color: '#78716c', margin: 0 }}>{regionCuts.map((x) => x.name).join(', ')} cuts: on their own page.</p>}
          </div>
        </div>
        <div style={{ fontSize: '6.8pt', color: '#78716c', marginTop: '2mm', display: 'flex', justifyContent: 'space-between' }}>
          <span>
            Every figure is from the layout engine. Check dimensions on site before cutting.
            {left.length > 0 && ` ${left.join(' and ')}: letters that would overlap are left out; Job mode shows every piece.`}
            {r.handMoved && <b style={{ color: '#b91c1c' }}> Tiles moved by hand on screen are not shown — this is the computed layout.</b>}
          </span>
          <span>Sizes along the tile’s width × height. Each cut uses a whole tile.</span>
        </div>
      </section>

      {moved === 3 && (
        <section className="sheet-page" style={pageStyle}>
          <Header title={`${title} — order`} projectName={projectName} page={r.name} />
          <div style={{ width: '60%' }}>{orderRows}</div>
        </section>
      )}

      {moved >= 2 && (r.shower || r.joints) && (
        <section className="sheet-page" style={pageStyle}>
          <Header title={`${title} — ${r.shower ? 'shower floor' : 'movement joints'}`} projectName={projectName} page={r.name} />
          <div style={{ width: '60%' }}>{showerRows}</div>
        </section>
      )}

      {/* 044 */}
      {r.heat && (
        <section className="sheet-page" style={pageStyle}>
          <Header title={`${title} — floor heating`} projectName={projectName} page={r.name} />
          <div style={{ width: '70%' }}><HeatRows heat={r.heat} room={r.room} from={wallsFrom} system={system} Row={Row} h3={h3} /></div>
        </section>
      )}

      {more.map((chunk, i) => (
        <section key={i} className="sheet-page" style={pageStyle}>
          <Header title={`${title} — cut list (continued)`} projectName={projectName} page={r.name} />
          <div style={{ display: 'flex', gap: '8mm' }}>
            <div style={{ flex: 1 }}>
              <CutTable groups={chunk.slice(0, MORE_ROWS)} system={system} tile={r.tileConfig} />
            </div>
            <div style={{ flex: 1 }}>{chunk.length > MORE_ROWS && <CutTable groups={chunk.slice(MORE_ROWS)} system={system} tile={r.tileConfig} />}</div>
          </div>
        </section>
      ))}

      {!regionsBeside &&
        regionPages(regionCuts).map((columns, i) => (
          <section key={`rc${i}`} className="sheet-page" style={pageStyle}>
            <Header title={`${title} — border and rug cuts`} projectName={projectName} page={r.name} />
            <div style={{ display: 'flex', gap: '8mm' }}>
              {columns.map((c, j) => (
                <div key={j} style={{ flex: 1 }}>{c && <RegionCuts x={c.x} groups={c.groups} system={system} />}</div>
              ))}
            </div>
          </section>
        ))}

      {baseList && (
        <BasePages list={baseList} line={products[products.length - 1]} walls={r.walls} holes={r.room.shape?.holes ?? []} names={baseNamed} system={system} paper={paper} title={title} projectName={projectName} page={r.name} />
      )}

      {r.brief && (
        <section className="sheet-page sheet-flow" style={{ ...pageStyle, minHeight: `${paper.h}mm` }}>
          <Header title={`${title} — installation brief`} projectName={projectName} page={r.name} />
          <div className="sheet-brief" style={{ columnCount: 2, columnGap: '8mm', fontSize: '8.5pt' }}>
            <Markdown source={r.brief} />
          </div>
        </section>
      )}
    </>
  );
}

/** 029 — the bags to buy, added up over every room and run and rounded once. */
function JobMaterials() {
  const { lines, surfaces } = useMaterialLines();
  if (lines.length === 0) return null;
  return (
    <>
      <div style={h3}>Thinset, grout and materials — for the whole job</div>
      <table style={{ width: '80%', borderCollapse: 'collapse' }} data-testid="sheet-job-materials">
        <tbody>
          {lines.map((m, i) => (
            <Row key={i} k={m.name} v={<><b>{`${m.qty} ${m.unit}`}</b>{` · needs ${m.need}, ${m.how}`}</>} />
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: '7pt', color: '#78716c' }}>
        For {[...new Set(surfaces.map((s) => s.name))].join(', ')}.{lines.some((m) => m.item === 'membrane') && ` ${WATERPROOF_NOTE}`}
      </p>
    </>
  );
}

/** A floor with wall runs has no project page: its bags are added up here. */
function JobMaterialsPage({ paper, projectName, isPlan }: { paper: { w: number; h: number }; projectName: string; isPlan: boolean }) {
  const stairs = useTileFlowStore((s) => s.stairs.length > 0);
  const { several, lines } = useMaterialLines();
  // 040 — a room's or run's own page has thinset and grout only; a plan's project page has the room for those alone.
  if (!lines.some((l) => l.item) && (isPlan || !several)) return null;
  return (
    <section className="sheet-page" style={{ width: `${paper.w}mm`, height: `${paper.h}mm`, padding: `${PAD}mm`, boxSizing: 'border-box' }}>
      <Header title="Job materials" projectName={projectName} page={several && !isPlan && !stairs ? 'Floor and walls' : 'Whole job'} />
      <JobMaterials />
    </section>
  );
}

function ProjectOrderPage({ paper, projectName, system }: { paper: { w: number; h: number }; projectName: string; system: MeasurementSystem }) {
  // 040 — with the job's other items the list has a page of its own (`JobMaterialsPage`).
  const ownPage = useMaterialLines().lines.some((l) => l.item);
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const roomLayouts = useTileFlowStore((s) => s.roomLayouts);
  const sheets = useSheets();
  const boxSizes = sheets.boxes.order;
  const wallRuns = useTileFlowStore((s) => s.wallRuns);
  const runLayouts = useTileFlowStore((s) => s.runLayouts);
  const stairs = useTileFlowStore((s) => s.stairs);
  const bufferOf = useBufferOf();
  const atticStock = useOrderStore((s) => s.attic);
  if (!plan) return null;
  const tile = tileDisplay(system);
  // 014 AC-6.4 — wall runs are rows of their own, boxed apart from the floor.
  const rows = [...tileTotals(plan, derived, roomLayouts, bufferOf), ...wallTotals(wallRuns, runLayouts, bufferOf), ...stairTotals(stairs, bufferOf)];
  const boxesOf = (walls: boolean) =>
    productBoxes(rows.filter((t) => Boolean(t.walls) === walls).map((t) => ({ tileConfig: t.tileConfig, orders: rowOrders(t) })), boxSizes).map((b) => ({ ...b, walls }));
  const boxes = [...boxesOf(false), ...boxesOf(true)];
  const attic = projectAttic(rows, sheets.boxes.attic, atticStock, sheets.settings);
  const size = (t: { width: number; height: number }) => `${formatWithUnit(t.width, tile)} × ${formatWithUnit(t.height, tile)}`;
  return (
    <section className="sheet-page" style={{ width: `${paper.w}mm`, height: `${paper.h}mm`, padding: `${PAD}mm`, boxSizing: 'border-box' }}>
      <Header title="Project order" projectName={projectName} page="All rooms" />
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}>Tile</th>
            <th style={th}>Pattern</th>
            <th style={th}>Rooms</th>
            <th style={{ ...th, textAlign: 'right' }}>Area</th>
            <th style={{ ...th, textAlign: 'right' }}>Placed</th>
            <th style={{ ...th, textAlign: 'right' }}>Cut</th>
            <th style={{ ...th, textAlign: 'right' }}>Overage</th>
            <th style={{ ...th, textAlign: 'right' }}>Order</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.key}>
              <td style={{ ...td, ...mono }}>{size(t.tileConfig)}</td>
              <td style={td}>{PATTERNS.find((p) => p.value === t.tileConfig.pattern)?.label ?? t.tileConfig.pattern}</td>
              <td style={td}>
                {t.rooms.join(', ')}
                {t.region && ` — ${t.region.toLowerCase()}`}
                {t.walls && ' (walls)'}
                {baseTilesIn(t) > 0 && ` · ${baseTilesIn(t)} of the order for baseboards`}
              </td>
              <td style={{ ...td, textAlign: 'right' }}>{formatArea(t.area, system)}</td>
              <td style={{ ...td, ...mono, textAlign: 'right' }}>{t.tiles}</td>
              <td style={{ ...td, ...mono, textAlign: 'right' }}>{t.cuts}</td>
              <td style={{ ...td, textAlign: 'right' }}>{bufferLabel(t.buffers)}</td>
              <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>
                {rowOrders(t).length > 1 ? rowOrders(t).map((n, i) => `${lineName(t.tileConfig, i)} ${n}`).join(' + ') : rowOrders(t)[0]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {sheets.lines.length > 0 && (
        <>
          <div style={h3}>By the sheet</div>
          <table style={{ width: '60%', borderCollapse: 'collapse' }} data-testid="sheet-project-sheets">
            <tbody>
              {sheets.lines.map((l) => (
                <Row
                  key={l.id}
                  k={size(l.tile) + (l.on === 'floor' ? '' : l.on === 'wall' ? ' (walls)' : ' (floor and walls)') + (l.colour && ` ${l.colour.toLowerCase()}`)}
                  v={<><b>{buyText(l)}</b>{` (order ${l.order} tiles)`}</>}
                />
              ))}
            </tbody>
          </table>
        </>
      )}
      {boxes.length > 0 && (
        <>
          <div style={h3}>By the box</div>
          <table style={{ width: '60%', borderCollapse: 'collapse' }}>
            <tbody>
              {boxes.map((b) => (
                <Row
                  key={`${b.key}|${b.colour ?? ''}|${b.walls}`}
                  k={size(b.tile) + (b.walls ? ' (walls)' : '') + (b.colour !== undefined ? ` ${COLOUR_NAMES[b.colour].toLowerCase()}` : '')}
                  v={<b>{`${b.boxes.boxes} boxes × ${b.perBox} = ${b.boxes.tiles} tiles (order ${b.order})`}</b>}
                />
              ))}
            </tbody>
          </table>
        </>
      )}
      {attic.length > 0 && (
        <>
          <div style={h3}>Attic stock — to leave with the owner</div>
          <table style={{ width: '60%', borderCollapse: 'collapse' }}>
            <tbody>
              {attic.map((a) => (
                <Row key={a.key} k={size(a.tile)} v={<b>{`+${a.text}`}</b>} />
              ))}
            </tbody>
          </table>
        </>
      )}
      {!ownPage && <JobMaterials />}
      <p style={{ fontSize: '7pt', color: '#78716c', marginTop: '4mm' }}>
        {boxes.length > 0
          ? 'Boxes are counted on the combined order of every room using that tile.'
          : sheets.lines.length > 0
          ? 'Sheets are counted once for every room and wall using that tile.'
          : 'Enter the pieces per box in the Tile step to order by the box.'}{' '}
        Each room’s set-out sheet has its own cut list.
      </p>
    </section>
  );
}

function SetOutSheetView({ onClose }: { onClose: () => void }) {
  const system = useTileFlowStore((s) => s.system) as MeasurementSystem;
  const { rooms: allRooms, projectName, isPlan } = useSheetRooms();
  // 029 R4 — a walls-only job prints no page for the floor nobody is tiling.
  const floorOff = useFloorLeftOut();
  const rooms = floorOff ? [] : allRooms;
  // 014 AC-6.3 — a page per wall run, after the floor's pages; 042 — then one per flight of stairs.
  const runs = useSheetRuns();
  const stairs = useTileFlowStore((s) => s.stairs);
  const nothing = rooms.length === 0 && runs.length === 0 && stairs.length === 0;
  const paper = PAPER[system];
  // 019 AC-4.1 — print the drawings as they will look; on when the canvas is in Finish.
  const [finishLook, setFinishLook] = useState(() => useTileFlowStore.getState().look === 'finish');

  // While the sheet is up, the app's single-key shortcuts must not fire
  // underneath it; Esc closes. Ctrl/⌘ combos (print, zoom) pass through.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="print-root fixed inset-0 z-[100] overflow-auto bg-[#3f3f46]" role="dialog" aria-label="Set-out sheet">
      <style>{`@page { size: ${paper.name}; margin: 0; }`}</style>
      <div className="print-chrome sticky top-0 z-10 flex items-center gap-3 bg-[#27272a] px-4 py-2 text-white shadow">
        <span className="text-[13px] font-semibold">Set-out sheet</span>
        <span className="text-[11px] text-white/55">
          {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}
          {runs.length > 0 && ` · ${runs.length} wall ${runs.length === 1 ? 'run' : 'runs'}`}
          {stairs.length > 0 && ` · ${stairs.length} ${stairs.length === 1 ? 'flight' : 'flights'} of stairs`} · {system === 'metric' ? 'A4' : 'US Letter'} landscape
        </span>
        <span className="ml-auto" />
        <CountFloor className="text-[12px] text-white/80" />
        <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-white/80" title="Tiles in their colour and the grout colour between them; cut letters and start lines stay on">
          <input type="checkbox" checked={finishLook} onChange={(e) => setFinishLook(e.target.checked)} data-testid="sheet-finish-look" />
          Finish look
        </label>
        <button
          onClick={() => window.print()}
          disabled={nothing}
          className="rounded-md bg-white px-3 py-1 text-[12px] font-semibold text-[#18181b] hover:bg-white/90 disabled:opacity-40"
        >
          Print / Save PDF
        </button>
        <button onClick={onClose} aria-label="Close set-out sheet" className="rounded px-2 text-[18px] text-white/60 hover:text-white">
          ×
        </button>
      </div>
      <SheetFinishContext.Provider value={finishLook}>
      <div className="sheet-stack flex flex-col items-center gap-6 p-6">
        {nothing ? (
          <p className="text-white/70">No tiled room to print yet.</p>
        ) : (
          <>
            {rooms.map((r) => (
              <React.Fragment key={r.id}>
                <RoomPage r={r} system={system} paper={paper} projectName={projectName} isPlan={isPlan} />
                <CurbPage room={r} system={system} paper={paper} projectName={projectName} />
              </React.Fragment>
            ))}
            {runs.map(({ run, layout }) => (
              <WallRunPage key={run.id} run={run} layout={layout} system={system} paper={paper} projectName={projectName} />
            ))}
            {stairs.map((f) => (
              <StairPage key={f.id} f={f} system={system} paper={paper} projectName={projectName} />
            ))}
            {isPlan && <ProjectOrderPage paper={paper} projectName={projectName} system={system} />}
            <JobMaterialsPage paper={paper} projectName={projectName} isPlan={isPlan} />
          </>
        )}
      </div>
      </SheetFinishContext.Provider>
    </div>,
    document.body
  );
}

/** 036 — on its own: if it fails, the app under it goes on. */
export default function SetOutSheet(props: { onClose: () => void }) {
  return (
    <PartBoundary what="The set-out sheet" onClose={props.onClose} overlay>
      <SetOutSheetView {...props} />
    </PartBoundary>
  );
}
