import React from 'react';
import { stairJoints, type StairFlight, type StairLayout } from '@tileflow/geometry';
import type { MeasurementSystem } from '../../utils/measurements';
import { faceText, stairLength } from '../../utils/stairText';

const th = 'px-2 py-2 text-left text-[13px] font-semibold uppercase tracking-wide text-neutral-700';
const td = 'px-2 py-2 font-mono text-[16px] align-top';

/** 042 — a story pole for one step: joints across from its left edge, and back from the nose. */
export default function StairMarks({ f, l, system }: { f: StairFlight; l: StairLayout; system: MeasurementSystem }) {
  const mm = (x: number) => stairLength(x, system);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <p className="text-[16px] lg:col-span-2">
        The same marks on every step. The middle of the width is <b className="font-mono">{mm(f.width / 2)}</b> from either side{f.shift ? `; the tiles start ${mm(Math.abs(f.shift))} to the ${f.shift < 0 ? 'left' : 'right'} of it` : ''}.
      </p>
      {l.faces.map((face) => {
        const j = stairJoints(face);
        const front = face.kind === 'tread' ? 'nose' : 'top';
        return (
          <section key={face.id} className="rounded-lg border-2 border-black p-3" data-testid={`marks-${face.id}`}>
            <h3 className="text-[18px] font-bold">{faceText(face, system)}</h3>
            {!j ? (
              <p className="mt-2 text-[15px]"><b>Running measurements are not available for this pattern.</b> Set it out from the middle of the {front}.</p>
            ) : (
              <>
                {j.staggered && <p className="mt-2 text-[15px]"><b>These joints are staggered.</b> Listed for the course at the {front}.</p>}
                {j.across.length === 0 ? (
                  <p className="mt-2 text-[15px]">No joints across: one tile covers the width.</p>
                ) : (
                  <table className="mt-2 w-full border-collapse">
                    <thead>
                      <tr className="border-b-2 border-black">
                        <th className={th}>From left</th>
                        <th className={th}>From the middle</th>
                        <th className={th}>From right</th>
                      </tr>
                    </thead>
                    <tbody>
                      {j.across.map((m, i) => (
                        <tr key={i} className={Math.abs(m.fromMiddle) < 0.05 ? 'bg-red-50 font-bold' : i % 2 ? 'bg-neutral-50' : ''}>
                          <td className={td}>{mm(m.fromLeft)}</td>
                          <td className={td}>{Math.abs(m.fromMiddle) < 0.05 ? <span className="font-sans text-red-700">Middle</span> : `${mm(Math.abs(m.fromMiddle))} ${m.fromMiddle < 0 ? 'left' : 'right'}`}</td>
                          <td className={td}>{mm(face.width - m.fromLeft)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-2 text-[15px]">
                  {j.deep.length ? `Joints ${face.kind === 'tread' ? 'back from the nose' : 'down from the top'}: ${j.deep.map(mm).join(', ')}.` : `One course ${face.kind === 'tread' ? 'from nose to back' : 'high'}.`}
                </p>
              </>
            )}
          </section>
        );
      })}
      <p className="text-[14px] text-neutral-700 lg:col-span-2">Joint centres, from the tiles the layout placed, rounded for display only. Check every step before setting: built stairs are seldom all the same.</p>
    </div>
  );
}
