import React from 'react';
import type { LineMarks, PanelMarks, SetOutLine } from '@tileflow/geometry';
import type { JobData } from './useJobData';
import StairMarks from '../Stairs/StairMarks';
import { setOutLength, sideWord } from '../Print/SetOutSheet';
import { wallDisplay } from '../Controls/WallRunPanel';
import { formatWithUnit, type MeasurementSystem } from '../../utils/measurements';

const neg = (v: { x: number; y: number }) => ({ x: -v.x, y: -v.y });
const th = 'px-2 py-2 text-left text-[13px] font-semibold uppercase tracking-wide text-neutral-700';
const td = 'px-2 py-2 font-mono text-[16px] align-top';

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 text-[15px] leading-snug text-neutral-800">{children}</p>;
}

function LineBadge({ id }: { id: string }) {
  return <span className="mr-2 inline-grid h-8 w-8 place-items-center rounded-full bg-red-600 text-[16px] font-bold text-white">{id}</span>;
}

/** One start line's marks, as a tape hooked on the wall would read them. */
function LineCard({ l, line, system, finish }: { l: LineMarks; line: SetOutLine; system: MeasurementSystem; finish: boolean }) {
  const f = (mm: number) => setOutLength(mm, system);
  const negSide = sideWord(neg(line.normal));
  const posSide = sideWord(line.normal);
  return (
    <section className="rounded-lg border-2 border-black p-3" data-testid="marks-line" data-line={l.id} data-status={l.status}>
      <h3 className="flex items-center text-[18px] font-bold">
        <LineBadge id={l.id} />
        Line {l.id}
      </h3>
      <p className="mt-1 text-[16px]" data-testid="line-distances">
        <b className="font-mono">{f(line.toNeg)}</b> from the {negSide} wall · <b className="font-mono">{f(line.toPos)}</b> from the {posSide} wall
      </p>
      {l.status === 'none' ? (
        <Note>
          <b>Running measurements are not available for this pattern.</b> {l.reason}
        </Note>
      ) : (
        <>
          {l.status === 'continuous' && (
            <Note>
              Every grout joint parallel to line {l.id}, measured square to it{finish ? ', walls at the finish face' : ''}. Mark a tape or batten and
              check the floor against it.
              {l.broken > 0 && ` ${l.broken} joints inside the blocks are broken by the turned tiles and are not listed — only block lines are.`}
            </Note>
          )}
          {l.status === 'course' && l.course && (
            <Note>
              <b>These joints are staggered</b> — every course is shifted. Listed for one course only: the course{' '}
              {l.course.from > 0.05 ? `${f(l.course.from)} from` : 'beside'} line {l.course.along}, on its {sideWord(l.course.side)} side, measured along line{' '}
              {l.course.along}.
            </Note>
          )}
          {l.diagonal && (
            <Note>
              <b>A 45° diagonal:</b> these are along the pattern’s own axes. Hold the tape square to line {l.id} — at 45° to the walls, not along
              one.
            </Note>
          )}
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse" data-testid="marks-table">
              <thead>
                <tr className="border-b-2 border-black">
                  <th className={th}>From {negSide} wall</th>
                  <th className={th}>From line {l.id}</th>
                  <th className={th}>From {posSide} wall</th>
                </tr>
              </thead>
              <tbody>
                {l.marks.map((m, i) => (
                  <tr key={i} className={m.at === 0 ? 'bg-red-50 font-bold' : i % 2 ? 'bg-neutral-50' : ''} data-at={m.at}>
                    <td className={td}>{f(m.fromNeg)}</td>
                    <td className={td}>
                      {m.at === 0 ? (
                        <span className="font-sans font-bold text-red-700">Line {l.id}</span>
                      ) : (
                        <>
                          {f(Math.abs(m.at))} <span className="font-sans text-[13px] text-neutral-600">{m.at < 0 ? negSide : posSide}</span>
                        </>
                      )}
                    </td>
                    <td className={td}>{f(m.fromPos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function PanelCard({ pm, index, ledger, system }: { pm: PanelMarks; index: number; ledger?: number; system: MeasurementSystem }) {
  const wd = wallDisplay(system);
  const f = (mm: number) => formatWithUnit(mm, wd);
  return (
    <section className="rounded-lg border-2 border-black p-3" data-testid="marks-wall">
      <h3 className="text-[18px] font-bold">Wall {index + 1}</h3>

      <h4 className="mt-2 text-[16px] font-bold">Course heights</h4>
      {pm.heights.status === 'none' ? (
        <Note>
          <b>Not available for this pattern.</b> {pm.heights.reason}
        </Note>
      ) : (
        <>
          <Note>The bottom edge of each course above a level joint, measured up from the floor{ledger !== undefined ? ' and from the ledger' : ''}.</Note>
          <table className="mt-1 w-full border-collapse" data-testid="heights-table">
            <thead>
              <tr className="border-b-2 border-black">
                <th className={th}>From the floor</th>
                {ledger !== undefined && <th className={th}>From the ledger</th>}
              </tr>
            </thead>
            <tbody>
              {[...pm.heights.marks].reverse().map((m, i) => {
                const onLedger = m.fromLedger !== undefined && Math.abs(m.fromLedger) < 0.05;
                return (
                  <tr key={i} className={onLedger ? 'bg-red-50 font-bold' : i % 2 ? 'bg-neutral-50' : ''}>
                    <td className={td}>
                      {f(m.height)}
                      {m.band && <span className="block font-sans text-[13px] font-semibold text-neutral-700">{m.band === 'bottom' ? 'Band, bottom edge' : 'First course on the band'}</span>}
                    </td>
                    {ledger !== undefined && (
                      <td className={td}>{onLedger ? <span className="font-sans text-red-700">Ledger</span> : `${m.fromLedger! > 0 ? '+' : '−'}${f(Math.abs(m.fromLedger!))}`}</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      <h4 className="mt-3 text-[16px] font-bold">Across the wall</h4>
      {pm.across.status === 'none' ? (
        <Note>
          <b>Not available for this pattern.</b> {pm.across.reason}
        </Note>
      ) : (
        <>
          <Note>
            {pm.across.status === 'course' ? (
              <>
                <b>These joints are staggered</b> — every course is shifted. Listed for the course whose bottom is {f(pm.across.courseAt ?? 0)} up
                {pm.across.courseAt === ledger ? ' (on the ledger)' : ''}.
              </>
            ) : (
              'Every plumb joint, from the wall’s plumb line and its edges.'
            )}
          </Note>
          <table className="mt-1 w-full border-collapse" data-testid="across-table">
            <thead>
              <tr className="border-b-2 border-black">
                <th className={th}>From left edge</th>
                <th className={th}>From plumb</th>
                <th className={th}>From right edge</th>
              </tr>
            </thead>
            <tbody>
              {pm.across.marks.map((m, i) => (
                <tr key={i} className={m.fromPlumb === 0 ? 'bg-red-50 font-bold' : i % 2 ? 'bg-neutral-50' : ''}>
                  <td className={td}>{f(m.fromLeft)}</td>
                  <td className={td}>
                    {m.fromPlumb === 0 ? (
                      <span className="font-sans text-red-700">Plumb</span>
                    ) : (
                      <>
                        {f(Math.abs(m.fromPlumb))} <span className="font-sans text-[13px] text-neutral-600">{m.fromPlumb < 0 ? 'left' : 'right'}</span>
                      </>
                    )}
                  </td>
                  <td className={td}>{f(m.fromRight)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

/**
 * 021 R3 — running measurements: every grout joint from each start line (a
 * floor) or up and across each wall (a run), to mark a tape or story pole.
 * The numbers are `jointMarks` / `runJointMarks`; this only formats them.
 */
export default function MarksView({ job, system }: { job: JobData; system: MeasurementSystem }) {
  if (job.floor) {
    const { room, isPlan, marks } = job.floor;
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        {marks.map((l, i) => (
          <LineCard key={l.id} l={l} line={room.setOut.lines[i]} system={system} finish={isPlan} />
        ))}
        <p className="text-[14px] text-neutral-700 lg:col-span-2">
          Joint centres, from the tiles the layout placed. Rounded to {system === 'metric' ? '1 mm' : '1/16 in'} for display only — no error
          builds up along the tape. Check against the room before setting.
        </p>
      </div>
    );
  }
  if (job.stair) return <StairMarks f={job.stair.flight} l={job.stair.layout} system={system} />;
  if (job.run) {
    const { run, setOut, marks } = job.run;
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        {setOut.ledger !== undefined && (
          <p className="text-[16px] lg:col-span-2">
            Ledger at <b className="font-mono">{formatWithUnit(setOut.ledger, wallDisplay(system))}</b> above the floor.
          </p>
        )}
        {marks.map((pm) => (
          <PanelCard key={pm.panelId} pm={pm} index={run.panels.findIndex((p) => p.id === pm.panelId)} ledger={setOut.ledger} system={system} />
        ))}
      </div>
    );
  }
  return null;
}
