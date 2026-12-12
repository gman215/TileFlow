import React, { useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { atticLine, colourOrders as colourOrdersOf, COLOUR_NAMES } from '../../utils/order';
import { useOrderStore } from '../../store/orderStore';
import BufferControl from './BufferControl';
import { useScreenBuffer } from '../../hooks/useOrder';
import { formatArea, formatWaste } from '../../utils/measurements';
import { useAiAvailability } from '../../hooks/useAiAvailability';
import BriefPanel from '../AI/BriefPanel';
import CutListPanel from './CutListPanel';
import SetOutSheet from '../Print/SetOutSheet';
import JobMode from '../Job/JobMode';
import { boxesForOrders, productKey } from '../../utils/boxes';


// Shared translucent-dark surface for canvas-floating chrome (the brief drawer
// uses it too, so the two read as one family).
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
  const perBox = useTileFlowStore((s) => s.boxSizes[productKey(s.tileConfig)]);
  // 015 — the room's buffer: its override, or its pattern's default.
  const buffer = useScreenBuffer();
  const setRoomBuffer = useOrderStore((s) => s.setRoomBuffer);
  // Attic stock is the project's, per product: on this card only in a single room (AC-2.3).
  const isPlan = useTileFlowStore((s) => s.plan !== null);
  const tileKey = useTileFlowStore((s) => productKey(s.tileConfig));
  const attic = useOrderStore((s) => s.attic[tileKey]);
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
      <BriefPanel onClose={() => setDrawerOpen(null)} />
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
  const buyCount = colourOrders.reduce((s, n) => s + n, 0);
  // 012 AC-3.2 — the same order, in boxes, once the box size is known.
  const box = boxesForOrders(colourOrders, perBox);
  const atticRow = isPlan ? null : atticLine(attic, perBox, colourOrders.length);
  // To buy = order + attic stock, when both are countable (AC-2.2).
  const buyTiles = atticRow ? (atticRow.tiles === null ? null : buyCount + atticRow.tiles) : null;
  const buyBoxes = atticRow && box && atticRow.boxes !== null ? box.boxes + atticRow.boxes : null;
  // Shared with statsDto() for the same reason.
  const roomAreaDisplay = formatArea(layout.roomArea, system);

  const waste = layout.wastePercentage;
  const wasteColor = waste > 10 ? '#F87171' : '#4ADE80';

  const secondary: { label: string; value: string }[] = [
    { label: 'Full', value: layout.fullTileCount.toString() },
    { label: 'Cut', value: layout.cutTileCount.toString() },
    { label: 'Total', value: totalTiles.toString() },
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
          <span className="font-mono font-medium">{buyCount}</span> to buy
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
            {buyCount}
          </div>
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-white/55">
            Order to buy, incl.
            <BufferControl
              pct={buffer.pct}
              override={buffer.override}
              auto={buffer.auto}
              onChange={(pct) => setRoomBuffer(buffer.id, pct)}
            />
          </div>
          {colourOrders.length > 1 && (
            <div className="mt-0.5 text-[11px] text-white/80" title={`Each colour is ordered on its own, ${buffer.pct} % each`}>
              {colourOrders.map((n, i) => (
                <span key={i}>
                  {i > 0 && ' · '}
                  {COLOUR_NAMES[i]} <span className="font-mono font-medium">{n}</span>
                </span>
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
              {box.spare > 0 && <span className="text-white/50"> ({box.spare} spare)</span>}
            </div>
          )}
          {atticRow && (
            <div className="mt-0.5 text-[11px] text-white/80" data-testid="attic-line" title="Spare tile left with the owner for repairs — bought on top of the order">
              Attic stock +{atticRow.text}
            </div>
          )}
          {atticRow && (buyTiles !== null || buyBoxes !== null) && (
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
