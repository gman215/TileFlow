import React from 'react';
import { heatChoices, type HeatPlan, type Polygon, type Room, type Vec2 } from '@tileflow/geometry';
import { HEAT_DECIDES, HEAT_ZONE_NOTE, heatText, KEEP_OUT_NAMES } from '../../utils/heat';
import { formatWithUnit, tileDisplay, type MeasurementSystem } from '../../utils/measurements';
import { setOutLength } from './SetOutSheet';

/** 044 — the heated zone on the set-out sheet: on the drawing, and a short block in the side column. The engine's figures (`heatPlan`). */
const ring = (p: Polygon) => `M${p.vertices.map((v) => `${v.x},${v.y}`).join('L')}Z`;

export function HeatSvg({ heat, room, fs, hair }: { heat: HeatPlan; room: Room; fs: number; hair: number }) {
  return (
    <g data-testid="sheet-heat-zone">
      {heat.zone.parts.map((p, i) => (
        <path key={i} d={[p.outline, ...p.holes].map(ring).join('')} fillRule="evenodd" fill="#f97316" fillOpacity={0.16} stroke="#ea580c" strokeWidth={hair * 4} strokeDasharray={`${fs * 0.7} ${fs * 0.35}`} />
      ))}
      {(room.heat?.keepOuts ?? []).map((k, i) => (
        <g key={i}>
          <rect x={k.x} y={k.y} width={k.width} height={k.height} fill="#fff" fillOpacity={0.75} stroke="#334155" strokeWidth={hair * 4} />
          <text x={k.x + k.width / 2} y={k.y + k.height / 2} fontSize={Math.min(fs, Math.min(k.width, k.height) / 2)} textAnchor="middle" dominantBaseline="central" fontWeight={700} fill="#334155">{KEEP_OUT_NAMES[k.kind]}</text>
        </g>
      ))}
    </g>
  );
}

export function HeatRows({ heat, room, from, system, Row, h3 }: {
  heat: HeatPlan;
  room: Room;
  /** Where the left and top walls are: distances are taken from there */
  from: Vec2;
  system: MeasurementSystem;
  Row: (p: { k: string; v: React.ReactNode }) => React.ReactElement;
  h3: React.CSSProperties;
}) {
  const spec = room.heat!;
  const t = heatText(heat, spec, system);
  const { clearance } = heatChoices(spec);
  const len = (mm: number) => setOutLength(mm, system);
  return (
    <div data-testid="sheet-heat">
      <div style={h3}>Floor heating</div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          {t.heated && <Row k="Heated" v={t.heated} />}
          {t.picks.map((p, i) => <Row key={p} k={i === 0 ? 'Lay' : ''} v={p} />)}
          {t.load && <Row k="Load" v={`${t.load}, for the electrician`} />}
          <Row k="Clear by" v={`${formatWithUnit(clearance, tileDisplay(system))} from walls and fixtures`} />
          {(spec.keepOuts ?? []).map((k, i) => (
            <Row key={i} k={KEEP_OUT_NAMES[k.kind]} v={`${len(k.width)} × ${len(k.height)}; ${len(k.x - from.x)} from the left wall, ${len(k.y - from.y)} from the top`} />
          ))}
          {t.notes.map((n) => <Row key={n} k="Check" v={n} />)}
        </tbody>
      </table>
      <p style={{ fontSize: '6.8pt', color: '#78716c', margin: '1mm 0 0' }}>{HEAT_ZONE_NOTE} {HEAT_DECIDES}</p>
    </div>
  );
}
