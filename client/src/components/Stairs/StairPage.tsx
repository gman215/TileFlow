import React, { useMemo } from 'react';
import type { StairFlight } from '@tileflow/geometry';
import { useRunBuffer } from '../../hooks/useOrder';
import { useSheets } from '../../hooks/useSheets';
import { cutTileName } from '../../hooks/useCutList';
import { stairLayout, trimOf } from '../../store/stairs';
import { boxesForOrders } from '../../utils/boxes';
import { formatArea, formatWaste, formatWithUnit, groutDisplay, type MeasurementSystem } from '../../utils/measurements';
import { rowText } from '../../utils/sheets';
import { stairLines } from '../../utils/stairOrder';
import { FACE_NAME, faceText, noteText, stairCount, stairFeet, stairLength, stairWaste } from '../../utils/stairText';
import { patternName, tileSize } from '../Proposal/format';
import { FacesPage } from '../Print/FacesPage';
import { useSheetFinish } from '../Print/sheetLook';
import { stairCutList, stairNet, stairProfile } from './stairNet';
import { edgeText, offcutText, stairOrder } from './stairOrders';

/** 042 — a flight's page of the set-out sheet: from the side, one step unfolded, its sizes, the order and the cuts. */
export default function StairPage({ f, system, paper, projectName }: { f: StairFlight; system: MeasurementSystem; paper: { w: number; h: number }; projectName: string }) {
  const l = stairLayout(f);
  const mm = (x: number) => stairLength(x, system);
  const look = useSheetFinish(f.tileConfig, f.treads ? 'floor' : 'wall');
  const ownLook = useSheetFinish(f.riserTile ?? f.tileConfig, f.riserTile || !f.treads ? 'wall' : 'floor');
  const { pct } = useRunBuffer(f.id, f.tileConfig.pattern);
  const sheets = useSheets(f.id);
  const cuts = useMemo(() => stairCutList(l, system), [l, system]);
  const groups = useMemo(() => cuts.map((g) => ({ ...g, where: FACE_NAME[g.face], colour: cutTileName(g, g.tileConfig) })), [cuts]);
  const { first, orders, order, names, other } = stairOrder(stairLines(f, pct));
  const box = orders.length > 1 && first.tile.pattern !== 'checkerboard' ? null : boxesForOrders(orders, sheets.boxes.order[first.key]);
  const otherBox = other && (other.orders.length === 1 || other.tile.pattern === 'checkerboard') ? boxesForOrders(other.orders, sheets.boxes.order[other.key]) : null;
  const boxes = (b: typeof box) => (b ? ` · ${b.boxes} ${b.boxes === 1 ? 'box' : 'boxes'}` : '');
  const tile = (t: StairFlight['tileConfig']) => `${tileSize(t, system)}, ${patternName(t.pattern).toLowerCase()}, ${formatWithUnit(t.grout, groutDisplay(system))} joint`;
  const start = l.faces[0];
  const rows: [string, React.ReactNode][] = [
    ['Steps', stairCount(l) + (f.top === 'floor' ? ': the top step is the upper floor' : ': the top step is tiled too')],
    ['One step', `${mm(f.rise)} up, ${mm(f.run)} on, ${mm(f.nosing)} overhang`],
    ...(f.firstRise !== undefined ? [['Bottom riser', mm(f.firstRise)] as [string, string]] : []),
    ['In all', `${mm(l.total)} up, ${mm(f.width)} wide`],
    ...l.faces.map((x): [string, string] => [FACE_NAME[x.id], faceText(x, system).replace(/^[^·]+· /, '')]),
    [other ? 'Tread tile' : 'Tile', tile(first.tile)],
    ...(other ? [['Riser tile', tile(other.tile)] as [string, string]] : []),
    ['Set out', `${start.on === 'tile' ? 'a tile' : 'a joint'} ${f.shift ? `${mm(Math.abs(f.shift))} ${f.shift < 0 ? 'left' : 'right'} of` : 'on'} the middle; tile’s own edge at the nose`],
    ['Tiled area', formatArea((l.tread?.roomArea ?? 0) + (l.riser?.roomArea ?? 0), system)],
    [other ? 'Order, treads' : 'Order', <b>{`${orders.length > 1 ? orders.map((n, i) => `${names[i] ?? ''} ${n}`).join(' + ') : order} tiles incl. ${first.pct} %${boxes(box)}`}</b>],
    ...(other ? [['Order, risers', <b>{`${other.order} tiles incl. ${other.pct} %${boxes(otherBox)}`}</b>] as [string, React.ReactNode]] : []),
    ...sheets.lines.map((x): [string, React.ReactNode] => ['Sheets', <><b>{rowText(x).buy}</b> ({rowText(x).more})</>]),
    ['Waste', formatWaste(stairWaste(f, l))],
    [edgeText(f), stairFeet(f.edge === 'trim' ? trimOf(f) : l.fronts.length + l.openSides, system)],
  ];
  const reuse = offcutText(l);
  return (
    <FacesPage
      testid="stair-page"
      title={f.name}
      page={f.name}
      heading="The flight"
      rows={rows}
      net={stairNet(l, cuts, system)}
      look={look}
      looks={look && ownLook ? l.faces.map((x) => (x.kind === 'tread' ? look : ownLook)) : undefined}
      above={<SideView f={f} />}
      pieces={groups.reduce((a, g) => a + g.count, 0)}
      groups={groups}
      foot={`One step folded out flat: the tread with its nose at the bottom, the riser under it. ${reuse ? `${reuse} ` : ''}${l.notes.map((x) => noteText(x, system)).join(' ')}${l.notes.length ? ' ' : ''}Finished sizes; measure every step before cutting. Building rules and slip resistance are not checked.`}
      system={system}
      paper={paper}
      projectName={projectName}
    />
  );
}

function SideView({ f }: { f: StairFlight }) {
  const p = stairProfile(f, stairLayout(f));
  const pad = p.width * 0.04;
  const y = (v: number) => p.height - v;
  const bar = (r: { x: number; y: number; w: number; h: number }, key: string, on: boolean) => <rect key={key} x={r.x} y={y(r.y + r.h)} width={r.w} height={r.h} fill={on ? '#9a3412' : '#a8a29e'} />;
  return (
    <svg viewBox={`${-pad} ${-pad} ${p.width + 2 * pad} ${p.height + 2 * pad}`} style={{ width: '100%', height: '100%' }} preserveAspectRatio="xMidYMid meet" role="img" aria-label="The flight from the side">
      <polygon points={p.body.map((v) => `${v.x},${y(Math.max(0, v.y))}`).join(' ')} fill="#e7e5e4" />
      <line x1={-pad} x2={p.width} y1={y(0)} y2={y(0)} stroke="#57534e" strokeWidth={p.width / 300} />
      {p.risers.map((r, i) => bar(r, `r${i}`, f.faces))}
      {p.treads.map((r, i) => bar(r, `t${i}`, f.treads))}
      {p.upper && bar(p.upper, 'up', false)}
    </svg>
  );
}
