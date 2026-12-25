import React from 'react';
import type { CurbLayout, MovementJoints, Polygon, Vec2 } from '@tileflow/geometry';
import type { ShowerView } from '../../hooks/useShower';
import type { MeasurementSystem } from '../../utils/measurements';
import { curbText, flagText, jointsNote, mortarText, showerOrderText, riseText, slopeText, suitabilityText, wallName, type WallNames } from '../../utils/shower';
import { setOutLength } from './SetOutSheet';

/**
 * 016 AC-5.4 — the shower and the movement joints on the set-out sheet: lines
 * on the drawing, and a short block in the side column. Every figure is the
 * engine's (`showerSlope`, `tileSuitability`, `movementJoints`).
 */
const pts = (p: Polygon) => p.vertices.map((v) => `${v.x},${v.y}`).join(' ');

export function ShowerSvg({ shower, joints, fs, hair, system }: { shower?: ShowerView; joints?: MovementJoints | null; fs: number; hair: number; system: MeasurementSystem }) {
  const s = shower?.slope;
  const v = s?.outline.vertices ?? [];
  return (
    <g>
      {joints && (
        <g stroke="#a21caf" fill="none">
          {joints.field.flatMap((f, i) =>
            f.segments.map(([a, b], j) => (
              <line key={`j${i}-${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={hair * 5} strokeDasharray={f.throughTiles ? `${fs} ${fs * 0.5}` : undefined} />
            ))
          )}
          {joints.perimeter.map((p, i) => (
            <polygon key={`p${i}`} points={pts(p)} strokeWidth={hair * 4} strokeDasharray={`${fs * 0.3} ${fs * 0.3}`} />
          ))}
        </g>
      )}
      {s && (
        <g>
          {s.lines.map((l) => (
            <line key={l.corner} x1={l.from.x} y1={l.from.y} x2={l.to.x} y2={l.to.y} stroke="#0369a1" strokeWidth={hair * 4} strokeDasharray={`${fs * 0.6} ${fs * 0.3}`} />
          ))}
          {s.curb && <line x1={v[s.curb.wall].x} y1={v[s.curb.wall].y} x2={v[(s.curb.wall + 1) % v.length].x} y2={v[(s.curb.wall + 1) % v.length].y} stroke="#7c3aed" strokeWidth={hair * 14} />}
          {s.footprint.vertices.length >= 3 && <polygon points={pts(s.footprint)} fill="#1f2937" stroke="#fff" strokeWidth={hair * 2} />}
          {s.ok && 'at' in s.drain && (
            <text x={s.drain.at.x} y={s.drain.at.y + fs * 3} fontSize={fs * 0.9} textAnchor="middle" fontWeight={700} fill="#0c4a6e" stroke="#fff" strokeWidth={fs * 0.25} paintOrder="stroke">
              Drain 0 · walls +{riseText(s.rise, system)}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

export function ShowerRows({ shower, curb, joints, inTubes, system, rect, from, Row, h3 }: {
  shower?: ShowerView;
  /** 039 — its curb's tile, on the next page */
  curb?: CurbLayout;
  joints?: MovementJoints | null;
  /** 040 — the sealant is on the job's materials page, in tubes */
  inTubes?: boolean;
  system: MeasurementSystem;
  rect: WallNames;
  /** Where the left and top walls are: distances are taken from there */
  from: Vec2;
  Row: (p: { k: string; v: React.ReactNode }) => React.ReactElement;
  h3: React.CSSProperties;
}) {
  if (!shower && !joints) return null;
  const s = shower?.slope;
  const d = s && 'at' in s.drain ? s.drain.at : null;
  return (
    <>
      {s && (
        <>
          <div style={h3}>Shower floor</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <Row
                k="Drain"
                v={d ? `Centre, ${setOutLength(d.x - from.x, system)} from the left wall · ${setOutLength(d.y - from.y, system)} from the top wall` : 'Linear — the channel as drawn'}
              />
              {s.ok && <Row k="Slope" v={`${slopeText(s.minSlope, system)}${s.maxSlope > s.minSlope + 1e-9 ? ` – ${slopeText(s.maxSlope, system)}` : ''}; walls level at +${riseText(s.rise, system)}`} />}
              {s.curb && <Row k="Curb" v={`${wallName(s.curb.wall, rect).replace(/^the /, '')}, top ${riseText(s.curb.aboveDrain, system)} above the drain`} />}
              {curb && <Row k="Curb tile" v={curbText(curb, system)} />}
              {s.ok && <Row k="Mortar" v={mortarText(s.volume, system).text} />}
              {s.ok && <Row k="Also order" v={showerOrderText(s, inTubes ? null : joints ?? null, system)} />}
              {shower?.suit && <Row k="Tile" v={suitabilityText(shower.suit, system).text} />}
              {s.flags.map((f, i) => (
                <Row key={i} k={i === 0 ? 'Check' : ''} v={flagText(f, system, rect).text} />
              ))}
            </tbody>
          </table>
          {s.lines.length > 0 && (
            <p style={{ fontSize: '6.8pt', color: '#78716c', margin: '1mm 0 0' }}>
              Blue dashes: snap lines from the drain to each corner — the planes fold there. Walls are level; the floor falls to the drain.
            </p>
          )}
        </>
      )}
      {joints && (
        <>
          <div style={h3}>Movement joints</div>
          <p style={{ fontSize: '7pt', margin: 0 }}>{jointsNote(joints, system)}</p>
        </>
      )}
    </>
  );
}
