import React from 'react';
import type { WallCap, WallPanel, WallRun } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { withCap } from '../../store/wallTop';
import { formatArea, formatWithUnit, type FieldDisplay } from '../../utils/measurements';
import Unfolded, { capNet } from '../Unfolded';
import { smallMosaic } from './BenchControls';
import DimensionField from './DimensionField';
import InfoTip from './InfoTip';
import { NICHE_PATTERNS, OwnTile } from './NicheInside';

/** 043 — tile on top of a half-height wall: its depth, its tile and which edges are finished. */
export default function CapControls({ run, panel, index, display }: { run: WallRun; panel: WallPanel; index: number; display: FieldDisplay }) {
  const updatePanel = useTileFlowStore((s) => s.updatePanel);
  const system = useTileFlowStore((s) => s.system);
  const laid = useTileFlowStore((s) => s.runLayouts[run.id]?.caps?.find((c) => c.panelId === panel.id));
  const cap = panel.cap;
  const on = cap?.on ?? false;
  // A sloped top has none; one it had is kept, and said so.
  if (panel.top) return on ? <p className="text-[10px] leading-snug text-ink-muted" data-testid={`cap-sloped-${index + 1}`}>The tile on top of this wall is left out while its top slopes.</p> : null;
  const set = (patch: Partial<WallCap>) => updatePanel(run.id, panel.id, withCap(panel, patch, system));
  const f = (mm: number) => formatWithUnit(mm, display);
  const seg = (active: boolean) => `seg flex-1 px-1.5 py-0.5 text-[10px] coarse:min-h-12 ${active ? 'seg-active' : 'seg-idle'}`;
  const check = (label: string, checked: boolean, change: (on: boolean) => void, testid: string) => (
    <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary coarse:min-h-12">
      <input type="checkbox" checked={checked} onChange={(e) => change(e.target.checked)} className="coarse:h-6 coarse:w-6" data-testid={testid} />
      {label}
    </label>
  );
  const ends = (['left', 'right'] as const).filter((side) => index === (side === 'left' ? 0 : run.panels.length - 1));

  return (
    <div className="space-y-1.5 border-t border-hairline pt-1.5" data-testid={`cap-${index + 1}`}>
      <label className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary coarse:min-h-12">
        <input type="checkbox" checked={on} onChange={(e) => set({ on: e.target.checked })} className="coarse:h-6 coarse:w-6" data-testid={`cap-on-${index + 1}`} />
        <span>Tile on top (half wall)</span>
        <InfoTip text="For a wall that stops short of the ceiling. If both faces of it are tiled, turn this on for one of them only: it covers the whole top." />
      </label>
      {on && cap && (
        <>
          <div className="grid grid-cols-2 gap-1">
            <DimensionField label="Deep" mm={cap.depth} unit={display.unit} imperialFormat={display.imperialFormat} minMM={1} onChangeMM={(depth) => set({ depth })} title="Front to back, tile and any overhang included" keypadLabel={`Wall ${index + 1}, depth of the tile on top`} className="coarse:[&_input]:min-h-12" />
          </div>
          {ends.map((side) => (
            <React.Fragment key={side}>{check(`Its ${side} end meets a wall (sealed, no trim)`, cap.against?.[side] ?? false, (v) => set({ against: { ...cap.against, [side]: v } }), `cap-against-${side}`)}</React.Fragment>
          ))}
          {check('Its back edge needs trim', !cap.plainBack, (v) => set({ plainBack: !v }), 'cap-back')}
          <div className="flex gap-1" role="group" aria-label="Tile on top of the wall">
            <button aria-pressed={!cap.tile} onClick={() => cap.tile && set({ tile: undefined })} className={seg(!cap.tile)}>
              Wall tile
            </button>
            <button aria-pressed={Boolean(cap.tile)} onClick={() => !cap.tile && set({ tile: smallMosaic(system) })} className={seg(Boolean(cap.tile))} data-testid="cap-own-tile">
              Its own tile
            </button>
          </div>
          {cap.tile && <OwnTile what="cap" patterns={NICHE_PATTERNS} tile={cap.tile} runTile={run.tileConfig} onChange={(tile) => set({ tile })} />}
          {laid && (
            <>
              <Unfolded net={capNet(laid, undefined, f)} label="The tile on top of the wall, from above" />
              <p className="text-[10px] leading-snug text-ink-muted" data-testid="cap-figures">
                {laid.total.fullTileCount + laid.total.cutTileCount} tiles, {formatArea(laid.total.roomArea, system)}. Edges to finish: {f(laid.trim)}, besides its front.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
