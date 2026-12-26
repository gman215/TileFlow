import React from 'react';
import { FT2, HEAT_SYSTEMS, heatChoices, type HeatSpec, type HeatSystemId, type KeepOut, type KeepOutKind } from '@tileflow/geometry';
import { useHeat } from '../../hooks/useHeat';
import { MAX_KEEP_OUTS, MAX_SIZES, newKeepOut, offFloor, within } from '../../store/heat';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { HEAT_DECIDES, HEAT_ZONE_NOTE, heatText, KEEP_OUT_NAMES, showerCondition, spacingName } from '../../utils/heat';
import { formatArea, roomDisplay, tileDisplay } from '../../utils/measurements';
import DimensionField from './DimensionField';

const btn = (on: boolean) => `seg px-2 py-1.5 text-[11px] coarse:min-h-12 coarse:min-w-12 coarse:px-3 ${on ? 'seg-active' : 'seg-idle'}`;
const touch = 'coarse:min-h-12 coarse:[&_input]:min-h-12';
const amber = 'rounded-lg border border-amber-500/50 bg-amber-50 p-2 text-[11px] leading-snug text-amber-800';
const muted = 'text-[10px] leading-snug text-ink-muted';
const SELECT = 'mt-0.5 w-full rounded border border-hairline bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-ink coarse:min-h-12';
const SYSTEMS: Record<HeatSystemId, string> = {
  'cable-schluter': 'Cable in a membrane — Schluter DITRA-HEAT',
  'cable-warmup': 'Cable in a membrane — Warmup DCM-PRO',
  'mesh-nuheat': 'Mat on mesh — Nuheat Mesh',
  'own-cable': 'My own cable, by its box',
  'own-mat': 'My own mat, by its box',
};

/** A plain number, kept when the field is left. */
function NumberField({ label, value, onChange, max }: { label: string; value: number | null; onChange: (n: number) => void; max: number }) {
  const shown = value === null ? '' : String(Math.round(value * 100) / 100);
  return (
    <label className="block min-w-0 flex-1 text-[11px] text-ink-muted">
      {label}
      <input
        key={shown}
        type="text"
        inputMode="decimal"
        className={SELECT}
        defaultValue={shown}
        onBlur={(e) => {
          const n = Number(e.target.value.replace(',', '.'));
          if (e.target.value.trim() && Number.isFinite(n) && n > 0 && n <= max) {
            if (e.target.value.trim() !== shown) onChange(n);
          } else e.target.value = shown;
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </label>
  );
}

/** The sizes on the user's own boxes. A row still being typed is not in the project yet. */
function OwnSizes({ heat, save }: { heat: HeatSpec; save: (sizes: NonNullable<HeatSpec['sizes']>) => void }) {
  const imperial = useTileFlowStore((s) => s.system) === 'imperial';
  const [draft, setDraft] = React.useState<{ area?: number; watts?: number } | null>(null);
  const per = imperial ? FT2 : 1e6;
  const sizes = heat.sizes ?? [];
  const rows = draft || !sizes.length ? [...sizes, null] : sizes;
  const word = heat.system === 'own-cable' ? 'cable' : 'mat';
  const add = (d: { area?: number; watts?: number }) => {
    const next = { ...draft, ...d };
    if (next.area && next.watts) {
      setDraft(null);
      save([...sizes, { areaMm2: next.area * per, watts: next.watts }]);
    } else setDraft(next);
  };
  return (
    <div className="space-y-1.5" data-testid="heat-own-sizes">
      <p className={muted}>The area and watts printed on the box, for each size you can get.</p>
      {rows.map((z, i) => (
        <div key={i} className="flex items-end gap-1.5" data-testid="heat-own-size">
          <NumberField label={`Area, ${imperial ? 'ft²' : 'm²'}`} value={z ? z.areaMm2 / per : draft?.area ?? null} max={imperial ? 5000 : 500} onChange={(n) => (z ? save(sizes.map((x, k) => (k === i ? { ...x, areaMm2: n * per } : x))) : add({ area: n }))} />
          <NumberField label="Watts" value={z ? z.watts : draft?.watts ?? null} max={100000} onChange={(n) => (z ? save(sizes.map((x, k) => (k === i ? { ...x, watts: n } : x))) : add({ watts: n }))} />
          <button className={btn(false)} aria-label={`Remove ${word} size ${i + 1}`} disabled={!z && !draft} onClick={() => (z ? save(sizes.filter((_, k) => k !== i)) : setDraft(null))}>×</button>
        </div>
      ))}
      {!draft && sizes.length > 0 && sizes.length < MAX_SIZES && <button className={`w-full ${btn(false)}`} onClick={() => setDraft({})}>+ Another size</button>}
    </div>
  );
}

/**
 * 044 — electric heating under the floor being edited: the system, what it
 * stays clear of, and what fits. Every figure is the engine's (`heatPlan`).
 */
export default function HeatPanel() {
  const room = useTileFlowStore((s) => s.room);
  const plan = useTileFlowStore((s) => s.plan);
  const active = useTileFlowStore((s) => s.plan?.rooms.find((r) => r.id === s.activeRoomId));
  const laid = useTileFlowStore((s) => !s.plan || (s.activeRoomId ? s.derived?.rooms.get(s.activeRoomId)?.status === 'ok' : false));
  const system = useTileFlowStore((s) => s.system);
  const setHeat = useTileFlowStore((s) => s.setHeat);
  const fit = useHeat();
  if (!laid) return null;
  const heat = room.heat;
  const on = Boolean(heat?.on);

  const head = (
    <div className="flex items-start justify-between gap-2">
      <div>
        <h3 className="section-header">Floor heating{plan && active ? ` — ${active.name}` : ''}</h3>
        <p className={`mt-0.5 ${muted}`}>Electric cable or mats under the tile. Water heating is not covered.</p>
      </div>
      <button className={`shrink-0 ${btn(on)}`} aria-pressed={on} aria-label="Floor heating" data-testid="heat-toggle" onClick={() => setHeat({ on: !on })}>
        {on ? '✓ On' : '+ Add'}
      </button>
    </div>
  );
  const shell = 'space-y-2.5 px-4 py-4';
  if (!heat || !on) return <section className={shell} aria-label="Floor heating" data-testid="heat-panel">{head}</section>;

  const { system: s, volts, spacing, clearance } = heatChoices(heat);
  const keepOuts = heat.keepOuts ?? [];
  const set = (i: number, k: Partial<KeepOut>) => setHeat({ keepOuts: keepOuts.map((x, n) => (n === i ? within({ ...x, ...k }, room) : x)) });
  const rd = roomDisplay(system);
  const td = tileDisplay(system);
  const t = fit && heatText(fit, heat, system);
  const condition = showerCondition(heat.system);
  const word = s.kind === 'cable' ? 'cable' : 'mat';

  return (
    <section className={shell} aria-label="Floor heating" data-testid="heat-panel">
      {head}
      <label className="block text-[11px] text-ink-muted">
        System
        <select className={SELECT} value={heat.system} data-testid="heat-system" onChange={(e) => setHeat({ system: e.target.value as HeatSystemId })}>
          {HEAT_SYSTEMS.map((x) => <option key={x.id} value={x.id}>{SYSTEMS[x.id]}</option>)}
        </select>
      </label>
      {s.volts.length > 1 ? (
        <div className="flex items-center gap-1" role="group" aria-label="Voltage">
          <span className="w-[84px] shrink-0 text-[10px] font-semibold text-ink-muted">Voltage</span>
          {s.volts.map((v) => <button key={v} className={`flex-1 ${btn(volts === v)}`} aria-pressed={volts === v} onClick={() => setHeat({ volts: v })}>{v} V</button>)}
        </div>
      ) : (
        <p className={muted}>Sizes here are for {s.volts[0]} V.</p>
      )}
      {s.spacings.length > 1 && (
        <label className="block text-[11px] text-ink-muted">
          Between two runs of cable
          <select className={SELECT} value={spacing ?? ''} data-testid="heat-spacing" onChange={(e) => setHeat({ spacing: e.target.value as HeatSpec['spacing'] })}>
            {s.spacings.map((x) => <option key={x} value={x}>{spacingName(x, s.id)}</option>)}
          </select>
          <span className={`mt-0.5 block ${muted}`}>Closer runs are warmer, and the same cable covers less floor.</span>
        </label>
      )}
      {!s.maker && <OwnSizes key={heat.system} heat={heat} save={(sizes) => setHeat({ sizes })} />}

      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold text-ink-muted">Keep the heat clear of</p>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(KEEP_OUT_NAMES) as KeepOutKind[]).map((k) => (
            <button key={k} className={btn(false)} disabled={keepOuts.length >= MAX_KEEP_OUTS} data-testid={`heat-add-${k}`} aria-label={`Add ${KEEP_OUT_NAMES[k].toLowerCase()}`} onClick={() => setHeat({ keepOuts: [...keepOuts, newKeepOut(k, room, system, keepOuts)] })}>
              + {KEEP_OUT_NAMES[k]}
            </button>
          ))}
        </div>
        {keepOuts.map((k, i) => {
          const name = `${KEEP_OUT_NAMES[k.kind]} ${i + 1}`;
          const field = (label: string, key: 'width' | 'height' | 'x' | 'y', title: string) => (
            <DimensionField label={label} mm={k[key]} {...rd} minMM={key === 'x' || key === 'y' ? 0 : 25} onChangeMM={(mm) => set(i, { [key]: Math.min(100000, Math.max(key === 'x' || key === 'y' ? 0 : 25, mm)) })} className={`min-w-0 flex-1 ${touch}`} title={`${name}: ${title}`} keypadLabel={`${name}, ${title}`} />
          );
          return (
            <div key={i} className="space-y-1 rounded-lg border border-hairline p-1.5" role="group" aria-label={name} data-testid="heat-keep-out">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-medium text-ink">{KEEP_OUT_NAMES[k.kind]}</span>
                <span className="flex gap-1">
                  <button className={btn(false)} aria-label={`Turn ${name}`} onClick={() => set(i, { width: k.height, height: k.width })}>Turn</button>
                  <button className={btn(false)} aria-label={`Remove ${name}`} onClick={() => setHeat({ keepOuts: keepOuts.filter((_, n) => n !== i) })}>×</button>
                </span>
              </div>
              <div className="flex gap-1.5">{field('Wide', 'width', 'size across the drawing')}{field('Deep', 'height', 'size down the drawing')}</div>
              {offFloor(k, room) && <p className={amber} data-testid="heat-off-floor">This is off the floor now. Drag it back, type where it is, or remove it.</p>}
              <div className="flex gap-1.5">{field('Left', 'x', 'from the left side of the room')}{field('Top', 'y', 'from the top of the room')}</div>
            </div>
          );
        })}
        <p className={muted}>{keepOuts.length ? 'Drag them on the drawing, or type where they are.' : 'Vanities, tubs, islands and anything else that stands flat on the floor must not have heat under them.'}</p>
        <DimensionField label="Clearance" mm={clearance} {...td} minMM={s.clearance} onChangeMM={(mm) => setHeat({ clearance: Math.min(1000, mm) > s.clearance + 0.5 ? Math.min(1000, mm) : undefined })} className={touch} title={`From walls and fixtures; ${s.maker ? 'the maker asks for' : 'usually'} at least ${system === 'imperial' ? '2 in' : '51 mm'}`} />
        <p className={muted}>From every wall and fixture. {s.maker ? `${s.maker.split(' ')[0]}’s document asks for 2 in (50 mm).` : 'Use at least what your maker asks for.'}</p>
      </div>

      {room.shower && (
        condition ? (
          <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-ink coarse:min-h-12 coarse:items-center">
            <input type="checkbox" className="mt-0.5 shrink-0 coarse:h-6 coarse:w-6" checked={Boolean(heat.shower)} data-testid="heat-shower" onChange={(e) => setHeat({ shower: e.target.checked || undefined })} />
            <span>Heat this sloped shower floor too. <span className="text-ink-muted">{condition}</span></span>
          </label>
        ) : (
          <p className={muted}>A sloped shower floor is not heated with a {word} of your own: this app has no maker’s conditions for it.</p>
        )
      )}

      {t && fit && (
        <div role="status" className="space-y-1 rounded-lg border border-hairline bg-[#F7F6F3] p-2 text-[11px] leading-snug text-ink" data-testid="heat-figures">
          {t.heated && <b className="block" data-testid="heat-heated">{t.heated}</b>}
          {t.picks.length > 0 && <ul data-testid="heat-picks">{t.picks.map((p) => <li key={p}>{p}</li>)}</ul>}
          {t.load && <span className="block" data-testid="heat-load">{t.load}, on {fit.thermostats} {fit.thermostats === 1 ? 'thermostat' : 'thermostats'}. For the electrician.</span>}
          {fit.zone.status === 'ok' && <span className="block text-ink-muted" data-testid="heat-zone">{t.zone}{t.heated ? `. A ${word} cannot be cut, so the next size down is used` : ''}.</span>}
          {t.notes.map((n) => <p key={n} className={amber} data-testid="heat-note">{n}</p>)}
        </div>
      )}
      {(fit?.single || heat.one) && (
        <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-ink-muted coarse:min-h-12 coarse:items-center">
          <input type="checkbox" className="mt-0.5 shrink-0 coarse:h-6 coarse:w-6" checked={Boolean(heat.one)} data-testid="heat-one" onChange={(e) => setHeat({ one: e.target.checked || undefined })} />
          <span>Only one {word} in each part of the floor{fit?.single ? `: ${formatArea(fit.single.heatedMm2, system)} heated instead` : ''}.</span>
        </label>
      )}
      {s.sensor === 'two-with-cable' ? (
        <p className={muted}>Each {word} comes with two floor sensors; the maker asks for both to be laid, one as a spare.</p>
      ) : (
        <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-ink-muted coarse:min-h-12 coarse:items-center">
          <input type="checkbox" className="mt-0.5 shrink-0 coarse:h-6 coarse:w-6" checked={Boolean(heat.spare)} data-testid="heat-spare" onChange={(e) => setHeat({ spare: e.target.checked || undefined })} />
          <span>Buy a spare floor sensor, to lay beside the first.</span>
        </label>
      )}
      <p className={muted} data-testid="heat-decides">{HEAT_ZONE_NOTE} {HEAT_DECIDES}</p>
    </section>
  );
}
