import React from 'react';
import { bandHeight, levelCourses, MAX_BAND_ROWS, type PatternType, type RunLayout, type WallRun } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { formatArea, formatWithUnit, type FieldDisplay } from '../../utils/measurements';
import DimensionField from './DimensionField';
import InfoTip from './InfoTip';
import { OwnTile } from './NicheInside';

/** The engine's `BAND_PATTERNS`: those that make whole rows. */
const PATTERNS: [PatternType, string][] = [
  ['grid', 'Straight'],
  ['offset-1/2', '½ offset'],
  ['checkerboard', 'Checkerboard'],
];

/**
 * 038 — the run's accent band: on or off, how high, how many rows, its tile,
 * and one click to line it up with the joint nearest it.
 */
export default function BandControls({ run, layout, display }: { run: WallRun; layout?: RunLayout; display: FieldDisplay }) {
  const setBand = useTileFlowStore((s) => s.setBand);
  const system = useTileFlowStore((s) => s.system);
  const band = run.band;
  const on = band?.on ?? false;
  const f = (mm: number) => formatWithUnit(mm, display);
  // What the engine says of the band as it is now, not of one still being laid.
  const laid = on && layout?.band && Math.abs(layout.band.bottom - band!.bottom) < 0.01 && Math.abs(layout.band.height - bandHeight(band!)) < 0.01 ? layout.band : undefined;
  const note = 'rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800';
  const step = 'seg seg-idle min-w-8 px-2 py-0.5 text-[13px] disabled:opacity-40 coarse:min-h-12 coarse:min-w-12';

  return (
    <div className="space-y-1.5" data-testid="band-controls">
      <label className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary coarse:min-h-12">
        <input type="checkbox" checked={on} onChange={(e) => setBand(run.id, { on: e.target.checked })} data-testid="band-on" />
        <span>Accent band</span>
        <InfoTip text="A level band of another tile (a listello) round every wall. The wall tile is cut to it below, and starts again on a full course above it." />
      </label>
      {on && band && (
        <>
          <DimensionField
            label="Bottom edge"
            mm={band.bottom}
            unit={display.unit}
            imperialFormat={display.imperialFormat}
            onChangeMM={(mm) => setBand(run.id, { bottom: mm })}
            title="Height of the band’s bottom edge, from the floor, tub deck or counter"
            className="coarse:[&_input]:min-h-12"
          />
          {laid?.lineUp !== undefined && (
            <div className={note} data-testid="band-line-up">
              {laid.below ? `The course below is cut to ${f(laid.below.height)}.` : 'There is no course below it.'}{' '}
              <button className="font-medium underline coarse:min-h-12" onClick={() => setBand(run.id, { bottom: laid.lineUp! })}>
                Line up with the joint at {f(laid.lineUp)}
              </button>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-[11px] text-ink-secondary" role="group" aria-label="Rows in the band">
            Rows
            <button className={step} disabled={band.rows <= 1} onClick={() => setBand(run.id, { rows: band.rows - 1 })} aria-label="One row fewer">
              −
            </button>
            <span className="min-w-4 text-center font-mono text-ink" data-testid="band-rows">{band.rows}</span>
            <button className={step} disabled={band.rows >= MAX_BAND_ROWS} onClick={() => setBand(run.id, { rows: band.rows + 1 })} aria-label="One row more">
              +
            </button>
            <span className="ml-auto text-[10px] text-ink-muted">{f(bandHeight(band))} high</span>
          </div>
          <OwnTile what="band" patterns={PATTERNS} tile={band.tile} runTile={run.tileConfig} onChange={(tile) => setBand(run.id, { tile })} />
          {laid && (
            <p className="text-[10px] leading-snug text-ink-muted" data-testid="band-figures">
              {laid.total.fullTileCount + laid.total.cutTileCount} tiles, {formatArea(laid.total.roomArea, system)}.{' '}
              {!levelCourses(run.tileConfig) ? 'The wall tile has no level joint, so it is cut along both edges.' : laid.below && laid.lineUp === undefined && laid.below.height > laid.below.whole - 0.05 ? 'The course below it is full.' : ''}
            </p>
          )}
          {laid?.notes.map((n) => (
            <p key={n} className={note} data-testid="band-note">
              {n}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
