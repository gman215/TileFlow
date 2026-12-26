import React from 'react';
import type { RunOption, RunVariant, WallRun } from '@tileflow/geometry';
import { isCurrentChange } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useRunOptions } from '../../hooks/useRunOptions';
import OptimizationPanel from '../Controls/OptimizationPanel';
import { formatCut, type Tone } from '../../utils/guide';
import { panelOutline } from '@tileflow/geometry';
import { runCardText, spotWords } from '../../utils/runCheck';
import { formatWaste, type MeasurementSystem } from '../../utils/measurements';
import { TONE_TEXT } from './SetOutStep';

const FULL = '#8FB3D9';
const CUT = '#E0A074';
const THIN = '#E25646';
const WALL = '#26241F';

/**
 * 025 R3 — step 4 for a wall run: where the tiles start, as pictures of these
 * walls laid by the engine. Two choices: along the walls (centre, best fit,
 * restart at corners, a feature) and up them (the ledger). Clicking a card is
 * one change to the run and one undo step.
 */
export default function RunCards() {
  const set = useRunOptions(true);
  const system = useTileFlowStore((s) => s.system);
  const run = set.run;
  if (!run || !set.storedId) return <OptimizationPanel />;
  const storedId = set.storedId;
  const apply = (v: RunVariant) => useTileFlowStore.getState().applyRunChange(storedId, v.change);

  const along = set.variants.filter((v) => v.group === 'along');
  const up = set.variants.filter((v) => v.group === 'up');
  const alongNow = along.find((v) => isCurrentChange(run, v.change));
  const upNow = up.find((v) => isCurrentChange(run, v.change));
  const card = (v: RunVariant | null) => {
    const option = set.options.get(v ? v.id : 'current');
    const text = v
      ? runCardText(v, run.tileConfig, system)
      : { label: 'Now: your own set-out', why: 'Set out from the point you picked in step 2 or below.' };
    return (
      <RunCard
        key={v?.id ?? 'now'}
        id={v?.id ?? 'now'}
        run={run}
        option={option}
        text={text}
        selected={!v || isCurrentChange(run, v.change)}
        pending={!option && set.computing && !set.failed}
        system={system}
        onClick={v ? () => apply(v) : undefined}
      />
    );
  };

  return (
    <div className="space-y-3 px-4 py-4" data-testid="run-cards">
      <h3 className="text-[12px] font-semibold text-ink">Along the walls</h3>
      <div className="grid grid-cols-2 gap-2">
        {!alongNow && card(null)}
        {along.map((v) => card(v))}
      </div>
      {up.length > 0 && (
        <>
          <h3 className="text-[12px] font-semibold text-ink">Up the walls</h3>
          <div className="grid grid-cols-2 gap-2">
            {!upNow && run.startHeight !== undefined && (
              <RunCard
                id="ledger-now"
                run={run}
                option={set.options.get('current')}
                text={{ label: `Now: a ledger at ${formatCut(run.startHeight, system)}`, why: 'The start height you set in step 2.' }}
                selected
                pending={false}
                system={system}
              />
            )}
            {up.map((v) => card(v))}
          </div>
        </>
      )}
      {set.failed && <p className="text-[11px] text-amber-800">The pictures could not be worked out; the choices still apply.</p>}
      <details>
        <summary className="cursor-pointer text-[11px] font-medium text-ink-secondary hover:text-ink coarse:min-h-12 coarse:py-3">More set-out options</summary>
        <p className="mt-2 text-[11px] leading-snug text-ink-muted">
          Set out from a wall, a feature’s edge or a point, and type an exact start height, with the walls in step 2.
        </p>
        <div className="-mx-4">
          <OptimizationPanel />
        </div>
      </details>
    </div>
  );
}

function verdict(o: RunOption, system: MeasurementSystem): { tone: Tone; text: string } {
  const q = o.quality;
  if (q.thin.count > 0) return { tone: 'warn', text: `Thin cuts (${formatCut(q.thin.smallestMm, system)}) at ${spotWords(q.thin.at[0]).replace(/^round /, '')}` };
  if (!q.smallestCut) return { tone: 'good', text: q.slope?.count ? 'Only cuts along the slope' : 'No cut tiles' };
  return { tone: 'good', text: `Smallest cut ${formatCut(q.smallestCut.mm, system)} — fine` };
}

function RunCard({
  id,
  run,
  option,
  text,
  selected,
  pending,
  system,
  onClick,
}: {
  id: string;
  run: WallRun;
  option?: RunOption;
  text: { label: string; why: string };
  selected: boolean;
  pending: boolean;
  system: MeasurementSystem;
  onClick?: () => void;
}) {
  const v = option ? verdict(option, system) : null;
  const body = (
    <>
      <RunPreview run={run} option={option} pending={pending} />
      <span className="mt-1.5 text-[12px] font-semibold leading-tight text-ink">{text.label}</span>
      <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">{text.why}</span>
      {v && <span className={`mt-1 text-[11px] font-medium leading-snug ${TONE_TEXT[v.tone]}`}>{v.text}</span>}
      {option && (
        <span className={`text-[10px] ${option.wastePct > 20 ? 'text-red-700' : option.wastePct > 10 ? 'text-amber-700' : 'text-ink-muted'}`}>
          Waste {formatWaste(option.wastePct)}
        </span>
      )}
    </>
  );
  const cls = `flex flex-col rounded-xl border p-2 text-left transition-colors coarse:min-h-12 ${
    selected ? 'border-ink ring-1 ring-ink' : 'border-hairline hover:bg-[#F7F6F3]'
  }`;
  return onClick ? (
    <button onClick={onClick} aria-pressed={selected} className={cls} data-testid={`runcard-${id}`}>
      {body}
    </button>
  ) : (
    <div className={cls} data-testid={`runcard-${id}`} aria-current="true">
      {body}
    </div>
  );
}

const points = (flat: number[]) => {
  let s = '';
  for (let i = 0; i < flat.length; i += 2) s += `${flat[i]},${flat[i + 1]} `;
  return s;
};

/** The walls unfolded, laid as the card would lay them (engine polygons, run space, y down). */
const RunPreview = React.memo(function RunPreview({ run, option, pending }: { run: WallRun; option?: RunOption; pending: boolean }) {
  const H = Math.max(...run.panels.map((p) => p.height));
  let x0 = 0;
  const walls = run.panels.map((p) => {
    const r = { x: x0, y: H - p.height, w: p.width, h: p.height, features: p.features, outline: p.top ? panelOutline(p).vertices.map((v) => `${x0 + v.x},${H - p.height + v.y}`).join(' ') : null };
    x0 += p.width;
    return r;
  });
  const W = x0;
  const pad = Math.max(W, H) * 0.03;
  const stroke = Math.max(W, H) / 220;
  return (
    <svg viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`} className="h-24 w-full rounded-md bg-[#1B1A18]" preserveAspectRatio="xMidYMid meet" aria-hidden>
      {walls.map((w, i) => (
        w.outline ? <polygon key={i} points={w.outline} fill={WALL} /> : <rect key={i} x={w.x} y={w.y} width={w.w} height={w.h} fill={WALL} />
      ))}
      {option?.preview && (
        <g stroke="#3A3A36" strokeWidth={stroke}>
          {option.preview.full.map((p, i) => (
            <polygon key={`f${i}`} points={points(p)} fill={FULL} />
          ))}
          {option.preview.cut.map((p, i) => (
            <polygon key={`c${i}`} points={points(p)} fill={CUT} />
          ))}
          {option.preview.thin.map((p, i) => (
            <polygon key={`t${i}`} points={points(p)} fill={THIN} />
          ))}
        </g>
      )}
      {walls.map((w, i) => (
        <g key={`o${i}`}>
          {w.features.map((f) =>
            f.round ? (
              <circle key={f.id} cx={w.x + f.x + f.width / 2} cy={H - (f.y + f.height / 2)} r={f.width / 2} fill="none" stroke="rgba(255,255,255,.7)" strokeWidth={stroke} />
            ) : (
              <rect key={f.id} x={w.x + f.x} y={H - f.y - f.height} width={f.width} height={f.height} fill="#111" stroke="rgba(255,255,255,.5)" strokeWidth={stroke} />
            )
          )}
          {w.outline ? <polygon points={w.outline} fill="none" stroke="rgba(255,255,255,.5)" strokeWidth={stroke} /> : <rect x={w.x} y={w.y} width={w.w} height={w.h} fill="none" stroke="rgba(255,255,255,.5)" strokeWidth={stroke} />}
        </g>
      ))}
      {pending && (
        <text x={W / 2} y={H / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(W, H) / 12} fill="rgba(255,255,255,.6)">
          working out…
        </text>
      )}
    </svg>
  );
});
