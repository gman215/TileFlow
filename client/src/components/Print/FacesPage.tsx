import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BenchCutList, BenchLayout, CapLayout, CurbLayout, CutGroup, WallRun } from '@tileflow/geometry';
import { curbFaces, cutKindText, cutLength, cutTileName, regionCutLists, type RegionCutList } from '../../hooks/useCutList';
import { finishKey, resolveFinish, type ResolvedFinish } from '../../utils/finish';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { formatArea, formatWithUnit, groutDisplay, tileDisplay, type MeasurementSystem } from '../../utils/measurements';
import { patternName, tileSize } from '../Proposal/format';
import { wallDisplay } from '../Controls/WallRunPanel';
import { benchFaces, benchTitle, capTitle } from '../Controls/RunStatsPanel';
import Unfolded, { benchNet, capNet, curbNet, type Net } from '../Unfolded';
import { Header, Row, h3, mono, PAD, SIDE, td, th, type SheetRoom } from './SetOutSheet';
import { useSheetFinish } from './sheetLook';

/** Rows beside the drawing, before the column is measured; then a column of a page of their own. */
const ROWS = 30;
const MORE = 26;

/** 039 — the bench top's slope, and the curb's: said where they are drawn, set out and tiled. */
export const BENCH_SLOPE = 'Slope the top toward the drain, about 1/4 in per ft (2 %), so no water stands on it (ANSI A108.01, 3.8.2: seats, thresholds and ledges slope to the drain). The slope is not in these sizes.';
export const CURB_SLOPE = 'Slope the top into the shower: about 1/8 in from outside to inside on a 5 in curb (3 mm on 125 mm; ANSI A108.01, 3.8.2, as the CTEF explains it). The slope is not in these sizes.';

type Group = Pick<CutGroup, 'width' | 'height' | 'kind' | 'notch' | 'count' | 'variant'> & { label: string; where: string; colour: string; /** 042 — on one step, and how many have it */ each?: number; times?: number };
interface Props {
  title: string;
  /** Under the page's name in the header */
  page: string;
  heading: string;
  rows: [string, React.ReactNode][];
  net: Net;
  look: ResolvedFinish | null;
  /** 042 — one for each of the net's faces, where they differ */
  looks?: ResolvedFinish[];
  /** 042 — a picture over the net */
  above?: React.ReactNode;
  pieces: number;
  groups: Group[];
  foot: string;
  system: MeasurementSystem;
  paper: { w: number; h: number };
  projectName: string;
  testid: string;
}

/** One bench or curb folded out flat, every cut lettered, beside its sizes and its cut list. */
export function FacesPage({ title, page, heading, rows: facts, net, look, looks, above, pieces, groups, foot, system, paper, projectName, testid }: Props) {
  const side = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(ROWS);
  useLayoutEffect(() => setRows(ROWS), [groups]);
  useLayoutEffect(() => {
    const el = side.current;
    if (el && rows > 0 && el.scrollHeight > el.clientHeight + 1) setRows((n) => n - 1);
  });
  const rest = groups.slice(rows);
  const more: Group[][] = [];
  for (let i = 0; i < rest.length; i += MORE * 2) more.push(rest.slice(i, i + MORE * 2));
  const style: React.CSSProperties = { width: `${paper.w}mm`, height: `${paper.h}mm`, padding: `${PAD}mm`, boxSizing: 'border-box' };
  const bodyH = paper.h - 2 * PAD - 12 - 9;
  const drawW = paper.w - 2 * PAD - SIDE - 5;
  const aboveH = above ? bodyH * 0.42 : 0;
  return (
    <>
      <section className="sheet-page" style={style} data-testid={testid}>
        <Header title={title} projectName={projectName} page={page} />
        <div style={{ display: 'flex', gap: '5mm', height: `${bodyH}mm` }}>
          <div style={{ width: `${drawW}mm`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            {above && <div style={{ width: '100%', height: `${aboveH - 3}mm`, marginBottom: '3mm' }}>{above}</div>}
            <Unfolded net={net} look={look} looks={looks} box={{ w: drawW, h: bodyH - aboveH }} label={`${heading} folded out flat`} />
          </div>
          <div ref={side} style={{ width: `${SIDE}mm`, fontSize: '8pt', height: `${bodyH}mm`, overflow: 'hidden' }}>
            <div style={{ ...h3, marginTop: 0 }}>{heading}</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {facts.map(([k, v]) => (
                  <Row key={k} k={k} v={v} />
                ))}
              </tbody>
            </table>
            <div style={h3}>
              Cut list <span style={{ fontWeight: 400, color: '#78716c' }}>· {pieces} {pieces === 1 ? 'piece' : 'pieces'}</span>
            </div>
            {groups.length === 0 ? <p style={{ color: '#78716c' }}>No cuts — every tile is full.</p> : rows > 0 && <Cuts groups={groups.slice(0, rows)} system={system} />}
            {rest.length > 0 && <p style={{ fontSize: '7pt', color: '#78716c', margin: '1mm 0 0' }}>Continued on the next page ({rest.length} more sizes).</p>}
          </div>
        </div>
        <div style={{ fontSize: '6.8pt', color: '#78716c', marginTop: '2mm' }}>{foot}</div>
      </section>
      {more.map((chunk, i) => (
        <section key={i} className="sheet-page" style={style}>
          <Header title={`${title} — cut list (continued)`} projectName={projectName} page={page} />
          <div style={{ display: 'flex', gap: '8mm', fontSize: '8pt' }}>
            {[chunk.slice(0, MORE), chunk.slice(MORE)].map((c, k) => (
              <div key={k} style={{ flex: 1 }}>{c.length > 0 && <Cuts groups={c} system={system} />}</div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Cuts({ groups, system }: { groups: Group[]; system: MeasurementSystem }) {
  const coloured = groups.some((g) => g.colour !== '');
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}></th>
          <th style={th}>Where</th>
          {coloured && <th style={th}>Piece</th>}
          <th style={th}>Size ({system === 'metric' ? 'mm' : 'in'})</th>
          <th style={th}>Cut</th>
          <th style={{ ...th, textAlign: 'right' }}>Pcs</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <tr key={g.label}>
            <td style={{ ...td, ...mono, fontWeight: 700, color: '#9a3412' }}>{g.label}</td>
            <td style={td}>{g.where}</td>
            {coloured && <td style={td}>{g.colour}</td>}
            <td style={{ ...td, ...mono, whiteSpace: 'nowrap' }}>
              {cutLength(g.width, system)} × {cutLength(g.height, system)}
            </td>
            <td style={{ ...td, color: '#57534e' }}>{cutKindText(g, system)}</td>
            <td style={{ ...td, ...mono, textAlign: 'right', whiteSpace: 'nowrap' }}>{g.times && g.times > 1 ? `${g.each} × ${g.times} = ${g.count}` : g.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function BenchPage({ run, bench: b, cuts, look: runLook, system, paper, projectName }: { run: WallRun; bench: BenchLayout; cuts: BenchCutList; look: ResolvedFinish | null; system: MeasurementSystem; paper: { w: number; h: number }; projectName: string }) {
  const finishes = useTileFlowStore((s) => s.finishes);
  const look = useMemo(() => (runLook && b.ownTile ? resolveFinish(finishes, finishKey(b.tileConfig, 'wall')) : runLook), [runLook, b, finishes]);
  const f = (mm: number) => formatWithUnit(mm, wallDisplay(system));
  // Two benches in one tile share a list and its letters; each page shows its own bench's.
  const groups = useMemo(
    () =>
      cuts.groups.flatMap((g) => {
        const pieces = g.pieces.filter((p) => p.panelId === b.panelId);
        if (!pieces.length) return [];
        return [{ ...g, pieces, count: pieces.length, where: benchFaces(run, { pieces }).replace(/^Wall \d+: /, ''), colour: cutTileName(g, b.tileConfig) }];
      }),
    [cuts, run, b]
  );
  const mine = { ...cuts, panelIds: [b.panelId], ownTile: false };
  const t = b.total;
  return (
    <FacesPage
      testid="bench-page"
      title={`${benchTitle(run, mine, system)} — ${run.name}`}
      page={`${run.name} (bench)`}
      heading="The bench"
      rows={[
        ['Size', `${f(b.box.width)} wide × ${f(b.box.height)} high × ${f(b.depth)} deep`],
        ['Place', place(run, b, f)],
        ['Top', b.slab ? `a ${f(b.slab)} slab, not tiled: its front face starts under it` : 'tiled'],
        ['Tile', `${tileSize(b.tileConfig, system)}${b.ownTile ? '' : ' (the walls’ tile)'}`],
        ['Grout', formatWithUnit(b.tileConfig.grout, groutDisplay(system))],
        ['Pattern', patternName(b.tileConfig.pattern)],
        ['Set out', b.ownTile ? 'centred, full courses from the front’s top edge down' : 'joints carry on from the wall'],
        ['Tiled area', formatArea(t.roomArea, system)],
        ['Tiles', `${t.fullTileCount + t.cutTileCount} (${t.fullTileCount} full, ${t.cutTileCount} cut)`],
      ]}
      net={benchNet(b, cuts, f)}
      look={look}
      pieces={groups.reduce((a, g) => a + g.count, 0)}
      groups={groups}
      foot={`The bench folded out flat round its front, as you face it; heavy outlines are its edges. ${BENCH_SLOPE}`}
      system={system}
      paper={paper}
      projectName={projectName}
    />
  );
}

/** 043 — a half wall's cap from above, every cut lettered. */
export function CapPage({ run, cap: c, cuts, look: runLook, system, paper, projectName }: { run: WallRun; cap: CapLayout; cuts: BenchCutList; look: ResolvedFinish | null; system: MeasurementSystem; paper: { w: number; h: number }; projectName: string }) {
  const finishes = useTileFlowStore((s) => s.finishes);
  const look = useMemo(() => (runLook && c.ownTile ? resolveFinish(finishes, finishKey(c.tileConfig, 'wall')) : runLook), [runLook, c, finishes]);
  const f = (mm: number) => formatWithUnit(mm, wallDisplay(system));
  const groups = useMemo(
    () =>
      cuts.groups.flatMap((g) => {
        const pieces = g.pieces.filter((p) => p.panelId === c.panelId);
        return pieces.length ? [{ ...g, pieces, count: pieces.length, where: 'cap', colour: cutTileName(g, c.tileConfig) }] : [];
      }),
    [cuts, c]
  );
  const tiles = c.total.fullTileCount + c.total.cutTileCount;
  const pieces = c.total.fullTileCount + c.pieces;
  return (
    <FacesPage
      testid="cap-page"
      title={`${capTitle(run, { ...cuts, panelIds: [c.panelId], ownTile: false }, system)} — ${run.name}`}
      page={`${run.name} (cap)`}
      heading="The cap"
      rows={[
        ['Size', `${f(c.width)} long × ${f(c.depth)} deep`],
        ...(c.x > 0 ? [['Starts', `${f(c.x)} from the wall’s left end, past the cap before it`] as [string, React.ReactNode]] : []),
        ['Edges to finish', c.trim > 0 ? `${f(c.trim)}, besides the front edge` : 'the front edge only'],
        ['Tile', `${tileSize(c.tileConfig, system)}${c.ownTile ? '' : ' (the walls’ tile)'}`],
        ['Grout', formatWithUnit(c.tileConfig.grout, groutDisplay(system))],
        ['Tiled area', formatArea(c.total.roomArea, system)],
        ['Tiles', `${tiles}${pieces !== tiles ? ` in ${pieces} pieces: strips share a tile` : ''}`],
      ]}
      net={capNet(c, cuts, f)}
      look={look}
      pieces={c.pieces}
      groups={groups}
      foot="The cap seen from above, its front edge at the bottom: whole tile edges at the front, cuts at the back. In a shower, slope it toward the drain so no water stands on it (ANSI A108.01, 3.8.2). The slope is not in these sizes."
      system={system}
      paper={paper}
      projectName={projectName}
    />
  );
}

function place(run: WallRun, b: BenchLayout, f: (mm: number) => string): string {
  const p = run.panels.find((x) => x.id === b.panelId)!;
  const right = p.width - b.box.x - b.box.width;
  if (b.box.x < 0.5 && right < 0.5) return 'the whole width of the wall';
  if (b.box.x < 0.5) return 'against the wall’s left end';
  if (right < 0.5) return 'against the wall’s right end';
  return `${f(b.box.x)} from the wall’s left end, ${f(right)} from its right`;
}

export function CurbPage({ room, system, paper, projectName }: { room: SheetRoom; system: MeasurementSystem; paper: { w: number; h: number }; projectName: string }) {
  const curb = room.layout.curb;
  return curb ? <Curb curb={curb} room={room} system={system} paper={paper} projectName={projectName} /> : null;
}

function Curb({ curb: c, room, system, paper, projectName }: { curb: CurbLayout; room: SheetRoom; system: MeasurementSystem; paper: { w: number; h: number }; projectName: string }) {
  const look = useSheetFinish(c.tileConfig, 'floor');
  const f = (mm: number) => formatWithUnit(mm, tileDisplay(system));
  const cuts = useMemo(() => regionCutLists(room.layout, system).find((x) => x.id === 'curb') as RegionCutList, [room, system]);
  const groups = useMemo(() => {
    const where = curbFaces(c);
    return cuts.groups.map((g) => ({ ...g, where: where(g), colour: cutTileName(g, c.tileConfig) }));
  }, [cuts, c]);
  const tiles = c.result.fullTileCount + c.result.cutTileCount;
  const pieces = c.result.fullTileCount + c.pieces;
  const own = room.room.curbTile?.tile;
  return (
    <FacesPage
      testid="curb-page"
      title={`Curb — ${room.name}`}
      page={`${room.name} (curb)`}
      heading="The curb"
      rows={[
        ['Size', `${formatWithUnit(c.length, wallDisplay(system))} long × ${f(c.height)} high × ${f(c.width)} wide`],
        ['Height', 'above the finished floor, taken the same on both sides'],
        ['Tile', `${tileSize(c.tileConfig, system)}${own ? '' : ' (the floor’s tile)'}`],
        ['Grout', formatWithUnit(c.tileConfig.grout, groutDisplay(system))],
        ['Pattern', patternName(c.tileConfig.pattern)],
        ['Set out', 'centred along its length'],
        ['Tiled area', formatArea(c.result.roomArea, system)],
        ['Tiles', `${tiles}${pieces !== tiles ? ` in ${pieces} pieces: strips share a tile` : ''}`],
      ]}
      net={curbNet(c, cuts, f)}
      look={look}
      pieces={c.pieces}
      groups={groups}
      foot={`The curb folded out flat, seen from inside the shower: the outside face, the top, the inside face. Heavy outlines are its edges. ${CURB_SLOPE}`}
      system={system}
      paper={paper}
      projectName={projectName}
    />
  );
}
