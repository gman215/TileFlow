import React, { useMemo } from 'react';
import {
  DEFAULT_CHANNEL_WIDTH,
  DEFAULT_CURB_HEIGHT,
  polygonCentroid,
  DEFAULT_MAX_RISE,
  EJ171,
  SLOPE_RANGE,
  showerOutline,
  wallsOf,
  type Exposure,
  type ShowerFloor,
} from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { defaultShower, effectiveSetOut } from '../../store/shower';
import { exposureFor, useJointPrefs } from '../../store/showerPrefs';
import { useMovementJoints, useShower } from '../../hooks/useShower';
import { roomDisplay, tileDisplay } from '../../utils/measurements';
import { flagText, jointsNote, mortarText, riseText, slopeText, suitabilityText, wallName, type ShowerTone } from '../../utils/shower';
import DimensionFieldBase from './DimensionField';

/** 016 AC-5.7 — the shower's size fields stand 48 px tall under a finger. */
function DimensionField({ touchTall: _t, className = '', ...props }: React.ComponentProps<typeof DimensionFieldBase> & { touchTall?: boolean }) {
  return <DimensionFieldBase {...props} className={`${className} coarse:[&_input]:min-h-12`} />;
}

const TONE: Record<ShowerTone, string> = { good: 'bg-green-600', warn: 'bg-amber-500', bad: 'bg-red-600' };

/**
 * 016 — the shower floor: drain, grate set-out, slope, curb, and what the
 * engine makes of them (rise, slopes, mortar, flags, the tile); and the
 * movement-joint overlay, which works on any floor. Single room only.
 */
export default function ShowerFloorPanel() {
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const room = useTileFlowStore((s) => s.room);
  const system = useTileFlowStore((s) => s.system);
  const setShower = useTileFlowStore((s) => s.setShower);
  const moveDrain = useTileFlowStore((s) => s.moveDrain);
  const alignment = useTileFlowStore((s) => s.alignment);
  const view = useShower();
  const shower = room.shower;
  const rect = !room.shape;
  const walls = useMemo(() => wallsOf(showerOutline(room)), [room]);
  const len = roomDisplay(system);
  const small = tileDisplay(system);

  if (inPlan) return null;

  const patch = (p: Partial<ShowerFloor>) => shower && setShower({ ...shower, ...p });
  const seg = (active: boolean) => `seg px-2 py-1 text-[11px] coarse:min-h-12 ${active ? 'seg-active' : 'seg-idle'}`;
  const wallLabel = (i: number) => {
    const n = wallName(i, rect).replace(/^the /, '');
    return n.charAt(0).toUpperCase() + n.slice(1);
  };

  return (
    <section className="space-y-3 px-4 py-4" aria-label="Shower floor" data-testid="shower-panel">
      <div className="flex items-center justify-between gap-2">
        <h3 className="section-header">Shower floor</h3>
        {shower && (
          <button onClick={() => setShower(null)} className="text-[11px] text-ink-muted hover:text-ink hover:underline coarse:min-h-12" data-testid="shower-remove">
            Make it a flat floor
          </button>
        )}
      </div>

      {!shower ? (
        <button
          onClick={() => setShower(defaultShower(room, system))}
          className="w-full rounded-lg border border-hairline px-3 py-2 text-left hover:bg-[#F7F6F3] coarse:min-h-12"
          data-testid="shower-make"
        >
          <div className="text-[12px] font-semibold text-ink">This floor is a shower</div>
          <div className="text-[11px] text-ink-muted">A drain, a slope of ¼ in per ft and a curb — the rise, the cuts to the drain and the mortar are worked out.</div>
        </button>
      ) : (
        <>
          {/* Drain */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-ink-secondary">Drain</div>
            <div className="flex gap-1" role="group" aria-label="Drain kind">
              <button
                className={seg(shower.drain.kind === 'centre')}
                onClick={() => shower.drain.kind !== 'centre' && patch({ drain: defaultShower(room, system).drain })}
                data-testid="drain-centre"
              >
                Centre drain
              </button>
              <button
                className={seg(shower.drain.kind === 'linear')}
                onClick={() =>
                  shower.drain.kind !== 'linear' &&
                  patch({ drain: { kind: 'linear', wall: rect ? 3 : 0, offset: 0, length: walls[rect ? 3 : 0]?.length ?? 900, width: system === 'metric' ? 65 : DEFAULT_CHANNEL_WIDTH } })
                }
                data-testid="drain-linear"
              >
                Linear drain
              </button>
            </div>

            {shower.drain.kind === 'centre' ? (
              (() => {
                // The set-out in force (a step-4 card may have moved the layout off the drain).
                const d = { ...shower.drain, setOut: effectiveSetOut(room, alignment) };
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <DimensionField touchTall label="From left" mm={d.at.x} unit={len.unit} imperialFormat={len.imperialFormat} onChangeMM={(x) => moveDrain({ x, y: d.at.y })} className="flex-1" keypadLabel="Drain from the left wall" />
                      <DimensionField touchTall label="From top" mm={d.at.y} unit={len.unit} imperialFormat={len.imperialFormat} onChangeMM={(y) => moveDrain({ x: d.at.x, y })} className="flex-1" keypadLabel="Drain from the top wall" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <DimensionField touchTall label="Grate" mm={d.size} unit={small.unit} imperialFormat={small.imperialFormat} minMM={25} onChangeMM={(size) => patch({ drain: { ...d, size } })} className="flex-1" />
                      <button
                        onClick={() => moveDrain(room.shape ? polygonCentroid(room.shape.boundary) : { x: room.width / 2, y: room.height / 2 })}
                        className="btn-secondary px-2.5 py-1 text-[11px] coarse:min-h-12"
                        data-testid="drain-centre-it"
                      >
                        Centre the drain
                      </button>
                    </div>
                    <div className="text-[11px] text-ink-muted">Grate set-out — drag the drain on the plan, it snaps to the centre and to tiles.</div>
                    <div className="flex gap-1" role="group" aria-label="Grate set-out">
                      {(['joint', 'tile', 'free'] as const).map((k) => (
                        <button key={k} className={seg((d.setOut ?? 'free') === k)} onClick={() => patch({ drain: { ...d, setOut: k } })} data-testid={`grate-${k}`}>
                          {k === 'joint' ? 'On a joint' : k === 'tile' ? 'Centred on a tile' : 'Free'}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()
            ) : (
              (() => {
                const d = shower.drain;
                return (
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
                      Along
                      <select
                        value={d.wall}
                        onChange={(e) => {
                          const wall = Number(e.target.value);
                          patch({ drain: { ...d, wall, length: Math.min(d.length, walls[wall]?.length ?? d.length) } });
                        }}
                        className="input-field flex-1 py-1 text-[12px] coarse:min-h-12"
                        data-testid="linear-wall"
                      >
                        {walls.map((w) => (
                          <option key={w.index} value={w.index}>
                            {wallLabel(w.index)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <DimensionField touchTall label="From wall" mm={d.offset} unit={len.unit} imperialFormat={len.imperialFormat} onChangeMM={(offset) => patch({ drain: { ...d, offset } })} className="flex-1" title="0 = against the wall; more puts the channel across the floor" />
                      <DimensionField touchTall label="Length" mm={d.length} unit={len.unit} imperialFormat={len.imperialFormat} minMM={100} onChangeMM={(length) => patch({ drain: { ...d, length } })} className="flex-1" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <DimensionField touchTall label="Width" mm={d.width} unit={small.unit} imperialFormat={small.imperialFormat} minMM={20} onChangeMM={(width) => patch({ drain: { ...d, width } })} className="flex-1" />
                      <button onClick={() => patch({ drain: { ...d, length: walls[d.wall]?.length ?? d.length } })} className="btn-secondary px-2.5 py-1 text-[11px] coarse:min-h-12">
                        Wall to wall
                      </button>
                    </div>
                  </div>
                );
              })()
            )}
          </div>

          {/* Slope */}
          <SlopeField slope={shower.slope} metric={system === 'metric'} onChange={(slope) => patch({ slope })} />

          {/* Curb */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-ink-secondary">Curb</div>
            <div className="flex items-center gap-1.5">
              <select
                value={shower.curb ? String(shower.curb.wall) : 'none'}
                onChange={(e) =>
                  patch({ curb: e.target.value === 'none' ? null : { wall: Number(e.target.value), height: shower.curb?.height ?? (system === 'metric' ? 100 : DEFAULT_CURB_HEIGHT) } })
                }
                className="input-field flex-1 py-1 text-[12px] coarse:min-h-12"
                data-testid="curb-wall"
                aria-label="Curb wall"
              >
                <option value="none">None — curbless</option>
                {walls.map((w) => (
                  <option key={w.index} value={w.index}>
                    {wallLabel(w.index)}
                  </option>
                ))}
              </select>
              {shower.curb && (
                <DimensionField touchTall label="High" mm={shower.curb.height} unit={small.unit} imperialFormat={small.imperialFormat} onChangeMM={(height) => patch({ curb: { wall: shower.curb!.wall, height } })} className="w-28" keypadLabel="Curb height" />
              )}
            </div>
            <DimensionField touchTall
              label="Rise limit"
              mm={shower.maxRise ?? DEFAULT_MAX_RISE}
              unit={small.unit}
              imperialFormat={small.imperialFormat}
              minMM={5}
              onChangeMM={(maxRise) => patch({ maxRise })}
              title="Flag the floor when the walls end up higher than this above the drain"
            />
          </div>

          {/* What the engine makes of it */}
          {view && (
            <div className="space-y-1.5 rounded-lg bg-[#F7F6F3] px-3 py-2.5" data-testid="shower-figures">
              {view.slope.ok && (
                <>
                  <div className="text-[12px] font-semibold text-ink" data-testid="shower-rise">
                    Rise at the walls {riseText(view.slope.rise, system)}
                  </div>
                  <div className="text-[11px] text-ink-secondary">
                    Falls {slopeText(view.slope.minSlope, system)}
                    {view.slope.maxSlope > view.slope.minSlope + 1e-9 ? ` to ${slopeText(view.slope.maxSlope, system)}` : ''}
                    {view.slope.curb ? ` · curb top ${riseText(view.slope.curb.aboveDrain, system)} above the drain` : ''}
                  </div>
                  <div className="text-[11px] text-ink-secondary">{mortarText(view.slope.volume, system).text} (with a ¾ in bed at the drain; an estimate)</div>
                </>
              )}
              <ul className="space-y-1">
                {view.slope.flags.map((f, i) => {
                  const t = flagText(f, system, rect);
                  return (
                    <li key={i} className="flex items-start gap-2 text-[11px] leading-snug text-ink" data-testid={`shower-flag-${f.kind}`}>
                      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${TONE[t.tone]}`} aria-hidden />
                      <span>{t.text}</span>
                    </li>
                  );
                })}
                {view.suit && (() => {
                  const t = suitabilityText(view.suit, system);
                  return (
                    <li className="flex items-start gap-2 text-[11px] leading-snug text-ink" data-testid="shower-tile">
                      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${TONE[t.tone]}`} aria-hidden />
                      <span>{t.text}</span>
                    </li>
                  );
                })()}
              </ul>
              {view.slope.flags.some((f) => f.kind === 'steep' || f.kind === 'curb-low') && (
                <p className="text-[10px] text-ink-muted">Slope and curb limits are from the plumbing codes (IRC / UPC) — check your local code.</p>
              )}
            </div>
          )}
        </>
      )}

      <JointsControl />
    </section>
  );
}

/** Slope in in/ft (imperial) or % (metric); typed, clamped to ⅛–1 in/ft. */
function SlopeField({ slope, metric, onChange }: { slope: number; metric: boolean; onChange: (s: number) => void }) {
  const shown = metric ? +(slope * 100).toFixed(2) : +(slope * 12).toFixed(4);
  const [text, setText] = React.useState(String(shown));
  React.useEffect(() => setText(String(shown)), [shown]);
  const commit = () => {
    const v = Number(text.trim().replace(/^(\d+)\/(\d+)$/, (_m, a, b) => String(Number(a) / Number(b))));
    if (!Number.isFinite(v) || v <= 0) return setText(String(shown));
    const s = Math.min(SLOPE_RANGE.max, Math.max(SLOPE_RANGE.min, metric ? v / 100 : v / 12));
    onChange(s);
  };
  const presets = metric ? [2, 2.5, 3] : [0.25, 0.375, 0.5];
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-ink-secondary">Slope to the drain (at the farthest wall)</div>
      <div className="flex items-center gap-1.5">
        <label className="flex flex-1 items-center gap-1 rounded-md border border-hairline bg-white px-2 py-1 coarse:min-h-12">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
            inputMode="decimal"
            className="w-full bg-transparent text-[12px] outline-none"
            aria-label={metric ? 'Slope in percent' : 'Slope in inches per foot'}
            data-testid="shower-slope"
          />
          <span className="text-[11px] text-ink-muted">{metric ? '%' : 'in/ft'}</span>
        </label>
        {presets.map((p) => (
          <button
            key={p}
            onClick={() => onChange(metric ? p / 100 : p / 12)}
            className={`seg px-2 py-1 text-[11px] coarse:min-h-12 ${Math.abs(shown - p) < 1e-3 ? 'seg-active' : 'seg-idle'}`}
          >
            {metric ? `${p}%` : p === 0.25 ? '¼' : p === 0.375 ? '⅜' : '½'}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 016 R4 — movement joints on the plan, for any floor. */
export function JointsControl() {
  const joints = useJointPrefs((s) => s.joints);
  const exposure = useJointPrefs((s) => s.exposure);
  const setPrefs = useJointPrefs((s) => s.set);
  const shower = useTileFlowStore((s) => !!s.room.shower);
  const system = useTileFlowStore((s) => s.system);
  const mj = useMovementJoints();
  const current = exposureFor(exposure, shower);
  return (
    <div className="space-y-1.5 border-t border-divider pt-3" data-testid="joints-control">
      <label className="flex items-center gap-2 text-[12px] font-medium text-ink coarse:min-h-12">
        <input type="checkbox" checked={joints} onChange={(e) => setPrefs({ joints: e.target.checked })} className="h-4 w-4 coarse:h-7 coarse:w-7" data-testid="joints-toggle" />
        Show movement joints (EJ171)
      </label>
      {joints && (
        <>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Exposure">
            {(Object.keys(EJ171) as Exposure[]).map((k) => (
              <button
                key={k}
                onClick={() => setPrefs({ exposure: k })}
                className={`seg px-2 py-1 text-[11px] coarse:min-h-12 ${current === k ? 'seg-active' : 'seg-idle'}`}
                data-testid={`exposure-${k}`}
              >
                {k === 'interior' ? 'Interior' : k === 'wet' ? 'Wet / sun' : 'Exterior'}
              </button>
            ))}
          </div>
          {mj && (
            <p className="text-[11px] leading-snug text-ink-secondary" data-testid="joints-note">
              {jointsNote(mj, system)}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Where the panel sits in the space step: straight under the room size when
 * the floor is a shower (its main controls), under the outline tools when not
 * (one "This floor is a shower" button and the joints toggle).
 */
export function ShowerSlot({ where }: { where: 'top' | 'bottom' }) {
  const shower = useTileFlowStore((s) => !!s.room.shower);
  return shower === (where === 'top') ? <ShowerFloorPanel /> : null;
}
