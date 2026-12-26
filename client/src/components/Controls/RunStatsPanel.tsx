import React, { useMemo, useState } from 'react';
import type { BenchCutGroup, BenchCutList, BenchFaceKind, NicheCutGroup, NicheCutList, NicheFaceKind, RunLayout, WallRun } from '@tileflow/geometry';
import { runCutList, type RunCutList } from '@tileflow/geometry';
import { runWhyLine } from '../../utils/runCheck';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useResolvedActiveRun } from '../../store/tileTarget';
import { lineName, COLOUR_NAMES } from '../../utils/order';
import { benchEdges, capEdges, nicheEdges, runLines, type RunLine } from '../../utils/runOrder';
import { runEdges } from '../Proposal/capture';
import { tileSize } from '../Proposal/format';
import { useRunBuffer } from '../../hooks/useOrder';
import { useOrderStore } from '../../store/orderStore';
import BufferControl from './BufferControl';
import { runReuse, reuseHeadline, reuseRule } from '../../utils/reuse';
import { formatArea, formatWaste, formatWithUnit, type MeasurementSystem } from '../../utils/measurements';
import { boxesForOrders, productKey } from '../../utils/boxes';
import { useSheets } from '../../hooks/useSheets';
import { buyLabel, rowText, type SheetLine } from '../../utils/sheets';
import { cutStepMM, cutLength, cutKindText, CUT_KIND_LABEL } from '../../hooks/useCutList';
import { downloadCsv, fileSlug } from '../../utils/csv';
import { CARD_STYLE } from './StatsPanel';
import { CARD_FIT, CollapseButton, StatsLine, useStatsCollapsed } from './statsCard';
import { wallDisplay } from './WallRunPanel';
import SetOutSheet from '../Print/SetOutSheet';
import JobMode from '../Job/JobMode';
import RunBriefButton from '../AI/RunBriefButton';

/** A run's cut list in the user's precision (014 AC-6.2). */
export function buildRunCutList(layout: RunLayout, run: WallRun, system: MeasurementSystem): RunCutList {
  return runCutList(layout, run.tileConfig, cutStepMM(system));
}

/** "Wall 1, Wall 3" — which walls a cut group's pieces are on. */
export function panelNames(run: WallRun, ids: string[]): string {
  const n = [...new Set(ids)].map((id) => run.panels.findIndex((p) => p.id === id) + 1).filter((i) => i > 0).sort((a, b) => a - b);
  return n.map((i) => `Wall ${i}`).join(', ');
}

export const FACE_NAMES: Record<NicheFaceKind, string> = {
  back: 'back',
  left: 'left side',
  right: 'right side',
  sill: 'sill',
  top: 'top',
  'shelf-top': 'shelf top',
  'shelf-under': 'under the shelf',
  'shelf-front': 'shelf edge',
};
/** 032 — "left side, right side": where in the niche a cut goes. */
export const nicheFaces = (g: Pick<NicheCutGroup, 'pieces'>): string => [...new Set(g.pieces.map((p) => FACE_NAMES[p.face]))].join(', ');

/** 032 — "Niche on wall 2", and its tile when it is not the run's. */
export const nicheTitle = (run: WallRun, n: Pick<NicheCutList, 'panelId' | 'ownTile' | 'tileConfig'>, system: MeasurementSystem): string =>
  `Niche on ${panelNames(run, [n.panelId]).toLowerCase()}${n.ownTile ? ` · ${tileSize(n.tileConfig, system)}` : ''}`;

export const BENCH_FACES: Record<BenchFaceKind, string> = { top: 'top', front: 'front', left: 'left end', right: 'right end' };
/** 039 — "Wall 2: top, front": where on the benches a cut goes. */
export const benchFaces = (run: WallRun, g: Pick<BenchCutGroup, 'pieces'>): string =>
  run.panels
    .filter((p) => g.pieces.some((x) => x.panelId === p.id))
    .map((p) => `${panelNames(run, [p.id])}: ${(Object.keys(BENCH_FACES) as BenchFaceKind[]).filter((f) => g.pieces.some((x) => x.panelId === p.id && x.faceId === f)).map((f) => BENCH_FACES[f]).join(', ')}`)
    .join('; ');
/** 039 — "Bench on wall 2", and its tile when it is not the run's. */
export const benchTitle = (run: WallRun, n: Pick<BenchCutList, 'panelIds' | 'ownTile' | 'tileConfig'>, system: MeasurementSystem): string =>
  `${n.panelIds.length > 1 ? 'Benches' : 'Bench'} on ${panelNames(run, n.panelIds).toLowerCase()}${n.ownTile ? ` · ${tileSize(n.tileConfig, system)}` : ''}`;

/** 039 — "Wall 2: 60 in wide, 18 in high, 15 in deep, top and front tiled: 9 full, 6 cut, 13.8 ft²." One for each bench. */
export function benchTexts(run: Pick<WallRun, 'panels'>, layout: RunLayout, system: MeasurementSystem): string[] {
  const f = (mm: number) => formatWithUnit(mm, wallDisplay(system));
  return (layout.benches ?? []).map((b) => {
    const faces = b.faces.map((x) => BENCH_FACES[x.id]);
    const list = faces.length > 1 ? `${faces.slice(0, -1).join(', ')} and ${faces[faces.length - 1]}` : faces[0];
    return `Wall ${run.panels.findIndex((p) => p.id === b.panelId) + 1}: ${f(b.box.width)} wide, ${f(b.box.height)} high, ${f(b.depth)} deep${b.slab ? `, a ${f(b.slab)} slab on top` : ''}; ${list} tiled: ${b.total.fullTileCount} full, ${b.total.cutTileCount} cut, ${formatArea(b.total.roomArea, system)}.`;
  });
}

/** 043 — "Cap on wall 1", and its tile when it is not the run's. */
export const capTitle = (run: WallRun, n: Pick<BenchCutList, 'panelIds' | 'ownTile' | 'tileConfig'>, system: MeasurementSystem): string =>
  `Cap on ${panelNames(run, n.panelIds).toLowerCase()}${n.ownTile ? ` · ${tileSize(n.tileConfig, system)}` : ''}`;

/** 043 — "Wall 1: 60 in long, 5 in deep; 3 tiles in 5 pieces, 2.1 ft²." One for each cap. */
export function capTexts(run: Pick<WallRun, 'panels'>, layout: RunLayout, system: MeasurementSystem): string[] {
  const f = (mm: number) => formatWithUnit(mm, wallDisplay(system));
  return (layout.caps ?? []).map((c) => {
    const tiles = c.total.fullTileCount + c.total.cutTileCount;
    const pieces = c.total.fullTileCount + c.pieces;
    return `Wall ${run.panels.findIndex((p) => p.id === c.panelId) + 1}: ${f(c.width)} long, ${f(c.depth)} deep; ${tiles} ${tiles === 1 ? 'tile' : 'tiles'}${pieces !== tiles ? ` in ${pieces} pieces` : ''}, ${formatArea(c.total.roomArea, system)}.`;
  });
}

/** 027's trim length for the run, with the niches' and benches' edges beside it: they may be in the niche's own price. */
export function trimText(run: WallRun, layout: RunLayout, system: MeasurementSystem): string {
  const f = (mm: number) => formatWithUnit(mm, system === 'imperial' ? { unit: 'feet', imperialFormat: 'feet-inches' } : { unit: 'm', imperialFormat: 'decimal' });
  const niche = nicheEdges(layout);
  const bench = benchEdges(layout);
  const cap = capEdges(layout);
  return `${f(runEdges(run).trimMm)}${niche ? `, niche ${f(niche)}` : ''}${bench ? `, bench ${f(bench)}` : ''}${cap ? `, cap ${f(cap)}` : ''}`;
}

/** "12 tiles in 21 pieces, 10.2 ft²" for the insides laid in a run. */
export function insideText(layout: RunLayout, system: MeasurementSystem): string | null {
  const n = layout.interiors ?? [];
  if (!n.length) return null;
  const tiles = n.reduce((a, x) => a + x.total.fullTileCount + x.total.cutTileCount, 0);
  const pieces = n.reduce((a, x) => a + x.total.fullTileCount + x.pieces, 0);
  return `${tiles} tiles${pieces !== tiles ? ` in ${pieces} pieces` : ''}, ${formatArea(n.reduce((a, x) => a + x.total.roomArea, 0), system)}`;
}

/** 038 — "Bottom edge 48 in up, 38 in above the ledger; top edge 51 in. The course below is full." */
export function bandText(layout: RunLayout, system: MeasurementSystem): string {
  const b = layout.band!;
  const f = (mm: number) => formatWithUnit(mm, wallDisplay(system));
  const from = layout.ledger ? b.bottom - layout.ledger.height : 0;
  const ledger = Math.abs(from) < 0.05 ? (layout.ledger ? ', on the ledger' : '') : `, ${f(Math.abs(from))} ${from > 0 ? 'above' : 'below'} the ledger`;
  const under = !b.below ? '' : b.below.height > b.below.whole - 0.05 ? ' The course below it is full.' : ` The course below it is cut to ${f(b.below.height)}.`;
  return `Bottom edge ${f(b.bottom)} up${ledger}; top edge ${f(b.bottom + b.height)}.${under}`;
}

/** "Niche: 176 of 2 in × 2 in, incl. 10 % · 2 boxes" — a niche's own tile, or the band's, bought apart. */
export function otherOrderText(l: RunLine, perBox: number | undefined, system: MeasurementSystem, sheets: SheetLine[] = []): string {
  // 035 — on sheets: the job's, with what this uses of them.
  if (sheets.length) return `${sheets.map((x) => `${x.colour && `${x.colour} `}${rowText(x).buy}`).join(', ')}, ${tileSize(l.tile, system)} (${sheets.map((x) => rowText(x).more).join('; ')})`;
  const box = l.orders.length > 1 && l.tile.pattern !== 'checkerboard' ? null : boxesForOrders(l.orders, perBox);
  return `${l.order} of ${tileSize(l.tile, system)}, incl. ${l.pct} %${box ? ` · ${box.boxes} ${box.boxes === 1 ? 'box' : 'boxes'}` : ''}`;
}

/**
 * The open run's figures (014 AC-6.1), where the floor's stats card sits: the
 * order with the same buffer resolver and box rounding (`utils/order`, `utils/boxes`) as
 * a floor, waste, smallest cut, and the run's cut list and sheet.
 */
export default function RunStatsPanel() {
  const resolved = useResolvedActiveRun();
  const run = resolved?.run;
  const layout = useTileFlowStore((s) => (run ? s.runLayouts[run.id] : undefined));
  const system = useTileFlowStore((s) => s.system);
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const sheets = useSheets(run?.id ?? '');
  const boxSizes = sheets.boxes.order;
  const perBox = run ? boxSizes[productKey(run.tileConfig)] : undefined;
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  // 015 — the run's buffer: its override, or its pattern's default.
  const buffer = useRunBuffer(run?.id, run?.tileConfig.pattern);
  const setRunBuffer = useOrderStore((s) => s.setRunBuffer);
  const [job, setJob] = useState(false);
  const [collapsed, toggle] = useStatsCollapsed();
  // 025 AC-3.3 — why the waste, in one line, from the engine's reading of the run.
  const why = useMemo(() => (run ? runWhyLine(run, layout, system) : null), [run, layout, system]);
  if (!run) return null;

  const total = layout?.total;
  const button = 'rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-medium text-white/85 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 coarse:min-h-12 coarse:px-3 coarse:text-[13px]';
  const overlays = (
    <>
      {drawer && layout && <RunCutListPanel run={run} layout={layout} onClose={() => setDrawer(false)} />}
      {sheet && <SetOutSheet onClose={() => setSheet(false)} />}
      {job && <JobMode scope="run" onClose={() => setJob(false)} />}
    </>
  );
  if (!total) {
    return (
      <>
        <div className="absolute bottom-3 left-3 z-10 rounded-xl px-4 py-3 text-xs text-white/70" style={CARD_STYLE}>
          {isComputing ? 'Laying the walls…' : 'No layout yet.'}
        </div>
        {overlays}
      </>
    );
  }
  // 032 — the run's tile, niche insides in it; then any other tile the niches have, and the band's (038).
  const [line, ...others] = runLines(run, layout!, buffer.pct);
  const { orders: colourOrders, order } = line;
  const box = boxesForOrders(colourOrders, perBox);
  const waste = total.wastePercentage;
  const wallSheets = sheets.of(run.id);
  const wasteColor = waste > 10 ? '#F87171' : '#4ADE80';
  const buy = wallSheets.length ? wallSheets.reduce((a, l) => a + l.sheets, 0) : order;

  if (collapsed) {
    return (
      <>
        <StatsLine onOpen={toggle} waste={formatWaste(waste)} wasteColor={wasteColor}>
          <span className="font-mono font-medium">{buy}</span> {wallSheets.length > 0 && (buy === 1 ? 'sheet ' : 'sheets ')}to buy
          {others.length > 0 && <span className="text-white/60"> + {others.map((l) => l.name.toLowerCase()).join(', ')}</span>}
        </StatsLine>
        {overlays}
      </>
    );
  }

  return (
    <>
      <div className={`absolute bottom-3 left-3 z-10 rounded-xl p-4 pr-9 text-white coarse:pr-12 sun-stats-card ${CARD_FIT}`} style={CARD_STYLE} data-testid="run-stats">
        <CollapseButton onClick={toggle} />
        <div className="flex gap-8 pr-5 coarse:pr-8">
          <div>
            <div className="font-mono text-[32px] leading-none font-medium" data-testid="run-order">
              {buy}
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-[11px] text-white/55">
              {wallSheets.length ? buyLabel(wallSheets) : 'Order to buy, incl.'}
              <BufferControl pct={buffer.pct} override={buffer.override} auto={buffer.auto} onChange={(pct) => setRunBuffer(run.id, pct)} />
            </div>
            {wallSheets.map((l) => (
              <div key={l.id} className="mt-0.5 max-w-[240px] text-[11px] text-white/80" data-testid="run-sheets">
                {l.colour && `${l.colour} `}
                {rowText(l).buy} <span className="text-white/50">({rowText(l).more})</span>
              </div>
            ))}
            {!wallSheets.length && colourOrders.length > 1 && (
              <div className="mt-0.5 text-[11px] text-white/80">{colourOrders.map((n, i) => `${lineName(run.tileConfig, i)} ${n}`).join(' · ')}</div>
            )}
            {box && (
              <div className="mt-0.5 text-[11px] text-white/80" data-testid="run-boxes">
                {box.boxes} {box.boxes === 1 ? 'box' : 'boxes'} · {box.spare} spare
              </div>
            )}
            {others.map((l) => (
              <div key={l.id} className="mt-0.5 max-w-[260px] text-[11px] text-white/80" data-testid={`run-${l.id.replace(/\d+$/, '')}-order`}>
                {sheets.of(`${run.id}:${l.id}`).length ? `+ ${l.name}: ` : '+ '}
                {otherOrderText(l, boxSizes[l.key], system, sheets.of(`${run.id}:${l.id}`))}
                {!sheets.of(`${run.id}:${l.id}`).length && ` (${l.name.toLowerCase()})`}
              </div>
            ))}
          </div>
          <div>
            <div className="font-mono text-[32px] leading-none font-medium" style={{ color: wasteColor }}>
              {formatWaste(waste)}
            </div>
            <div className="mt-1.5 text-[11px] text-white/55">Waste</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-x-4 gap-y-1 text-[11px]">
          {[
            ['Full', String(total.fullTileCount)],
            ['Cut', String(total.cutTileCount)],
            ['Holes', String(layout!.holes.length)],
            ['Tiled', formatArea(total.roomArea + (layout!.band?.total.roomArea ?? 0), system)],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="text-white/45">{k}</div>
              <div className="font-mono">{v}</div>
            </div>
          ))}
        </div>
        <div className="mt-2 w-0 min-w-full space-y-0.5 text-[11px] leading-snug text-white/75" data-testid="run-extras">
          {layout!.interiors && (
            <div data-testid="run-niche">
              <span className="text-white/45">Inside the niche</span> {insideText(layout!, system)}
            </div>
          )}
          {layout!.band && (
            <div data-testid="run-band">
              <span className="text-white/45">Band</span> {layout!.band.total.fullTileCount} full, {layout!.band.total.cutTileCount} cut. {bandText(layout!, system)}
            </div>
          )}
          {benchTexts(run, layout!, system).map((t) => (
            <div key={t} data-testid="run-bench">
              <span className="text-white/45">Bench</span> {t}
            </div>
          ))}
          {capTexts(run, layout!, system).map((t) => (
            <div key={t} data-testid="run-cap">
              <span className="text-white/45">Cap</span> {t}
            </div>
          ))}
          <div data-testid="run-trim">
            <span className="text-white/45">Edge trim</span> {trimText(run, layout!, system)}
          </div>
        </div>
        {why && (
          // As wide as the card, never wider: it wraps rather than stretching it.
          <div className="mt-2 w-0 min-w-full text-[11px] leading-snug text-white/75" data-testid="run-waste-why">
            {why}
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[11px] text-white/55">{run.name}</span>
          <RunBriefButton runId={run.id} className={`ml-auto ${button}`} />
          <button onClick={() => setJob(true)} className={button} title="Job mode — tick off cuts, joint marks, the sheet on a phone">
            Job
          </button>
          <button onClick={() => setDrawer(!drawer)} className={button}>
            Cuts
          </button>
          <button onClick={() => setSheet(true)} disabled={isComputing} className={button} title="Set-out sheet to print or save as PDF">
            Print
          </button>
        </div>
      </div>
      {overlays}
    </>
  );
}

/** The run's cut list drawer: every cut, the walls it is on, and the drilled holes. */
function RunCutListPanel({ run, layout, onClose }: { run: WallRun; layout: RunLayout; onClose: () => void }) {
  const system = useTileFlowStore((s) => s.system);
  const list = useMemo(() => buildRunCutList(layout, run, system), [layout, run, system]);
  const [copied, setCopied] = useState(false);
  const benches = list.bench.flatMap((b) => b.groups);
  const caps = (list.caps ?? []).flatMap((b) => b.groups);
  const coloured = [...list.groups, ...list.band, ...benches, ...caps].some((g) => g.variant !== undefined);
  const unit = system === 'metric' ? 'mm' : 'in';

  const csv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Label', 'Walls', ...(coloured ? ['Colour'] : []), `Width (${unit})`, `Height (${unit})`, 'Cut', `Notch (${unit})`, 'Pieces', 'Tiles'];
    const rows = [head.map(q).join(',')];
    for (const g of [...list.groups, ...list.band]) {
      const notch = g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '';
      rows.push(
        [g.label, `${g.label.startsWith('b') ? 'Band: ' : ''}${panelNames(run, g.pieces.map((p) => p.panelId))}`, ...(coloured ? [g.variant === undefined && (list.band.length || benches.length || caps.length) ? '' : COLOUR_NAMES[g.variant ?? 0]] : []), cutLength(g.width, system), cutLength(g.height, system), g.slant ? cutKindText(g, system) : CUT_KIND_LABEL[g.kind], notch, g.count, g.tiles]
          .map(q)
          .join(',')
      );
    }
    for (const n of list.niches)
      for (const g of n.groups) {
        const notch = g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '';
        // Strips share tiles, so there is no tile count by size.
        rows.push([g.label, `${nicheTitle(run, n, system)}: ${nicheFaces(g)}`, ...(coloured ? [g.variant === undefined ? '' : COLOUR_NAMES[g.variant]] : []), cutLength(g.width, system), cutLength(g.height, system), CUT_KIND_LABEL[g.kind], notch, g.count, ''].map(q).join(','));
      }
    for (const n of list.bench)
      for (const g of n.groups) {
        const notch = g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '';
        rows.push([g.label, `Bench: ${benchFaces(run, g)}`, ...(coloured ? [g.variant === undefined ? '' : COLOUR_NAMES[g.variant]] : []), cutLength(g.width, system), cutLength(g.height, system), CUT_KIND_LABEL[g.kind], notch, g.count, g.tiles].map(q).join(','));
      }
    for (const g of caps) {
      const notch = g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '';
      // Strips share tiles, so there is no tile count by size.
      rows.push([g.label, `Cap: ${panelNames(run, g.pieces.map((p) => p.panelId))}`, ...(coloured ? [g.variant === undefined ? '' : COLOUR_NAMES[g.variant]] : []), cutLength(g.width, system), cutLength(g.height, system), CUT_KIND_LABEL[g.kind], notch, g.count, ''].map(q).join(','));
    }
    // Holes: a size, and where its centre is on the tile.
    for (const h of list.holes) {
      const size = h.round ? `⌀ ${cutLength(h.width, system)}` : `${cutLength(h.width, system)} × ${cutLength(h.height, system)}`;
      rows.push(
        [h.label, `${h.band ? 'Band: ' : ''}${panelNames(run, [h.panelId])}`, ...(coloured ? [''] : []), size, '', 'Drilled hole', `centre ${cutLength(h.fromLeft, system)} from left, ${cutLength(h.fromBottom, system)} from bottom`, 1, 1]
          .map(q)
          .join(',')
      );
    }
    return rows.join('\n');
  };

  const cutRow = (g: RunCutList['groups'][number], testid?: string, where = panelNames(run, g.pieces.map((p) => p.panelId)).replace(/Wall /g, '')) => (
    <tr key={g.label} className="border-t border-white/5" data-testid={testid}>
      <td className="px-2 py-1 font-mono font-semibold text-amber-300">{g.label}</td>
      <td className="px-2 py-1 text-white/60">{where}</td>
      {coloured && <td className="px-2 py-1 text-white/70">{g.variant === undefined && (list.band.length || benches.length || caps.length) ? '' : COLOUR_NAMES[g.variant ?? 0]}</td>}
      <td className="whitespace-nowrap px-2 py-1 font-mono text-white/90">
        {cutLength(g.width, system)} × {cutLength(g.height, system)}
      </td>
      <td className="px-2 py-1 text-white/60">{cutKindText(g, system)}</td>
      <td className="px-2 py-1 text-right font-mono">{g.count}</td>
    </tr>
  );

  return (
    <aside aria-label="Wall cut list" className="absolute bottom-3 right-3 top-16 z-20 flex w-[min(400px,calc(100%-24px))] flex-col rounded-xl text-white" style={CARD_STYLE}>
      <header className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
        <h3 className="text-[13px] font-semibold">
          Cut list <span className="font-normal text-white/55">· {run.name}</span>
        </h3>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(csv());
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                setCopied(false);
              }
            }}
            className="rounded px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white coarse:min-h-12"
          >
            {copied ? 'Copied' : 'Copy CSV'}
          </button>
          <button
            onClick={() => downloadCsv(csv(), `cut-list-${fileSlug(run.name, 'walls')}`)}
            className="rounded px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white coarse:min-h-12"
          >
            Download CSV
          </button>
          <button onClick={onClose} aria-label="Close cut list" className="rounded px-2 py-1 text-[14px] text-white/50 hover:text-white coarse:min-h-12 coarse:min-w-12">
            ×
          </button>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {list.groups.length === 0 && list.holes.length === 0 && list.niches.length === 0 && list.band.length === 0 && benches.length === 0 && caps.length === 0 ? (
          <p className="px-2 text-[12px] text-white/55">No cuts — every tile is full.</p>
        ) : (
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wide text-white/45">
                <th className="px-2 py-1 font-medium"></th>
                <th className="px-2 py-1 font-medium">Walls</th>
                {coloured && <th className="px-2 py-1 font-medium">Colour</th>}
                <th className="px-2 py-1 font-medium">Size ({unit})</th>
                <th className="px-2 py-1 font-medium">Cut</th>
                <th className="px-2 py-1 text-right font-medium">Pcs</th>
              </tr>
            </thead>
            <tbody>
              {list.groups.map((g) => cutRow(g))}
              {list.holes.map((h) => (
                <tr key={h.label} className="border-t border-white/5" data-testid="hole-row">
                  <td className="px-2 py-1 font-mono font-semibold text-sky-300">{h.label}</td>
                  <td className="px-2 py-1 text-white/60">{panelNames(run, [h.panelId]).replace(/Wall /g, '')}{h.band && ' · band'}</td>
                  {coloured && <td />}
                  <td className="whitespace-nowrap px-2 py-1 font-mono text-white/90">
                    {h.round ? `⌀ ${cutLength(h.width, system)}` : `${cutLength(h.width, system)} × ${cutLength(h.height, system)}`}
                  </td>
                  <td className="px-2 py-1 text-white/60">
                    Hole · centre {cutLength(h.fromLeft, system)} / {cutLength(h.fromBottom, system)}
                  </td>
                  <td className="px-2 py-1 text-right font-mono">1</td>
                </tr>
              ))}
              {list.band.length > 0 && (
                <tr className="border-t border-white/10" data-testid="band-cuts">
                  <td colSpan={coloured ? 6 : 5} className="px-2 pb-1 pt-3 text-[11px] font-semibold text-white/80">
                    Band · {tileSize(layout.band!.tileConfig, system)}
                  </td>
                </tr>
              )}
              {list.band.map((g) => cutRow(g, 'band-cut-row'))}
              {list.bench.map((n) => (
                <React.Fragment key={`bench-${n.panelIds[0]}`}>
                  <tr className="border-t border-white/10" data-testid="bench-cuts">
                    <td colSpan={coloured ? 6 : 5} className="px-2 pb-1 pt-3 text-[11px] font-semibold text-white/80">
                      {benchTitle(run, n, system)}
                    </td>
                  </tr>
                  {n.groups.map((g) => cutRow(g, 'bench-cut-row', benchFaces(run, g).replace(/Wall /g, '')))}
                </React.Fragment>
              ))}
              {(list.caps ?? []).map((n) => (
                <React.Fragment key={`cap-${n.panelIds[0]}`}>
                  <tr className="border-t border-white/10" data-testid="cap-cuts">
                    <td colSpan={coloured ? 6 : 5} className="px-2 pb-1 pt-3 text-[11px] font-semibold text-white/80">
                      {capTitle(run, n, system)}
                    </td>
                  </tr>
                  {n.groups.map((g) => cutRow(g, 'cap-cut-row'))}
                </React.Fragment>
              ))}
              {list.niches.map((n) => (
                <React.Fragment key={n.featureId}>
                  <tr className="border-t border-white/10" data-testid="niche-cuts">
                    <td colSpan={coloured ? 6 : 5} className="px-2 pb-1 pt-3 text-[11px] font-semibold text-white/80">
                      {nicheTitle(run, n, system)}
                    </td>
                  </tr>
                  {n.groups.map((g) => (
                    <tr key={g.label} className="border-t border-white/5" data-testid="niche-cut-row">
                      <td className="px-2 py-1 font-mono font-semibold text-amber-300">{g.label}</td>
                      <td className="px-2 py-1 text-white/60">{nicheFaces(g)}</td>
                      {coloured && <td className="px-2 py-1 text-white/70">{g.variant === undefined ? '' : COLOUR_NAMES[g.variant]}</td>}
                      <td className="whitespace-nowrap px-2 py-1 font-mono text-white/90">
                        {cutLength(g.width, system)} × {cutLength(g.height, system)}
                      </td>
                      <td className="px-2 py-1 text-white/60">{cutKindText(g, system)}</td>
                      <td className="px-2 py-1 text-right font-mono">{g.count}</td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <footer className="border-t border-white/10 px-4 py-2 text-[10px] leading-relaxed text-white/45">
        <div className="text-white/70">
          {list.pieces.length} pieces · {list.groups.length} sizes{list.niches.length || list.band.length || benches.length || caps.length ? ' on the walls' : ''}{list.band.length ? ` · ${list.band.reduce((n, g) => n + g.count, 0)} in the band` : ''}{benches.length ? ` · ${benches.reduce((n, g) => n + g.count, 0)} on the bench` : ''}{caps.length ? ` · ${caps.reduce((n, g) => n + g.count, 0)} on the cap` : ''}{list.holes.length ? ` · ${list.holes.length} drilled` : ''}
        </div>
        {list.groups.length > 0 && (() => {
          // 015 AC-4.5 — across the run's walls, never taken off the order.
          const reuse = runReuse(layout, run.tileConfig);
          return (
            <div className="text-white/70" data-testid="reuse-line">
              {reuseHeadline(reuse, runLines(run, layout, 0)[0].placed)}
              <span className="text-white/45"> — {reuseRule(reuse)}</span>
            </div>
          );
        })()}
        A tile across an inside corner is two pieces, one on each wall. Holes are drilled through a whole tile; the centre is
        measured from the tile’s left and bottom edges.
      </footer>
    </aside>
  );
}
