import { useMemo, useState } from 'react';
import type { StairFlight, StairLayout } from '@tileflow/geometry';
import { useRunBuffer } from '../../hooks/useOrder';
import { useSheets } from '../../hooks/useSheets';
import { cutKindText, cutLength, cutTileName, CUT_KIND_LABEL } from '../../hooks/useCutList';
import { useOrderStore } from '../../store/orderStore';
import { stairLayout, trimOf } from '../../store/stairs';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectActiveStair } from '../../store/tileTarget';
import { boxesForOrders } from '../../utils/boxes';
import { downloadCsv, fileSlug } from '../../utils/csv';
import { formatArea, formatWaste, type MeasurementSystem } from '../../utils/measurements';
import { buyLabel, rowText } from '../../utils/sheets';
import { stairLines } from '../../utils/stairOrder';
import { FACE_NAME, stairFeet, stairWaste } from '../../utils/stairText';
import RunBriefButton from '../AI/RunBriefButton';
import BufferControl from '../Controls/BufferControl';
import { otherOrderText } from '../Controls/RunStatsPanel';
import { CARD_STYLE } from '../Controls/StatsPanel';
import { CARD_FIT, CollapseButton, StatsLine, useStatsCollapsed } from '../Controls/statsCard';
import JobMode from '../Job/JobMode';
import SetOutSheet from '../Print/SetOutSheet';
import { stairCutList } from './stairNet';
import { edgeText, offcutText, stairOrder } from './stairOrders';

/** 042 — the open flight's figures, where the floor's card sits. */
export default function StairStatsPanel() {
  const f = useTileFlowStore(selectActiveStair);
  const system = useTileFlowStore((s) => s.system);
  const sheets = useSheets(f?.id ?? '');
  const buffer = useRunBuffer(f?.id, f?.tileConfig.pattern);
  const setRunBuffer = useOrderStore((s) => s.setRunBuffer);
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [job, setJob] = useState(false);
  const [collapsed, toggle] = useStatsCollapsed();
  if (!f) return null;
  const l = stairLayout(f);
  const { first, orders, order, names, other } = stairOrder(stairLines(f, buffer.pct));
  const boxSizes = sheets.boxes.order;
  const box = orders.length > 1 && first.tile.pattern !== 'checkerboard' ? null : boxesForOrders(orders, boxSizes[first.key]);
  const ownSheets = other ? sheets.of(`${f.id}:${first.id}`) : sheets.lines;
  const otherSheets = other ? sheets.of(`${f.id}:${other.id}`) : [];
  const waste = stairWaste(f, l);
  const sum = (k: 'fullTileCount' | 'cutTileCount' | 'roomArea') => (l.tread?.[k] ?? 0) + (l.riser?.[k] ?? 0);
  const button = 'rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-medium text-white/85 hover:bg-white/10 coarse:min-h-12 coarse:px-3 coarse:text-[13px]';
  const wasteColor = waste > 10 ? '#FBBF24' : '#4ADE80';
  const buy = ownSheets.length ? ownSheets.reduce((a, x) => a + x.sheets, 0) : order;
  const overlays = (
    <>
      {drawer && <StairCuts f={f} l={l} onClose={() => setDrawer(false)} />}
      {sheet && <SetOutSheet onClose={() => setSheet(false)} />}
      {job && <JobMode scope="stair" onClose={() => setJob(false)} />}
    </>
  );
  if (collapsed) {
    return (
      <>
        <StatsLine onOpen={toggle} waste={formatWaste(waste)} wasteColor={wasteColor}>
          <span className="font-mono font-medium">{buy}</span> {ownSheets.length > 0 && (buy === 1 ? 'sheet ' : 'sheets ')}to buy
          {other && <span className="text-white/60"> + risers</span>}
        </StatsLine>
        {overlays}
      </>
    );
  }
  const small = 'mt-0.5 max-w-[250px] text-[11px] text-white/80';
  return (
    <>
      <div className={`absolute bottom-3 left-3 z-10 rounded-xl p-4 pr-9 text-white coarse:pr-12 sun-stats-card ${CARD_FIT}`} style={CARD_STYLE} data-testid="stair-stats">
        <CollapseButton onClick={toggle} />
        <div className="flex gap-8 pr-5 coarse:pr-8">
          <div>
            <div className="font-mono text-[32px] font-medium leading-none" data-testid="stair-order">
              {buy}
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-[11px] text-white/60">
              {ownSheets.length ? buyLabel(ownSheets) : 'Order to buy, incl.'}
              <BufferControl pct={buffer.pct} override={buffer.override} auto={buffer.auto} onChange={(pct) => setRunBuffer(f.id, pct)} />
            </div>
            {ownSheets.map((x) => (
              <div key={x.id} className={small}>
                {x.colour && `${x.colour} `}
                {rowText(x).buy} <span className="text-white/55">({rowText(x).more})</span>
              </div>
            ))}
            {!ownSheets.length && orders.length > 1 && <div className={small}>{orders.map((n, i) => `${names[i] ?? ''} ${n}`).join(' · ')}</div>}
            {box && (
              <div className={small} data-testid="stair-boxes">
                {box.boxes} {box.boxes === 1 ? 'box' : 'boxes'} · {box.spare} spare
              </div>
            )}
            {other && (
              <div className={small} data-testid="stair-riser-order">
                + {otherOrderText({ ...other, id: other.id } as never, boxSizes[other.key], system, otherSheets)} (risers)
              </div>
            )}
          </div>
          <div>
            <div className="font-mono text-[32px] font-medium leading-none" style={{ color: wasteColor }}>
              {formatWaste(waste)}
            </div>
            <div className="mt-1.5 text-[11px] text-white/60">Waste</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-x-4 gap-y-1 text-[11px]">
          {[
            ['Treads', l.tread ? String(l.treads) : '–'],
            ['Risers', l.riser ? String(l.risers) : '–'],
            ['Tiles', String(sum('fullTileCount') + sum('cutTileCount'))],
            ['Tiled', formatArea(sum('roomArea'), system)],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="text-white/50">{k}</div>
              <div className="font-mono">{v}</div>
            </div>
          ))}
        </div>
        <div className="mt-2 w-0 min-w-full text-[11px] leading-snug text-white/75" data-testid="stair-card-trim">
          <span className="text-white/50">{edgeText(f)}</span> {stairFeet(f.edge === 'trim' ? trimOf(f) : l.fronts.length + l.openSides, system)}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <span className="min-w-0 truncate text-[11px] text-white/60">{f.name}</span>
          <RunBriefButton runId={f.id} className={`ml-auto ${button} disabled:cursor-not-allowed disabled:opacity-40`} />
          <button onClick={() => setJob(true)} className={button} title="Job mode — tick off cuts, joint marks, the sheet on a phone">
            Job
          </button>
          <button onClick={() => setDrawer(!drawer)} className={button} aria-expanded={drawer}>
            Cuts
          </button>
          <button onClick={() => setSheet(true)} className={button} title="Set-out sheet to print or save as PDF">
            Print
          </button>
        </div>
      </div>
      {overlays}
    </>
  );
}

const CSV = (f: StairFlight, l: StairLayout, system: MeasurementSystem) => {
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const unit = system === 'metric' ? 'mm' : 'in';
  const rows = [['Label', 'Where', 'Colour', `Width (${unit})`, `Height (${unit})`, 'Cut', `Notch (${unit})`, 'On each', 'Steps', 'Pieces']];
  for (const g of stairCutList(l, system))
    rows.push([g.label, FACE_NAME[g.face], cutTileName(g, g.tileConfig), cutLength(g.width, system), cutLength(g.height, system), CUT_KIND_LABEL[g.kind], g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '', String(g.each), String(g.times), String(g.count)]);
  return rows.map((r) => r.map(q).join(',')).join('\n');
};

function StairCuts({ f, l, onClose }: { f: StairFlight; l: StairLayout; onClose: () => void }) {
  const system = useTileFlowStore((s) => s.system);
  const groups = useMemo(() => stairCutList(l, system), [l, system]);
  const coloured = groups.some((g) => cutTileName(g, g.tileConfig));
  const [copied, setCopied] = useState(false);
  const reuse = offcutText(l);
  const act = 'rounded px-2 py-1 text-[11px] text-white/75 hover:bg-white/10 hover:text-white coarse:min-h-12';
  return (
    <aside aria-label="Stairs cut list" className="absolute bottom-3 right-3 top-16 z-20 flex w-[min(400px,calc(100%-24px))] flex-col rounded-xl text-white" style={CARD_STYLE} data-testid="stair-cuts">
      <header className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
        <h3 className="min-w-0 truncate text-[13px] font-semibold">
          Cut list <span className="font-normal text-white/60">· {f.name}</span>
        </h3>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            onClick={() =>
              navigator.clipboard.writeText(CSV(f, l, system)).then(
                () => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                },
                () => setCopied(false)
              )
            }
            className={act}
          >
            {copied ? 'Copied' : 'Copy CSV'}
          </button>
          <button onClick={() => downloadCsv(CSV(f, l, system), `cut-list-${fileSlug(f.name, 'stairs')}`)} className={act}>
            Download CSV
          </button>
          <button onClick={onClose} aria-label="Close cut list" className="rounded px-2 py-1 text-[14px] text-white/60 hover:text-white coarse:min-h-12 coarse:min-w-12">
            ×
          </button>
        </div>
      </header>
      <div className="flex-1 overflow-auto px-2 py-2">
        {groups.length === 0 ? (
          <p className="px-2 text-[12px] text-white/60">No cuts — every tile is full.</p>
        ) : (
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wide text-white/50">
                <th className="px-2 py-1 font-medium"><span className="sr-only">Letter</span></th>
                <th className="px-2 py-1 font-medium">Where</th>
                {coloured && <th className="px-2 py-1 font-medium">Colour</th>}
                <th className="px-2 py-1 font-medium">Size ({system === 'metric' ? 'mm' : 'in'})</th>
                <th className="px-2 py-1 font-medium">Cut</th>
                <th className="px-2 py-1 text-right font-medium">Pcs</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.label} className="border-t border-white/5" data-testid="stair-cut-row">
                  <td className="px-2 py-1 font-mono font-semibold text-amber-300">{g.label}</td>
                  <td className="px-2 py-1 text-white/70">{FACE_NAME[g.face]}</td>
                  {coloured && <td className="px-2 py-1 text-white/70">{cutTileName(g, g.tileConfig)}</td>}
                  <td className="whitespace-nowrap px-2 py-1 font-mono text-white/90">
                    {cutLength(g.width, system)} × {cutLength(g.height, system)}
                  </td>
                  <td className="px-2 py-1 text-white/70">{cutKindText(g, system)}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono">
                    {g.times > 1 ? <span className="text-white/60">{g.each} × {g.times} = </span> : null}
                    {g.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <footer className="border-t border-white/10 px-4 py-2 text-[10px] leading-relaxed text-white/50">
        <div className="text-white/75">
          {groups.reduce((a, g) => a + g.count, 0)} pieces · {groups.length} {groups.length === 1 ? 'size' : 'sizes'}
        </div>
        {reuse && <div className="text-white/75">{reuse}</div>}
        “2 × 12” is two pieces on each of 12 steps.
      </footer>
    </aside>
  );
}
