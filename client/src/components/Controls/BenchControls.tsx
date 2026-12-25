import React from 'react';
import type { TileConfig, WallBench, WallPanel, WallRun } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useResolvedActiveRun } from '../../store/tileTarget';
import { MM_PER_INCH } from '@tileflow/geometry';
import { benchStrip, partWidth, slabThickness } from '../../store/wallRuns';
import { formatArea, formatWithUnit, type FieldDisplay, type MeasurementSystem } from '../../utils/measurements';
import Unfolded, { benchNet } from '../Unfolded';
import DimensionField from './DimensionField';
import InfoTip from './InfoTip';
import { NICHE_PATTERNS, OwnTile } from './NicheInside';

export const smallMosaic = (system: MeasurementSystem): TileConfig =>
  system === 'imperial' ? { width: 2 * MM_PER_INCH, height: 2 * MM_PER_INCH, grout: MM_PER_INCH / 8, pattern: 'grid' } : { width: 50, height: 50, grout: 3, pattern: 'grid' };

/**
 * 039 — a bench on one wall: the whole width or part of it, its size, a slab
 * top, its tile; and whose floor its footprint comes off, or that none does.
 */
export default function BenchControls({ run, panel, index, display }: { run: WallRun; panel: WallPanel; index: number; display: FieldDisplay }) {
  const setBench = useTileFlowStore((s) => s.setBench);
  const system = useTileFlowStore((s) => s.system);
  const laid = useTileFlowStore((s) => s.runLayouts[run.id]?.benches?.find((b) => b.panelId === panel.id));
  const roomName = useTileFlowStore((s) => s.plan?.rooms.find((r) => r.id === panel.source?.roomId)?.name);
  const offFloor = useTileFlowStore((s) => (panel.source ? Boolean(s.derived?.rooms.get(panel.source.roomId)?.benches?.length) : false));
  const inPlan = useTileFlowStore((s) => Boolean(s.plan));
  const resolved = useResolvedActiveRun();
  const width = resolved?.run.panels.find((p) => p.id === panel.id)?.width ?? panel.width;
  const bench = panel.bench;
  const on = bench?.on ?? false;
  const set = (patch: Partial<WallBench>) => setBench(run.id, panel.id, patch);
  const f = (mm: number) => formatWithUnit(mm, display);
  const seg = (active: boolean) => `seg flex-1 px-1.5 py-0.5 text-[10px] coarse:min-h-12 ${active ? 'seg-active' : 'seg-idle'}`;
  const field = (label: string, mm: number, change: (mm: number) => void, title: string) => (
    <DimensionField label={label} mm={mm} unit={display.unit} imperialFormat={display.imperialFormat} minMM={1} onChangeMM={change} title={title} className="coarse:[&_input]:min-h-12" />
  );
  const note = 'text-[10px] leading-snug text-ink-muted';
  const strip = laid ? benchStrip(laid, run.tileConfig) : null;
  const part = bench?.width !== undefined;
  const at = !part ? 'full' : bench!.side;
  const w = Math.min(bench?.width ?? width, width);
  // An end at an open end of the run: only the user knows whether a wall stands there.
  const open = (side: 'left' | 'right') => index === (side === 'left' ? 0 : run.panels.length - 1) && (!part || (bench!.offset < 0.5 && bench!.side === side));

  return (
    <div className="space-y-1.5 border-t border-hairline pt-1.5" data-testid={`bench-${index + 1}`}>
      <label className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary coarse:min-h-12">
        <input type="checkbox" checked={on} onChange={(e) => set({ on: e.target.checked })} className="coarse:h-6 coarse:w-6" data-testid={`bench-on-${index + 1}`} />
        <span>Bench on this wall</span>
        <InfoTip text="A box against the wall, tiled on its top, front and any end you can see. The wall tile behind it is not laid or counted. Slope its top toward the drain so water does not stand on it (ANSI A108.01, 3.8.2); the slope is not in these sizes." />
      </label>
      {on && bench && (
        <>
          <div className="flex gap-1" role="group" aria-label="Where the bench is">
            <button aria-pressed={at === 'full'} onClick={() => set({ width: undefined, offset: 0 })} className={seg(at === 'full')}>
              Full width
            </button>
            {(['left', 'right'] as const).map((side) => (
              <button key={side} aria-pressed={at === side} onClick={() => set({ side, ...(part ? {} : { width: partWidth({ width }, system), offset: 0 }) })} className={seg(at === side)}>
                {side === 'left' ? 'At the left' : 'At the right'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1">
            {part && field('Wide', bench.width!, (mm) => set({ width: mm }), 'Width of the bench along the wall')}
            {part && field(at === 'left' ? '←' : '→', bench.offset, (mm) => set({ offset: mm }), `From the wall’s ${at} end`)}
            {field('High', bench.height, (mm) => set({ height: mm }), 'Finished height, slab included, from the bottom of the wall’s tile')}
            {field('Deep', bench.depth, (mm) => set({ depth: mm }), 'From the wall’s face to the bench’s front')}
          </div>
          {laid?.lineUp !== undefined && (
            <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800" data-testid="bench-line-up">
              {strip !== null ? `A thin strip, ${f(strip)} high, is left along its top edge.` : 'The wall’s course above it is cut.'}{' '}
              <button className="font-medium underline coarse:min-h-12" onClick={() => set({ height: laid.lineUp! })}>
                Line up with the joint at {f(laid.lineUp)}
              </button>
            </p>
          )}
          {(['left', 'right'] as const).filter(open).map((side) => (
            <label key={side} className="flex items-center gap-1.5 text-[11px] text-ink-secondary coarse:min-h-12">
              <input
                type="checkbox"
                checked={bench.against?.[side] ?? false}
                onChange={(e) => set({ against: { ...bench.against, [side]: e.target.checked } })}
                className="coarse:h-6 coarse:w-6"
                data-testid={`bench-against-${side}`}
              />
              Its {side} end is against a wall (not tiled)
            </label>
          ))}
          <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary coarse:min-h-12">
            <input type="checkbox" checked={bench.slab !== undefined} onChange={(e) => set({ slab: e.target.checked ? slabThickness(system) : undefined })} className="coarse:h-6 coarse:w-6" data-testid="bench-slab" />
            One solid slab on top (no tile there)
          </label>
          {bench.slab !== undefined && field('Slab', bench.slab, (mm) => set({ slab: mm }), 'Thickness of the slab, part of the bench’s height')}
          <div className="flex gap-1" role="group" aria-label="Tile on the bench">
            <button aria-pressed={!bench.tile} onClick={() => bench.tile && set({ tile: undefined })} className={seg(!bench.tile)}>
              Wall tile
            </button>
            <button aria-pressed={Boolean(bench.tile)} onClick={() => !bench.tile && set({ tile: smallMosaic(system) })} className={seg(Boolean(bench.tile))} data-testid="bench-own-tile">
              Its own tile
            </button>
          </div>
          {bench.tile && <OwnTile what="bench" patterns={NICHE_PATTERNS} tile={bench.tile} runTile={run.tileConfig} onChange={(tile) => set({ tile })} />}
          {laid && (
            <>
              <Unfolded net={benchNet(laid, undefined, f)} label="The bench’s tiled faces, folded out flat" />
              <p className={note} data-testid="bench-figures">
                {laid.total.fullTileCount + laid.total.cutTileCount} tiles, {formatArea(laid.total.roomArea, system)}. {laid.ownTile ? 'Centred on the front.' : 'Joints carry on from the wall.'}
                {bench.slab !== undefined && ' The slab itself is not in the order.'}
              </p>
              <p className={panel.source ? note : 'rounded bg-[#F7F6F3] px-2 py-1 text-[11px] leading-snug text-ink-secondary'} data-testid="bench-floor">
                {panel.source
                  ? offFloor
                    ? `The floor under it is taken off ${roomName ?? 'the room'}’s tile.`
                    : `Nothing is taken off ${roomName ?? 'the room'}’s floor: the bench would cover all of it.`
                  : `The floor under it (${f(w)} × ${f(bench.depth)}, ${formatArea(w * bench.depth, system)}) is still counted in the floor’s tile: these walls are not linked to a floor. To take it off, draw a cut-out that size on the floor${inPlan ? ', or make the walls from the plan (“From the floor plan”, on the floor’s Walls step)' : ''}.`}
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
