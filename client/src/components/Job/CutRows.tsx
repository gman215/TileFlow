import React, { useState } from 'react';
import { jobSections, type JobData, type JobRow } from './useJobData';
import { tally, type useTicks } from './ticks';
import { cutLength, cutKindText } from '../../hooks/useCutList';
import { tileSize } from '../Proposal/format';
import { COLOUR_NAMES } from '../../utils/order';
import type { MeasurementSystem } from '../../utils/measurements';
import LocateThumb from './LocateThumb';

type Ticks = ReturnType<typeof useTicks>;
type List = Ticks['lists'][number];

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
  return cutKindText({ kind: row.kind, notch: row.notch, mitre: row.mitre, slant: row.slant }, system);
}

const btn =
  'min-h-12 min-w-12 rounded-lg border-2 border-black font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-400';

/** The tile it is cut from, where the product has several: "Dark", "Left", a size. */
export const rowFrom = (row: JobRow): string | undefined => row.from ?? (row.variant !== undefined ? COLOUR_NAMES[row.variant] : undefined);

/** One product's rows, with its own ticks (034). */
function Rows({ job, rows, list, system, busy, open, setOpen }: { job: JobData; rows: JobRow[]; list: List; system: MeasurementSystem; busy: boolean; open: string | null; setOpen: (id: string | null) => void }) {
  const locked = busy || list.stale;
  return (
    <>
      {list.stale && (
        <div role="alert" className="mb-3 rounded-lg border-2 border-amber-600 bg-amber-50 p-3" data-testid="stale-ticks">
          <p className="text-[16px] font-bold">These ticks are for an older layout.</p>
          <p className="mt-1 text-[15px]">
            The cut list has changed since they were made, so they are not shown — the letters may now mean different cuts.
          </p>
          <button onClick={list.clear} className={`${btn} mt-2 bg-black px-4 text-white`}>
            Clear and start again
          </button>
        </div>
      )}
      <ul className="divide-y-2 divide-neutral-200 border-y-2 border-neutral-200" data-testid="cut-rows">
        {rows.map((row) => {
          const n = list.ticks[row.id] ?? 0;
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
                    {rowFrom(row) && ` · ${rowFrom(row)}`}
                    {row.walls && ` · ${row.walls}`}
                  </span>
                  <span className="block text-[15px] font-semibold" data-testid="row-count">
                    {list.stale ? `${row.count} to cut` : `${n} of ${row.count} cut`}
                  </span>
                </button>
                <button
                  onClick={() => list.change(row, -1)}
                  disabled={locked || n === 0}
                  aria-label={`One fewer ${row.id} cut`}
                  className={`${btn} shrink-0 bg-white text-[20px]`}
                >
                  −
                </button>
                <button
                  onClick={() => list.change(row, 1)}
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
                    <button onClick={() => list.change(row, 'all')} disabled={locked || doneRow} className={`${btn} flex-1 bg-white px-3 text-[16px]`}>
                      All {row.count} cut
                    </button>
                    <button onClick={() => list.change(row, 'none')} disabled={locked || n === 0} className={`${btn} flex-1 bg-white px-3 text-[16px]`}>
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
    </>
  );
}

/**
 * 021 R1 / R2 — the cuts to make, one big row per letter. +1 ticks a piece,
 * −1 undoes a mis-tap; tapping the row itself shows where those pieces go.
 * 034 — a border's, rug's and frame's follow the field's, each under its name.
 */
export default function CutRows({ job, system, ticks, busy }: { job: JobData; system: MeasurementSystem; ticks: Ticks; busy: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const sections = jobSections(job);
  const selected = sections.flatMap((x) => x.rows).find((r) => r.id === open) ?? null;

  if (sections.every((x) => x.rows.length === 0)) return <p className="py-8 text-center text-[18px]">No cuts — every tile is full.</p>;

  return (
    <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <div>
        {busy && <p className="mb-2 text-[15px] font-semibold text-amber-800">Updating the layout — ticking is paused.</p>}
        {sections.map((x, i) => {
          const list = ticks.lists[i];
          const { done, total } = tally([list]);
          return (
            <section key={x.id} aria-label={x.name ? `${x.name} cuts` : 'Cuts'} data-testid={`job-cuts-${x.id}`} className={i > 0 ? 'mt-6' : ''}>
              {x.name && (
                <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 pb-2">
                  <span className="text-[18px] font-bold">
                    {x.name} <span className="text-[14px] font-normal text-neutral-700">{tileSize(x.tileConfig, system)}</span>
                  </span>
                  <span className="text-[15px] font-semibold">{total === 0 ? 'No cuts' : list.stale ? `${total} to cut` : `${done} of ${total} cut`}</span>
                </h3>
              )}
              {x.rows.length > 0 && <Rows job={job} rows={x.rows} list={list} system={system} busy={busy} open={open} setOpen={setOpen} />}
            </section>
          );
        })}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={() => {
              if (window.confirm('Clear every tick for this layout?')) ticks.lists.forEach((l) => l.clear());
            }}
            className={`${btn} bg-white px-4 text-[16px]`}
          >
            Reset ticks
          </button>
          <p className="flex-1 text-[14px] text-neutral-700">
            Sizes along the tile’s width × height, to the nearest {job.precision}. {sections.some((x) => x.id === 'base') && 'A baseboard piece: along the wall × up it, mitres to the long point. '}Ticks are kept on this device.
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
