import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NicheCutGroup, NicheCutList, NicheFace, NicheLayout, WallRun } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { cutKindText, cutLength } from '../../hooks/useCutList';
import { COLOUR_NAMES } from '../../utils/order';
import { finishKey, resolveFinish, type ResolvedFinish } from '../../utils/finish';
import { formatArea, formatWithUnit, groutDisplay, type MeasurementSystem } from '../../utils/measurements';
import { patternName, tileSize } from '../Proposal/format';
import { wallDisplay } from '../Controls/WallRunPanel';
import { FACE_NAMES, nicheFaces, nicheTitle } from '../Controls/RunStatsPanel';
import { Header, Row, h3, mono, PAD, SIDE, td, th } from './SetOutSheet';
import { sheetTileFill } from './sheetLook';

/** Rows beside the drawing, before the column is measured; then a column of a page of their own. */
const ROWS = 30;
const MORE = 26;

/** A niche's look on paper: its own tile's, or the run's; null when the sheet prints cuts. */
export function useNicheLook(n: Pick<NicheLayout, 'ownTile' | 'tileConfig'>, look: ResolvedFinish | null): ResolvedFinish | null {
  const finishes = useTileFlowStore((s) => s.finishes);
  return useMemo(() => (look && n.ownTile ? resolveFinish(finishes, finishKey(n.tileConfig, 'wall')) : look), [look, n, finishes]);
}

/** 032 — one niche folded out flat, every cut lettered, beside its cut list. */
export default function NichePage({
  run,
  niche,
  cuts,
  look: runLook,
  system,
  paper,
  projectName,
}: {
  run: WallRun;
  niche: NicheLayout;
  cuts: NicheCutList;
  look: ResolvedFinish | null;
  system: MeasurementSystem;
  paper: { w: number; h: number };
  projectName: string;
}) {
  const look = useNicheLook(niche, runLook);
  const f = (mm: number) => formatWithUnit(mm, wallDisplay(system));
  const side = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(ROWS);
  useLayoutEffect(() => setRows(ROWS), [niche]);
  useLayoutEffect(() => {
    const el = side.current;
    if (el && rows > 0 && el.scrollHeight > el.clientHeight + 1) setRows((n) => n - 1);
  });
  const rest = cuts.groups.slice(rows);
  const more: NicheCutGroup[][] = [];
  for (let i = 0; i < rest.length; i += MORE * 2) more.push(rest.slice(i, i + MORE * 2));

  const page: React.CSSProperties = { width: `${paper.w}mm`, height: `${paper.h}mm`, padding: `${PAD}mm`, boxSizing: 'border-box' };
  const bodyH = paper.h - 2 * PAD - 12 - 7;
  const drawW = paper.w - 2 * PAD - SIDE - 5;
  const title = `${nicheTitle(run, { ...cuts, ownTile: false }, system)} — ${run.name}`;
  const { total } = niche;
  const laid = total.fullTileCount + total.cutTileCount;
  const pieces = total.fullTileCount + niche.pieces;
  return (
    <>
      <section className="sheet-page" style={page} data-testid="niche-page">
        <Header title={title} projectName={projectName} page={`${run.name} (niche)`} />
        <div style={{ display: 'flex', gap: '5mm', height: `${bodyH}mm` }}>
          <div style={{ width: `${drawW}mm`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Unfolded niche={niche} cuts={cuts} look={look} boxW={drawW} boxH={bodyH} fmt={f} />
          </div>
          <div ref={side} style={{ width: `${SIDE}mm`, fontSize: '8pt', height: `${bodyH}mm`, overflow: 'hidden' }}>
            <div style={{ ...h3, marginTop: 0 }}>Inside the niche</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                <Row k="Opening" v={`${f(niche.box.width)} × ${f(niche.box.height)}, ${f(niche.depth)} deep`} />
                <Row k="Tile" v={`${tileSize(niche.tileConfig, system)}${niche.ownTile ? '' : ' (the walls’ tile)'}`} />
                <Row k="Grout" v={formatWithUnit(niche.tileConfig.grout, groutDisplay(system))} />
                <Row k="Pattern" v={patternName(niche.tileConfig.pattern)} />
                <Row k="Set out" v={niche.ownTile ? 'centred on the back' : 'joints carry on from the wall'} />
                <Row k="Tiled area" v={formatArea(total.roomArea, system)} />
                <Row k="Tiles" v={`${laid}${pieces !== laid ? ` in ${pieces} pieces: strips share a tile` : ''}`} />
                {niche.issues.map((m) => (
                  <Row key={m} k="Note" v={m} />
                ))}
              </tbody>
            </table>
            <div style={h3}>
              Cut list <span style={{ fontWeight: 400, color: '#78716c' }}>· {niche.pieces} pieces</span>
            </div>
            {cuts.groups.length === 0 ? <p style={{ color: '#78716c' }}>No cuts — every tile is full.</p> : rows > 0 && <NicheCuts groups={cuts.groups.slice(0, rows)} system={system} />}
            {rest.length > 0 && <p style={{ fontSize: '7pt', color: '#78716c', margin: '1mm 0 0' }}>Continued on the next page ({rest.length} more sizes).</p>}
          </div>
        </div>
        <div style={{ fontSize: '6.8pt', color: '#78716c', marginTop: '2mm' }}>
          The niche folded out flat round its back, as you face it; heavy outlines are its edges. Slope the sill and shelves so water runs off toward the drain; the slope is not in these sizes.
        </div>
      </section>
      {more.map((chunk, i) => (
        <section key={i} className="sheet-page" style={page}>
          <Header title={`${title} — cut list (continued)`} projectName={projectName} page={`${run.name} (niche)`} />
          <div style={{ display: 'flex', gap: '8mm', fontSize: '8pt' }}>
            {[chunk.slice(0, MORE), chunk.slice(MORE)].map((c, k) => (
              <div key={k} style={{ flex: 1 }}>
                {c.length > 0 && <NicheCuts groups={c} system={system} />}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function NicheCuts({ groups, system }: { groups: NicheCutGroup[]; system: MeasurementSystem }) {
  const coloured = groups.some((g) => g.variant !== undefined);
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}></th>
          <th style={th}>Where</th>
          {coloured && <th style={th}>Colour</th>}
          <th style={th}>Size ({system === 'metric' ? 'mm' : 'in'})</th>
          <th style={th}>Cut</th>
          <th style={{ ...th, textAlign: 'right' }}>Pcs</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <tr key={g.label}>
            <td style={{ ...td, ...mono, fontWeight: 700, color: '#9a3412' }}>{g.label}</td>
            <td style={td}>{nicheFaces(g)}</td>
            {coloured && <td style={td}>{g.variant === undefined ? '' : COLOUR_NAMES[g.variant]}</td>}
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

/**
 * Where each face goes on the flat drawing: the cross round the back, then
 * each shelf's top, edge and underside in one strip to its right. The origin
 * is the opening's top left corner.
 */
function unfold(n: NicheLayout): { at: Map<string, { x: number; y: number }>; width: number; bottom: number } {
  const D = n.depth;
  const { x: bx, y: by, width: W, height: H } = n.box;
  const gap = Math.max(W, H) * 0.12 + 20;
  const at = new Map<string, { x: number; y: number }>();
  let bottom = H + D;
  for (const f of n.faces) {
    const x = f.at.x - bx;
    const y = f.at.y - by;
    if (f.kind === 'back' || f.kind === 'sill' || f.kind === 'right') at.set(f.id, { x, y });
    else if (f.kind === 'left') at.set(f.id, { x: -D, y });
    else if (f.kind === 'top') at.set(f.id, { x, y: -D });
    else {
      // Shelves: the highest at the top.
      const t = n.shelves[f.index].thickness;
      const y0 = -D + (n.shelves.length - 1 - f.index) * (2 * D + t + gap);
      at.set(f.id, { x: W + D + gap, y: y0 + (f.kind === 'shelf-top' ? 0 : f.kind === 'shelf-front' ? D : D + t) });
      bottom = Math.max(bottom, y0 + 2 * D + t);
    }
  }
  return { at, width: W + D + (n.shelves.length ? gap + W : 0), bottom };
}

function Unfolded({ niche: n, cuts, look, boxW, boxH, fmt }: { niche: NicheLayout; cuts: NicheCutList; look: ResolvedFinish | null; boxW: number; boxH: number; fmt: (mm: number) => string }) {
  const { at, width, bottom } = useMemo(() => unfold(n), [n]);
  const D = n.depth;
  const span = Math.max(width + D, bottom + D);
  const fs = span / 45;
  const m = fs * 3;
  const vbW = width + D + 2 * m;
  const vbH = bottom + D + 2 * m;
  const k = Math.min(boxW / vbW, boxH / vbH);
  const hair = fs / 12;
  const name = (f: NicheFace) => {
    const s = FACE_NAMES[f.kind];
    return s[0].toUpperCase() + s.slice(1) + (f.kind.startsWith('shelf') && n.shelves.length > 1 ? ` ${f.index + 1}` : '');
  };
  return (
    <svg viewBox={`${-D - m} ${-D - m} ${vbW} ${vbH}`} width={`${vbW * k}mm`} height={`${vbH * k}mm`} aria-label="The niche folded out flat">
      {n.faces.map((f) => {
        const o = at.get(f.id)!;
        return (
          <g key={f.id} transform={`translate(${o.x} ${o.y})`}>
            <rect width={f.width} height={f.height} fill={look ? look.grout : '#fafaf9'} />
            {f.result.tiles.flatMap((t) =>
              (t.pieces?.length ? t.pieces : [t.clipped]).map((p, j) => (
                <polygon
                  key={`${t.id}:${j}`}
                  points={p.vertices.map((v) => `${v.x},${v.y}`).join(' ')}
                  fill={look ? sheetTileFill(look, t.variant) : t.variant === 1 ? (t.isFull ? '#a8a29e' : '#d6a26f') : t.isFull ? '#f5f5f4' : '#fde7c8'}
                  stroke={look ? look.grout : '#a8a29e'}
                  strokeWidth={hair}
                />
              ))
            )}
            <rect width={f.width} height={f.height} fill="none" stroke="#1c1917" strokeWidth={hair * 3} />
          </g>
        );
      })}
      {cuts.groups.flatMap((g) =>
        g.pieces.map((p) => {
          const o = at.get(p.faceId)!;
          const size = Math.min(p.labelSize * 0.6, fs);
          return (
            <text key={`${p.faceId}:${p.tileId}:${p.piece}`} x={o.x + p.labelAt.x} y={o.y + p.labelAt.y} fontSize={size} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#7c2d12" {...(look ? { stroke: '#fff', strokeWidth: size * 0.25, paintOrder: 'stroke' as const } : {})}>
              {g.label}
            </text>
          );
        })
      )}
      {/* Names outside the cross; a shelf's beside its strip. The back's spaces need none. */}
      {n.faces
        .filter((f) => f.kind !== 'back' && !((f.kind === 'left' || f.kind === 'right') && f.index > 0))
        .map((f) => {
          const o = at.get(f.id)!;
          const shelf = f.kind.startsWith('shelf');
          if (shelf && f.kind !== 'shelf-top') return null;
          const x = o.x + f.width / 2;
          const y = f.kind === 'sill' ? o.y + f.height + fs * 1.3 : f.kind === 'left' || f.kind === 'right' ? n.box.height + fs * 1.3 : o.y - fs * 0.7;
          return (
            <text key={`n${f.id}`} x={x} y={y} fontSize={fs * 0.9} textAnchor="middle" fill="#44403c">
              {shelf ? `Shelf${n.shelves.length > 1 ? ` ${f.index + 1}` : ''}: top, edge, underside` : name(f)}
              {f.kind === 'top' && ` · ${fmt(n.box.width)} wide`}
            </text>
          );
        })}
    </svg>
  );
}
