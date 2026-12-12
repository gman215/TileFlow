import React, { useState } from 'react';
import type { JobData, JobRow } from './useJobData';
import type { useTicks } from './ticks';
import { cutLength, cutKindText } from '../../hooks/useCutList';
import { COLOUR_NAMES } from '../../utils/order';
import type { MeasurementSystem } from '../../utils/measurements';
import LocateThumb from './LocateThumb';

type Ticks = ReturnType<typeof useTicks>;

/** "200 × 300 mm", "⌀ 2 in" — as marked on the tile. */
export function rowSize(row: JobRow, system: MeasurementSystem): string {
  const unit = system === 'metric' ? 'mm' : 'in';
  if (row.kind === 'hole' && row.round) return `⌀ ${cutLength(row.width, system)} ${unit}`;
  return `${cutLength(row.width, system)} × ${cutLength(row.height, system)} ${unit}`;
}

/** "Straight", "Notched 6 × 4", "Drilled hole · centre 3 from left, 5 from bottom". */
export function rowKind(row: JobRow, system: MeasurementSystem): string {
  if (row.kind === 'hole') {
    const at = row.holeAt;
    return at ? `Drilled hole · centre ${cutLength(at.fromLeft, system)} from the tile’s left, ${cutLength(at.fromBottom, system)} from its bottom` : 'Drilled hole';
  }
  return cutKindText({ kind: row.kind, notch: row.notch }, system);
}

const btn =
  'min-h-12 min-w-12 rounded-lg border-2 border-black font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-400';

/**
 * 021 R1 / R2 — the cuts to make, one big row per letter. +1 ticks a piece,
 * −1 undoes a mis-tap; tapping the row itself shows where those pieces go.
 */
export default function CutRows({ job, system, ticks, busy }: { job: JobData; system: MeasurementSystem; ticks: Ticks; busy: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const selected = job.rows.find((r) => r.id === open) ?? null;
  const locked = busy || ticks.stale;

  if (job.rows.length === 0) return <p className="py-8 text-center text-[18px]">No cuts — every tile is full.</p>;

  return (
    <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <div>
        {ticks.stale && (
          <div role="alert" className="mb-3 rounded-lg border-2 border-amber-600 bg-amber-50 p-3" data-testid="stale-ticks">
            <p className="text-[16px] font-bold">These ticks are for an older layout.</p>
            <p className="mt-1 text-[15px]">
              The cut list has changed since they were made, so they are not shown — the letters may now mean different cuts.
            </p>
            <button onClick={ticks.clear} className={`${btn} mt-2 bg-black px-4 text-white`}>
              Clear and start again
            </button>
          </div>
        )}
        {busy && <p className="mb-2 text-[15px] font-semibold text-amber-800">Updating the layout — ticking is paused.</p>}

        <ul className="divide-y-2 divide-neutral-200 border-y-2 border-neutral-200" data-testid="cut-rows">
          {job.rows.map((row) => {
            const n = ticks.ticks[row.id] ?? 0;
            const doneRow = n >= row.count;
            const isOpen = open === row.id;
            const dark = row.variant === 1;
            return (
              <li key={row.id} className={doneRow ? 'bg-green-50' : ''} data-testid="cut-row" data-letter={row.id}>
                <div className="flex items-center gap-2 py-2">
                  <span
                    aria-hidden
                    className={`grid h-12 min-w-12 shrink-0 place-items-center rounded-lg border-2 px-1 font-mono font-bold ${row.kind === 'hole' ? 'text-[13px]' : 'text-[24px]'} ${
                      doneRow ? 'border-green-700 bg-green-700 text-white' : dark ? 'border-black bg-black text-white' : 'border-black bg-white'
                    }`}
                  >
                    {doneRow ? '✓' : row.kind === 'hole' ? row.id.replace('Hole ', 'H') : row.id}
                  </span>
                  <button
                    onClick={() => setOpen(isOpen ? null : row.id)}
                    aria-expanded={isOpen}
                    aria-label={`${row.id}: ${rowSize(row, system)}, ${n} of ${row.count} cut. Show where they go`}
                    className="min-h-12 min-w-0 flex-1 rounded-lg px-1 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                  >
                    <span className={`block font-mono text-[19px] font-bold leading-tight ${doneRow ? 'line-through decoration-2' : ''}`}>{rowSize(row, system)}</span>
                    <span className="block text-[14px] leading-snug text-neutral-700">
                      {rowKind(row, system)}
                      {row.variant !== undefined && ` · ${COLOUR_NAMES[row.variant]}`}
                      {row.walls && ` · ${row.walls}`}
                    </span>
                    <span className="block text-[15px] font-semibold" data-testid="row-count">
                      {ticks.stale ? `${row.count} to cut` : `${n} of ${row.count} cut`}
                    </span>
                  </button>
                  <button
                    onClick={() => ticks.change(row, -1)}
                    disabled={locked || n === 0}
                    aria-label={`One fewer ${row.id} cut`}
                    className={`${btn} shrink-0 bg-white text-[20px]`}
                  >
                    −
                  </button>
                  <button
                    onClick={() => ticks.change(row, 1)}
                    disabled={locked || doneRow}
                    aria-label={`One more ${row.id} cut`}
                    className={`${btn} min-w-14 shrink-0 bg-black text-[18px] text-white disabled:bg-white`}
                  >
                    +1
                  </button>
                </div>
                {isOpen && (
                  <div className="pb-3">
                    <div className="flex gap-2">
                      <button onClick={() => ticks.change(row, 'all')} disabled={locked || doneRow} className={`${btn} flex-1 bg-white px-3 text-[16px]`}>
                        All {row.count} cut
                      </button>
                      <button onClick={() => ticks.change(row, 'none')} disabled={locked || n === 0} className={`${btn} flex-1 bg-white px-3 text-[16px]`}>
                        None cut
                      </button>
                    </div>
                    <div className="mt-2 md:hidden">
                      <LocateThumb job={job} row={row} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={() => {
              if (window.confirm('Clear every tick for this layout?')) ticks.clear();
            }}
            className={`${btn} bg-white px-4 text-[16px]`}
          >
            Reset ticks
          </button>
          <p className="flex-1 text-[14px] text-neutral-700">
            Sizes along the tile’s width × height, to the nearest {job.precision}. Ticks are kept on this device.
          </p>
        </div>
      </div>

      <aside className="hidden md:block">
        <div className="sticky top-0">
          {selected ? (
            <LocateThumb job={job} row={selected} />
          ) : (
            <p className="rounded-lg border-2 border-dashed border-neutral-300 p-4 text-[15px] text-neutral-700">Tap a cut to see where its pieces go.</p>
          )}
        </div>
      </aside>
    </div>
  );
}
