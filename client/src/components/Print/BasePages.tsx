import React from 'react';
import type { Polygon } from '@tileflow/geometry';
import { baseRows, baseSourceText, baseSummary, type BaseCutList, type BaseRow } from '../../utils/baseboard';
import { formatWithUnit, tileDisplay, type MeasurementSystem } from '../../utils/measurements';
import type { ProductLine } from '../../utils/order';
import type { WallNames } from '../../utils/shower';
import { CutTable, h3, Header, MORE_ROWS, PAD, Row } from './SetOutSheet';

/** Left column and gap, mm */
const LEFT = 80;
const GAP = 6;
/** Cut rows under the key plan; the rest go to a page of their own */
const FIRST_CUTS = 9;
/** What a line of a wall's block takes, mm, and the characters in one: both on the safe side */
const HEAD = 5, STRIP = 7, LINE = 4, BETWEEN = 3.5, MM_PER_CHAR = 1.75;

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const pts = (p: Polygon) => p.vertices.map((v) => `${v.x},${v.y}`).join(' ');

/** The room small, with a number at each wall of the list. */
function KeyPlan({ walls, holes, rows, w, h }: { walls: Polygon; holes: Polygon[]; rows: BaseRow[]; w: number; h: number }) {
  const xs = walls.vertices.map((v) => v.x), ys = walls.vertices.map((v) => v.y);
  const minX = Math.min(...xs), minY = Math.min(...ys), W = Math.max(...xs) - minX, H = Math.max(...ys) - minY;
  // Room for a number outside each wall, 5 mm on paper.
  const k = Math.min((w - 12) / W, (h - 12) / H);
  const m = 6 / k;
  const r = 2.1 / k;
  return (
    <svg viewBox={`${minX - m} ${minY - m} ${W + 2 * m} ${H + 2 * m}`} width={`${(W + 2 * m) * k}mm`} height={`${(H + 2 * m) * k}mm`} style={{ display: 'block', margin: '0 auto' }} aria-label="Baseboard walls by number">
      <polygon points={pts(walls)} fill="#fafaf9" stroke="#a8a29e" strokeWidth={0.2 / k} />
      {holes.map((o, i) => <polygon key={i} points={pts(o)} fill="#e7e5e4" stroke="#a8a29e" strokeWidth={0.2 / k} />)}
      {rows.map(({ n, wall }) => {
        const { a, b, length } = wall;
        const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
        // Away from the floor: a wall runs left to right as you face it.
        const at = { x: (a.x + b.x) / 2 + u.y * m * 0.55, y: (a.y + b.y) / 2 - u.x * m * 0.55 };
        return (
          <g key={n}>
            {wall.runs.map((p, i) => {
              const s = Math.max(0, p.from), e = Math.min(length, p.to);
              return <line key={i} x1={a.x + u.x * s} y1={a.y + u.y * s} x2={a.x + u.x * e} y2={a.y + u.y * e} stroke="#9a3412" strokeWidth={0.9 / k} />;
            })}
            <circle cx={at.x} cy={at.y} r={r} fill={wall.runs.length ? '#1c1917' : '#a8a29e'} />
            <text x={at.x} y={at.y} fontSize={r * 1.25} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#fff">{n}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** A wall's baseboard as you face it, to scale: every piece with its letter. */
function Strip({ row, k }: { row: BaseRow; k: number }) {
  const { length } = row.wall;
  const over = 1 / k; // a mitre's long point stands past the corner
  const H = 5 / k;
  return (
    <svg viewBox={`${-over} 0 ${length + 2 * over} ${H}`} width={`${(length + 2 * over) * k}mm`} height="5mm" style={{ display: 'block' }} aria-label={`${row.name}, piece by piece`}>
      <line x1={0} y1={H * 0.96} x2={length} y2={H * 0.96} stroke="#a8a29e" strokeWidth={0.2 / k} strokeDasharray={`${1 / k} ${0.8 / k}`} />
      {row.parts.flatMap((part, i) =>
        part.pieces.map((p, j) => {
          const wide = (p.to - p.from) * k;
          const size = Math.min(2.6, (wide * 1.5) / Math.max(1, p.label.length));
          return (
            <g key={`${i}:${j}`}>
              <rect x={p.from} y={H * 0.06} width={p.to - p.from} height={H * 0.88} fill={p.full ? '#f5f5f4' : '#fde7c8'} stroke="#78716c" strokeWidth={0.2 / k} />
              {p.label && size >= 1.3 && (
                <text x={(p.from + p.to) / 2} y={H / 2} fontSize={size / k} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#7c2d12">{p.label}</text>
              )}
            </g>
          );
        })
      )}
    </svg>
  );
}

const partText = (p: BaseRow['parts'][number]) => (p.at ? `${capital(p.at)}: ${p.text}` : p.text);

function WallBlock({ row, k }: { row: BaseRow; k: number }) {
  return (
    <div data-testid="sheet-base-wall" style={{ marginBottom: `${BETWEEN}mm` }}>
      <div style={{ fontSize: '8.5pt', lineHeight: '4.4mm' }}>
        <b>{row.n} · {capital(row.name)}</b>
        <span style={{ color: '#57534e' }}>
          {' '}· {row.length} long{row.wall.runs.length > 0 && <> · <b>{row.run}</b> of baseboard</>} · {row.note}
        </span>
      </div>
      {row.wall.runs.length > 0 && <Strip row={row} k={k} />}
      {row.parts.map((p, i) => <div key={i} style={{ fontSize: '7.5pt', lineHeight: '3.7mm', color: '#1c1917', marginTop: i ? 0 : '0.6mm' }}>{partText(p)}</div>)}
    </div>
  );
}

const linesOf = (chars: number, width: number) => Math.max(1, Math.ceil((chars * MM_PER_CHAR) / width));
/** What a wall's block takes at most, mm. */
export function blockHeight(row: BaseRow, width: number): number {
  const head = linesOf(`${row.name}${row.length}${row.run}${row.note}`.length + 40, width);
  return head * HEAD + (row.wall.runs.length ? STRIP : 0) + row.parts.reduce((a, p) => a + LINE * linesOf(partText(p).length, width), 0) + BETWEEN;
}

/** The walls in pages: the first beside the key plan, the others over the whole width. */
export function wallPages(rows: BaseRow[], first: number, full: number, height: number): BaseRow[][] {
  const pages: BaseRow[][] = [[]];
  let used = 0;
  for (const row of rows) {
    const need = blockHeight(row, pages.length === 1 ? first : full);
    if (used + need > height && pages[pages.length - 1].length) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(row);
    used += need;
  }
  return pages;
}

/** 041 — a room's tile baseboard: which wall is which, every wall's pieces left to right, and the cuts. */
export default function BasePages({ list, line, walls, holes, names, system, paper, title, projectName, page }: {
  list: BaseCutList;
  /** Its line of the room's products */
  line: ProductLine;
  walls: Polygon;
  holes: Polygon[];
  names: WallNames;
  system: MeasurementSystem;
  paper: { w: number; h: number };
  title: string;
  projectName: string;
  page: string;
}) {
  const rows = baseRows(list, system, names);
  const tile = tileDisplay(system);
  const width = paper.w - 2 * PAD;
  const height = paper.h - 2 * PAD - 12 - 7;
  const firstWidth = width - LEFT - GAP;
  const k = (firstWidth - 2) / Math.max(...rows.map((r) => r.wall.length));
  const pages = wallPages(rows, firstWidth, width, height);
  const rest = list.groups.slice(FIRST_CUTS);
  const more: (typeof rest)[] = [];
  for (let i = 0; i < rest.length; i += MORE_ROWS * 2) more.push(rest.slice(i, i + MORE_ROWS * 2));
  const { base } = list;
  const style: React.CSSProperties = { width: `${paper.w}mm`, height: `${paper.h}mm`, padding: `${PAD}mm`, boxSizing: 'border-box' };
  const note = <p style={{ fontSize: '6.8pt', color: '#78716c', margin: '1mm 0 0' }}>Lengths are along the wall, left to right as you face it; a mitred piece to its long point. Leave the joint at the floor and in inside corners for sealant.</p>;
  return (
    <>
      {pages.map((some, i) => (
        <section key={i} className="sheet-page" style={style} data-testid="sheet-base">
          <Header title={`${title} — tile baseboard${i ? ' (continued)' : ''}`} projectName={projectName} page={page} />
          <div style={{ display: 'flex', gap: `${GAP}mm`, height: `${height}mm` }}>
            {i === 0 && (
              <div data-testid="sheet-base-side" style={{ width: `${LEFT}mm`, flexShrink: 0, fontSize: '8pt' }}>
                <KeyPlan walls={walls} holes={holes} rows={rows} w={LEFT} h={56} />
                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '2mm' }}>
                  <tbody>
                    <Row k="Baseboard" v={baseSummary(list, system)} />
                    <Row k="Height" v={formatWithUnit(base.piece.height, tile)} />
                    <Row k="From" v={baseSourceText(base)} />
                    <Row k={line.joined ? 'Adds' : 'Order'} v={<b>{line.joined ? `${line.order} tiles to the floor’s order` : `${line.order} tiles incl. ${line.pct} %`}</b>} />
                  </tbody>
                </table>
                <div style={h3}>
                  Baseboard cuts <span style={{ fontWeight: 400, color: '#78716c' }}>· {list.pieces} pieces, to {list.precision}</span>
                </div>
                {list.groups.length ? <CutTable groups={list.groups.slice(0, FIRST_CUTS)} system={system} /> : <p style={{ color: '#78716c' }}>No cuts.</p>}
                {rest.length > 0 && <p style={{ fontSize: '7pt', color: '#78716c', margin: '1mm 0 0' }}>{rest.length} more sizes on their own page.</p>}
                {note}
              </div>
            )}
            <div data-testid="sheet-base-walls" style={{ flex: 1, minWidth: 0 }}>
              {some.map((row) => <WallBlock key={row.n} row={row} k={k} />)}
            </div>
          </div>
        </section>
      ))}
      {more.map((chunk, i) => (
        <section key={`c${i}`} className="sheet-page" style={style} data-testid="sheet-base">
          <Header title={`${title} — baseboard cuts (continued)`} projectName={projectName} page={page} />
          <div style={{ display: 'flex', gap: '8mm' }}>
            <div style={{ flex: 1 }}><CutTable groups={chunk.slice(0, MORE_ROWS)} system={system} /></div>
            <div style={{ flex: 1 }}>{chunk.length > MORE_ROWS && <CutTable groups={chunk.slice(MORE_ROWS)} system={system} />}</div>
          </div>
        </section>
      ))}
    </>
  );
}
