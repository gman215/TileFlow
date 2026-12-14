import React, { useMemo, useState } from 'react';
import type { RunLayout, WallRun } from '@tileflow/geometry';
import { runCutList, type RunCutList } from '@tileflow/geometry';
import { runWhyLine } from '../../utils/runCheck';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useResolvedActiveRun } from '../../store/tileTarget';
import { colourOrders as colourOrdersOf, lineName, COLOUR_NAMES } from '../../utils/order';
import { useRunBuffer } from '../../hooks/useOrder';
import { useOrderStore } from '../../store/orderStore';
import BufferControl from './BufferControl';
import { runReuse, reuseHeadline, reuseRule } from '../../utils/reuse';
import { formatArea, formatWaste, type MeasurementSystem } from '../../utils/measurements';
import { boxesForOrders, productKey } from '../../utils/boxes';
import { cutStepMM, cutLength, cutKindText, CUT_KIND_LABEL } from '../../hooks/useCutList';
import { downloadCsv, fileSlug } from '../../utils/csv';
import { CARD_STYLE } from './StatsPanel';
import SetOutSheet from '../Print/SetOutSheet';
import JobMode from '../Job/JobMode';

/** A run's cut list in the user's precision (014 AC-6.2). */
export function buildRunCutList(layout: RunLayout, run: WallRun, system: MeasurementSystem): RunCutList {
  return runCutList(layout, run.tileConfig, cutStepMM(system));
}

/** "Wall 1, Wall 3" — which walls a cut group's pieces are on. */
export function panelNames(run: WallRun, ids: string[]): string {
  const n = [...new Set(ids)].map((id) => run.panels.findIndex((p) => p.id === id) + 1).filter((i) => i > 0).sort((a, b) => a - b);
  return n.map((i) => `Wall ${i}`).join(', ');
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
  const perBox = useTileFlowStore((s) => (run ? s.boxSizes[productKey(run.tileConfig)] : undefined));
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  // 015 — the run's buffer: its override, or its pattern's default.
  const buffer = useRunBuffer(run?.id, run?.tileConfig.pattern);
  const setRunBuffer = useOrderStore((s) => s.setRunBuffer);
  const [job, setJob] = useState(false);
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
  const colourOrders = colourOrdersOf(total, buffer.pct);
  const order = colourOrders.reduce((s, n) => s + n, 0);
  const box = boxesForOrders(colourOrders, perBox);
  const waste = total.wastePercentage;

  return (
    <>
      <div className="absolute bottom-3 left-3 z-10 rounded-xl p-4 text-white" style={CARD_STYLE} data-testid="run-stats">
        <div className="flex gap-8">
          <div>
            <div className="font-mono text-[32px] leading-none font-medium" data-testid="run-order">
              {order}
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-[11px] text-white/55">
              Order to buy, incl.
              <BufferControl pct={buffer.pct} override={buffer.override} auto={buffer.auto} onChange={(pct) => setRunBuffer(run.id, pct)} />
            </div>
            {colourOrders.length > 1 && (
              <div className="mt-0.5 text-[11px] text-white/80">{colourOrders.map((n, i) => `${lineName(run.tileConfig, i)} ${n}`).join(' · ')}</div>
            )}
            {box && (
              <div className="mt-0.5 text-[11px] text-white/80" data-testid="run-boxes">
                {box.boxes} {box.boxes === 1 ? 'box' : 'boxes'} · {box.spare} spare
              </div>
            )}
          </div>
          <div>
            <div className="font-mono text-[32px] leading-none font-medium" style={{ color: waste > 10 ? '#F87171' : '#4ADE80' }}>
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
            ['Tiled', formatArea(total.roomArea, system)],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="text-white/45">{k}</div>
              <div className="font-mono">{v}</div>
            </div>
          ))}
        </div>
        {why && (
          // As wide as the card, never wider: it wraps rather than stretching it.
          <div className="mt-2 w-0 min-w-full text-[11px] leading-snug text-white/75" data-testid="run-waste-why">
            {why}
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[11px] text-white/55">{run.name}</span>
          {/* 014 AC-7.1 — the brief is written from a floor's figures only, for now. */}
          <button disabled className={`ml-auto ${button}`} title="The installation brief covers floors only for now — open the floor to write one.">
            Brief
          </button>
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
  const coloured = list.groups.some((g) => g.variant !== undefined);
  const unit = system === 'metric' ? 'mm' : 'in';

  const csv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Label', 'Walls', ...(coloured ? ['Colour'] : []), `Width (${unit})`, `Height (${unit})`, 'Cut', `Notch (${unit})`, 'Pieces', 'Tiles'];
    const rows = [head.map(q).join(',')];
    for (const g of list.groups) {
      const notch = g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '';
      rows.push(
        [g.label, panelNames(run, g.pieces.map((p) => p.panelId)), ...(coloured ? [COLOUR_NAMES[g.variant ?? 0]] : []), cutLength(g.width, system), cutLength(g.height, system), CUT_KIND_LABEL[g.kind], notch, g.count, g.tiles]
          .map(q)
          .join(',')
      );
    }
    // Holes: a size, and where its centre is on the tile.
    for (const h of list.holes) {
      const size = h.round ? `⌀ ${cutLength(h.width, system)}` : `${cutLength(h.width, system)} × ${cutLength(h.height, system)}`;
      rows.push(
        [h.label, panelNames(run, [h.panelId]), ...(coloured ? [''] : []), size, '', 'Drilled hole', `centre ${cutLength(h.fromLeft, system)} from left, ${cutLength(h.fromBottom, system)} from bottom`, 1, 1]
          .map(q)
          .join(',')
      );
    }
    return rows.join('\n');
  };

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
        {list.groups.length === 0 && list.holes.length === 0 ? (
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
              {list.groups.map((g) => (
                <tr key={g.label} className="border-t border-white/5">
                  <td className="px-2 py-1 font-mono font-semibold text-amber-300">{g.label}</td>
                  <td className="px-2 py-1 text-white/60">{panelNames(run, g.pieces.map((p) => p.panelId)).replace(/Wall /g, '')}</td>
                  {coloured && <td className="px-2 py-1 text-white/70">{COLOUR_NAMES[g.variant ?? 0]}</td>}
                  <td className="whitespace-nowrap px-2 py-1 font-mono text-white/90">
                    {cutLength(g.width, system)} × {cutLength(g.height, system)}
                  </td>
                  <td className="px-2 py-1 text-white/60">{cutKindText(g, system)}</td>
                  <td className="px-2 py-1 text-right font-mono">{g.count}</td>
                </tr>
              ))}
              {list.holes.map((h) => (
                <tr key={h.label} className="border-t border-white/5" data-testid="hole-row">
                  <td className="px-2 py-1 font-mono font-semibold text-sky-300">{h.label}</td>
                  <td className="px-2 py-1 text-white/60">{panelNames(run, [h.panelId]).replace(/Wall /g, '')}</td>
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
            </tbody>
          </table>
        )}
      </div>
      <footer className="border-t border-white/10 px-4 py-2 text-[10px] leading-relaxed text-white/45">
        <div className="text-white/70">
          {list.pieces.length} pieces · {list.groups.length} sizes{list.holes.length ? ` · ${list.holes.length} drilled` : ''}
        </div>
        {list.groups.length > 0 && (() => {
          // 015 AC-4.5 — across the run's walls, never taken off the order.
          const reuse = runReuse(layout, run.tileConfig);
          return (
            <div className="text-white/70" data-testid="reuse-line">
              {reuseHeadline(reuse, layout.total.fullTileCount + layout.total.cutTileCount)}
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
