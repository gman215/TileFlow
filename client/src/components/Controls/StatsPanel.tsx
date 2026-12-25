import React, { useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { atticLine, colourOrders as colourOrdersOf, laidWith, lineBoxes, lineNames, productLines } from '../../utils/order';
import { useOrderStore } from '../../store/orderStore';
import BufferControl from './BufferControl';
import { useScreenBuffer } from '../../hooks/useOrder';
import { formatArea, formatWaste } from '../../utils/measurements';
import { useAiAvailability } from '../../hooks/useAiAvailability';
import BriefPanel from '../AI/BriefPanel';
import CutListPanel from './CutListPanel';
import SetOutSheet from '../Print/SetOutSheet';
import JobMode from '../Job/JobMode';
import PartBoundary from '../Shell/PartBoundary';
import { boxesForOrders, productKey } from '../../utils/boxes';
import { useSheets } from '../../hooks/useSheets';
import { buyLabel, rowText, toBuyText } from '../../utils/sheets';


// Shared translucent-dark surface for canvas-floating chrome (the brief drawer
// uses it too, so the two read as one family).
/** "12×24", "30×60" — a product's size as the tile presets write it. */
function tileSizeLabel(t: { width: number; height: number; pattern: string }, system: string): string {
  const f = (mm: number) => (system === 'imperial' ? String(Math.round((mm / 25.4) * 10) / 10) : String(Math.round(mm / 10 * 10) / 10));
  return t.pattern === 'hexagon' ? `${f(t.width)} hex` : `${f(Math.min(t.width, t.height))}×${f(Math.max(t.width, t.height))}`;
}

export const CARD_STYLE: React.CSSProperties = {
  background: 'var(--pill-bg, rgba(36,35,33,.86))',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
  border: '1px solid var(--pill-border, rgba(255,255,255,.08))',
};

const COLLAPSE_KEY = 'tileflow.statsCollapsed';

/** Per-browser preference; storage can be unavailable (private mode), so never required. */
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

export default function StatsPanel() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* preference only */
    }
  };
  const layout = useTileFlowStore((s) => s.layout);
  const system = useTileFlowStore((s) => s.system);
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const computeTimeMs = useTileFlowStore((s) => s.computeTimeMs);
  const tileConfig = useTileFlowStore((s) => s.tileConfig);
  // 015 — the room's buffer: its override, or its pattern's default.
  const buffer = useScreenBuffer();
  const setRoomBuffer = useOrderStore((s) => s.setRoomBuffer);
  // 035 — products on sheets are ordered by the sheet, for the whole job.
  const sheets = useSheets(buffer.id);
  const boxSizes = sheets.boxes.order;
  // Attic stock is the project's, per product: on this card only in a single room (AC-2.3).
  const isPlan = useTileFlowStore((s) => s.plan !== null);
  const tileKey = useTileFlowStore((s) => productKey(s.tileConfig));
  const attic = useOrderStore((s) => s.attic[tileKey]);
  const perBox = boxSizes[tileKey];
  // One drawer at a time on the right: the brief or the cut list.
  const [drawerOpen, setDrawerOpen] = useState<'brief' | 'cuts' | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [jobOpen, setJobOpen] = useState(false);
  const { configured, loading, reason } = useAiAvailability();

  // Why the Brief button is off, or null when it is on (004 AC-4.1, AC-4.5). A
  // brief of a layout that does not exist yet, or is about to change, would
  // describe something that is not on screen.
  const briefBlocked = !layout
    ? 'No layout to describe yet.'
    : isComputing
      ? 'Wait for the layout to finish computing.'
      : loading
        ? 'Checking whether AI is available…'
        : !configured
          ? reason
          : null;

  const briefButton = (
    <button
      onClick={() => setDrawerOpen('brief')}
      disabled={briefBlocked !== null}
      title={briefBlocked ?? 'A setting-out brief for the installer, from these figures'}
      className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-medium text-white/85 hover:bg-white/10 coarse:min-h-12 coarse:px-3 coarse:text-[13px] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      Brief
    </button>
  );
  const cutsButton = (
    <button
      onClick={() => setDrawerOpen(drawerOpen === 'cuts' ? null : 'cuts')}
      disabled={!layout}
      title={layout ? 'Every cut piece, measured and labelled' : 'No layout yet.'}
      className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-medium text-white/85 hover:bg-white/10 coarse:min-h-12 coarse:px-3 coarse:text-[13px] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      Cuts
    </button>
  );
  const printButton = (
    <button
      onClick={() => setSheetOpen(true)}
      disabled={!layout || isComputing}
      title={!layout ? 'No layout yet.' : isComputing ? 'Wait for the layout to finish computing.' : 'Set-out sheet to print or save as PDF'}
      className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-medium text-white/85 hover:bg-white/10 coarse:min-h-12 coarse:px-3 coarse:text-[13px] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      Print
    </button>
  );
  // 021 — Job mode: the cut list to tick off, joint marks, the sheet on a phone.
  const jobButton = (
    <button
      onClick={() => setJobOpen(true)}
      disabled={!layout}
      title={layout ? 'Job mode — tick off cuts, joint marks, the sheet on a phone' : 'No layout yet.'}
      className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-medium text-white/85 hover:bg-white/10 coarse:min-h-12 coarse:px-3 coarse:text-[13px] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      Job
    </button>
  );
  const sheet = (
    <>
      {sheetOpen && <SetOutSheet onClose={() => setSheetOpen(false)} />}
      {jobOpen && <JobMode scope="floor" onClose={() => setJobOpen(false)} />}
    </>
  );
  const drawer =
    drawerOpen === 'brief' ? (
      <PartBoundary what="The brief" onClose={() => setDrawerOpen(null)} overlay>
        <BriefPanel onClose={() => setDrawerOpen(null)} />
      </PartBoundary>
    ) : drawerOpen === 'cuts' ? (
      <CutListPanel onClose={() => setDrawerOpen(null)} />
    ) : null;
  // The sheet rides with whichever drawer is (or isn't) open.
  const overlays = (
    <>
      {drawer}
      {sheet}
    </>
  );

  if (!layout) {
    return (
      <>
        <div
          className="absolute bottom-3 left-3 z-10 flex items-center gap-3 rounded-xl px-4 py-3 text-xs text-white/70"
          style={CARD_STYLE}
        >
          {isComputing ? 'Computing…' : 'No layout computed yet.'}
          {briefButton}
        </div>
        {overlays}
      </>
    );
  }

  const totalTiles = layout.fullTileCount + layout.cutTileCount;
  // Shared with statsDto() so the figure shown here and the figure a model is
  // told are the same number.
  // A checkerboard's two colours are ordered separately, each with the buffer.
  const colourOrders = colourOrdersOf(layout, buffer.pct);
  // 017 — a border, rug or frame: products of their own, each at its own overage (AC-4.2).
  const lines = laidWith(layout).length || layout.base?.result.tiles.length ? productLines(layout, tileConfig, buffer.pct) : null;
  const names = lineNames(tileConfig, layout);
  const buyCount = lines ? lines.reduce((s, l) => s + l.order, 0) : colourOrders.reduce((s, n) => s + n, 0);
  const onSheets = (id: string) => sheets.of(id === 'field' ? buffer.id : `${buffer.id}:${id}`);
  // Windmill and Versailles are several sizes: no one box size counts them (017).
  const multiSize = (layout.partCounts?.length ?? 0) > 1 && tileConfig.pattern !== 'chevron';
  // 012 AC-3.2 — the same order, in boxes, once the box size is known; with
  // regions, every product's own box size (none known → no box figure).
  const box = multiSize
    ? null
    : lines
      ? (() => {
          // 035 — what is on sheets has its own line; the rest is still by the box.
          const each = lines.filter((l) => !onSheets(l.id).length).map((l) => lineBoxes(l, lines, boxSizes[l.key]));
          return !each.length || each.some((b) => b === null) ? null : each.reduce<{ boxes: number; tiles: number; spare: number }>((a, b) => ({ boxes: a.boxes + b!.boxes, tiles: a.tiles + b!.tiles, spare: a.spare + b!.spare }), { boxes: 0, tiles: 0, spare: 0 });
        })()
      : boxesForOrders(colourOrders, perBox);
  const atticRow = isPlan ? null : atticLine(attic, sheets.boxes.attic[tileKey], colourOrders.length, tileConfig.pattern, sheets.settings[tileKey]?.pieces);
  // To buy = order + attic stock, when both are countable (AC-2.2).
  const buyTiles = atticRow ? (atticRow.tiles === null ? null : buyCount + atticRow.tiles) : null;
  const buyBoxes = atticRow && box && atticRow.boxes !== null ? box.boxes + atticRow.boxes : null;
  const buySheets = sheets.all ? sheets.lines.reduce((a, l) => a + l.sheets, 0) : null;
  // Shared with statsDto() for the same reason.
  const roomAreaDisplay = formatArea(layout.floorArea ?? layout.roomArea, system);

  const waste = layout.wastePercentage;
  const wasteColor = waste > 10 ? '#F87171' : '#4ADE80';

  const secondary: { label: string; value: string }[] = [
    { label: lines ? `${lines[0].name} full` : 'Full', value: layout.fullTileCount.toString() },
    { label: lines ? `${lines[0].name} cut` : 'Cut', value: layout.cutTileCount.toString() },
    { label: lines ? `${lines[0].name} total` : 'Total', value: totalTiles.toString() },
    { label: 'Area', value: roomAreaDisplay },
    { label: 'Compute', value: `${computeTimeMs.toFixed(1)} ms` },
  ];

  if (collapsed) {
    return (
      <>
      <button
        onClick={toggle}
        title="Show the full stats"
        className="absolute bottom-3 left-3 z-10 flex items-center gap-3 rounded-full px-3.5 py-1.5 text-[12px] text-white coarse:min-h-12"
        style={CARD_STYLE}
      >
        <span>
          <span className="font-mono font-medium">{buySheets ?? buyCount}</span> {buySheets !== null && (buySheets === 1 ? 'sheet ' : 'sheets ')}to buy
          {box && (
            <span className="text-white/60">
              {' '}· <span className="font-mono">{box.boxes}</span> {box.boxes === 1 ? 'box' : 'boxes'}
            </span>
          )}
        </span>
        <span style={{ color: wasteColor }}>
          <span className="font-mono">{formatWaste(waste)}</span> waste
        </span>
        <span className="text-white/50">▴</span>
      </button>
      {overlays}
      </>
    );
  }

  return (
    <>
    <div
      className="absolute bottom-3 left-3 z-10 rounded-xl p-4 text-white sun-stats-card"
      style={CARD_STYLE}
    >
      <button
        onClick={toggle}
        title="Shrink to one line"
        aria-label="Collapse stats"
        className="absolute right-2 top-2 rounded px-1.5 text-[12px] text-white/45 hover:text-white coarse:right-0 coarse:top-0 coarse:min-h-12 coarse:min-w-12"
      >
        ▾
      </button>
      {/* Hero stats */}
      <div className="flex gap-8">
        <div>
          <div className="font-mono text-[32px] leading-none font-medium">
            {buySheets ?? buyCount}
          </div>
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-white/55">
            {buySheets === null ? 'Order to buy, incl.' : buyLabel(sheets.lines)}
            <BufferControl
              pct={buffer.pct}
              override={buffer.override}
              auto={buffer.auto}
              onChange={(pct) => setRoomBuffer(buffer.id, pct)}
            />
          </div>
          {!lines && sheets.lines.length > 0 && (
            <div className="mt-0.5 max-w-[240px] text-[11px] text-white/80" data-testid="sheet-lines">
              {sheets.lines.map((l) => (
                <div key={l.id}>
                  {l.colour && `${l.colour} `}
                  {rowText(l).buy} <span className="text-white/50">({rowText(l).more})</span>
                </div>
              ))}
            </div>
          )}
          {!lines && !sheets.lines.length && colourOrders.length > 1 && (
            <div className="mt-0.5 text-[11px] text-white/80" title={`Each colour, hand or size is ordered on its own, ${buffer.pct} % each`}>
              {colourOrders.map((n, i) => (
                <span key={i}>
                  {i > 0 && ' · '}
                  {names[i] ?? `#${i + 1}`} <span className="font-mono font-medium">{n}</span>
                </span>
              ))}
            </div>
          )}
          {lines && (
            <div className="mt-0.5 space-y-0.5 text-[11px] text-white/80" data-testid="product-lines">
              {lines.map((l) => (
                <div key={l.id} title={`${l.name}: ${l.placed.reduce((a, n) => a + n, 0)} placed + ${l.pct} %`}>
                  {l.name} <span className="text-white/50">{l.joined ? 'cut from the floor tile' : tileSizeLabel(l.tile, system)}</span>{' '}
                  <span className="font-mono font-medium">{l.joined ? `+${l.order}` : l.order}</span>
                  {l.orders.length > 1 && <span className="text-white/50"> ({l.orders.map((n, i) => `${l.names[i] ?? i + 1} ${n}`).join(' · ')})</span>}
                  {l.joined ? <span className="text-white/50"> {l.order === 1 ? 'tile' : 'tiles'}</span> : <span className="text-white/40"> +{l.pct} %</span>}
                  {onSheets(l.id).map((x) => (
                    <div key={x.id} className="max-w-[240px] pl-2">
                      {x.colour && `${x.colour} `}
                      {rowText(x).buy}
                      {x.others.length > 0 && <span className="text-white/50"> ({rowText(x).more})</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {box && (
            <div
              className="mt-0.5 text-[11px] text-white/80"
              title={`${perBox} per box · ${box.tiles} tiles in ${box.boxes} boxes`}
            >
              <span className="font-mono font-medium">{box.boxes}</span> {box.boxes === 1 ? 'box' : 'boxes'} ·{' '}
              <span className="font-mono">{box.tiles}</span> tiles
              {lines && sheets.lines.length > 0 && ' not on sheets'}
              {box.spare > 0 && <span className="text-white/50"> ({box.spare} spare)</span>}
            </div>
          )}
          {atticRow && (
            <div className="mt-0.5 text-[11px] text-white/80" data-testid="attic-line" title="Spare tile left with the owner for repairs — bought on top of the order">
              Attic stock +{atticRow.text}
            </div>
          )}
          {atticRow && atticRow.sheets !== null && !lines && buySheets !== null && (
            <div className="mt-0.5 text-[11px] text-white" data-testid="to-buy">
              To buy <span className="font-mono font-medium">{toBuyText(sheets.lines, atticRow)}</span>
            </div>
          )}
          {atticRow && atticRow.sheets === null && buySheets === null && (buyTiles !== null || buyBoxes !== null) && (
            <div className="mt-0.5 text-[11px] text-white" data-testid="to-buy">
              To buy{' '}
              {buyTiles !== null && <span className="font-mono font-medium">{buyTiles}</span>}
              {buyTiles !== null && ' tiles'}
              {buyBoxes !== null && (
                <>
                  {buyTiles !== null && ' · '}
                  <span className="font-mono font-medium">{buyBoxes}</span> {buyBoxes === 1 ? 'box' : 'boxes'}
                </>
              )}
            </div>
          )}
        </div>
        <div>
          <div
            className="font-mono text-[32px] leading-none font-medium"
            style={{ color: wasteColor }}
          >
            {formatWaste(waste)}
          </div>
          <div className="mt-1.5 text-[11px] text-white/55" title="Tile you pay for but cut away, as a share of the floor">
            Waste %
          </div>
        </div>
      </div>

      {/* Quiet secondary row */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/60">
        {secondary.map((s, i) => (
          <React.Fragment key={s.label}>
            {i > 0 && <span className="text-white/20">·</span>}
            <span>
              {s.label}{' '}
              <span className="font-mono text-white/85">{s.value}</span>
            </span>
          </React.Fragment>
        ))}
        <span className="ml-auto flex gap-1.5 pl-2">
          {jobButton}
          {cutsButton}
          {printButton}
          {briefButton}
        </span>
      </div>
    </div>
    {overlays}
    </>
  );
}
