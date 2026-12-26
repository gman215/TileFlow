import React, { useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useOrderStore } from '../../store/orderStore';
import { useProposalStore } from '../../store/proposalStore';
import type { MeasurementSystem } from '../../utils/measurements';
import { formatWaste } from '../../utils/measurements';
import CountFloor from '../Controls/CountFloor';
import { captureSurfaces, geometrySig, isStale, newId, REGION_SUFFIX } from './capture';
import { planPicture, wallPictures } from './picture';
import { captureStateNow, useCurrentCapture } from './useCapture';
import { effectiveList } from '../../store/priceListStore';
import { fillFromList } from './PricesTab';
import { BeforePhotoEditor } from './BeforeAfter';
import { costOption, formatMoney, optionFigures, orderWords } from './math';
import { sheetsText } from '../../utils/sheets';
import { area, patternName, tileSize } from './format';
import { MAX_OPTIONS, MAX_SURFACES, OPTION_LETTERS, type OptionSurface, type ProposalOption } from './types';

/** "Herringbone, 30 × 60 cm" — from the largest tiled surface, floor or wall. */
function defaultName(surfaces: OptionSurface[], system: MeasurementSystem): string {
  const main = [...surfaces].sort((a, b) => b.areaMm2 - a.areaMm2)[0];
  return main ? `${patternName(main.tile.pattern)}, ${tileSize(main.tile, system)}`.slice(0, 80) : 'Option';
}

export function Swatch({ color, title }: { color: string; title?: string }) {
  return <span title={title ?? color} className="inline-block h-3 w-3 rounded-sm border border-black/20 align-[-1px]" style={{ background: color }} />;
}

/**
 * 022 R1 — options A/B/C, each the design as it was when captured. Change the
 * pattern, tile or look on the canvas, then capture the next one.
 */
export default function OptionsTab({ system }: { system: MeasurementSystem }) {
  const options = useProposalStore((s) => s.options);
  const recommended = useProposalStore((s) => s.recommended);
  const extras = useProposalStore((s) => s.extras);
  const currency = useProposalStore((s) => s.currency);
  const areaUnit = useProposalStore((s) => s.areaUnit);
  const taxPct = useProposalStore((s) => s.taxPct);
  const depositPct = useProposalStore((s) => s.depositPct);
  const { addOption, replaceOption, patchOption, removeOption, moveOption, patch } = useProposalStore.getState();
  const current = useCurrentCapture();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const blocked = current.isComputing
    ? 'Wait for the layout to finish computing.'
    : current.surfaces.length === 0
      ? 'Nothing is tiled yet — lay out a floor or a wall run first.'
      : null;

  async function capture(replaceId?: string) {
    // Read the store at the click, not the render: what is captured is what is on screen.
    if (useTileFlowStore.getState().isComputing) return;
    const state = captureStateNow();
    const { surfaces, skipped } = captureSurfaces(state, useOrderStore.getState());
    if (surfaces.length === 0) return;
    if (surfaces.length > MAX_SURFACES) return setNote(`This design has ${surfaces.length} tiled surfaces and an option holds ${MAX_SURFACES}, so it was not captured. Baseboards, borders and rugs each count as one.`);
    setBusy(replaceId ?? 'new');
    setNote(null);
    try {
      const pictures = { plan: planPicture(state), walls: await wallPictures(state) };
      const taken = { capturedAt: new Date().toISOString(), geometrySig: geometrySig(surfaces), surfaces, pictures };
      // 027 R2 — with My prices, every capture is priced from them (lines changed by hand are kept).
      const list = effectiveList();
      let fillNotes: string[] = [];
      if (replaceId) {
        replaceOption(replaceId, taken);
        const o = useProposalStore.getState().options.find((x) => x.id === replaceId);
        if (list && o) fillNotes = fillFromList(o, list, useProposalStore.getState().areaUnit, system);
      } else {
        const last = useProposalStore.getState().options.at(-1);
        // A new option starts with the last one's prices for the products they share.
        const tile = Object.fromEntries(Object.entries(last?.prices.tile ?? {}).filter(([k]) => surfaces.some((s) => s.product === k)));
        const option: ProposalOption = {
          id: newId('o'),
          name: defaultName(surfaces, system),
          note: '',
          ...taken,
          prices: { tile, labour: last?.prices.labour ?? null, ...(last && last.prices.labourWall !== undefined ? { labourWall: last.prices.labourWall } : {}) },
        };
        // The first option sets the proposal's area unit: your prices' unit, else the app's system.
        if (useProposalStore.getState().options.length === 0) patch({ areaUnit: list ? list.unit : system === 'imperial' ? 'ft2' : 'm2' });
        addOption(option);
        if (list) fillNotes = fillFromList(option, list, useProposalStore.getState().areaUnit, system);
      }
      const floors = surfaces.filter((s) => s.kind === 'floor' && !REGION_SUFFIX.test(s.id)).length;
      const runs = surfaces.filter((s) => s.kind === 'wall' && !REGION_SUFFIX.test(s.id)).length;
      const flights = state.stairs?.length ?? 0;
      setNote(
        `Captured ${[floors ? `${floors} ${floors === 1 ? 'floor' : 'floors'}` : '', runs ? `${runs} wall ${runs === 1 ? 'run' : 'runs'}` : '', flights ? `${flights} ${flights === 1 ? 'flight' : 'flights'} of stairs` : ''].filter(Boolean).join(' and ')}` +
          (skipped ? ` — ${skipped} without a finished layout ${skipped === 1 ? 'was' : 'were'} left out.` : '.') +
          (state.wallRuns.length + flights > 0 && pictures.walls.length === 0 ? ' No 3D picture: this browser has no WebGL.' : '') +
          (list ? ` Priced from My prices.${fillNotes.length ? ' ' + fillNotes.join(' ') : ''}` : '')
      );
    } finally {
      setBusy(null);
    }
  }

  const full = options.length >= MAX_OPTIONS;
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-hairline bg-white p-4">
        <p className="text-[12px] text-ink-secondary">
          An option is the design as it is now: every tiled floor, wall run and flight of stairs with the engine’s counts and a Finish picture. Change the pattern, tile or colours on the canvas, then capture the next one. Up to {MAX_OPTIONS}.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            onClick={() => void capture()}
            disabled={busy !== null || blocked !== null || full}
            title={blocked ?? (full ? `At most ${MAX_OPTIONS} options` : undefined)}
            className="btn-primary py-1.5 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="capture-option"
          >
            {busy === 'new' ? 'Capturing…' : `Capture current design as option ${OPTION_LETTERS[Math.min(options.length, MAX_OPTIONS - 1)]}`}
          </button>
          {blocked && <span className="text-[11px] text-ink-muted">{blocked}</span>}
          {full && !blocked && <span className="text-[11px] text-ink-muted">Three options captured — recapture or delete one to change it.</span>}
        </div>
        <CountFloor className="mt-2 text-[12px] text-ink-secondary" />
        {note && <p className="mt-2 text-[11px] text-ink-secondary" data-testid="capture-note">{note}</p>}
      </div>

      {options.length === 0 ? (
        <p className="text-[12px] text-ink-muted">No options yet.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {options.map((o, i) => {
            const fig = optionFigures(o.surfaces);
            const cost = costOption(o, extras, { areaUnit, taxPct, depositPct });
            const stale = isStale(o, current.geometry);
            const rec = recommended === o.id;
            return (
              <div key={o.id} className={`flex flex-col rounded-lg border bg-white ${rec ? 'border-ink' : 'border-hairline'}`} data-testid={`option-card-${OPTION_LETTERS[i]}`}>
                <div className="relative aspect-[4/3] overflow-hidden rounded-t-lg bg-[#F0EFEB]">
                  {o.pictures.plan ? <img src={o.pictures.plan} alt={`Option ${OPTION_LETTERS[i]} floor`} className="h-full w-full object-contain" /> : <div className="p-4 text-[11px] text-ink-muted">No floor picture</div>}
                  <span className="absolute left-2 top-2 rounded bg-ink px-2 py-0.5 text-[12px] font-bold text-white">{OPTION_LETTERS[i]}</span>
                  {rec && <span className="absolute right-2 top-2 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">Recommended</span>}
                </div>
                {o.pictures.walls.length > 0 && (
                  <div className="flex gap-1 border-b border-hairline p-1">
                    {o.pictures.walls.map((w) => (
                      <img key={w.name} src={w.url} alt={`${w.name} in 3D`} title={w.name} className="h-14 flex-1 rounded object-contain" />
                    ))}
                  </div>
                )}
                <div className="flex-1 space-y-2 p-3">
                  <input value={o.name} maxLength={80} onChange={(e) => patchOption(o.id, { name: e.target.value })} aria-label={`Option ${OPTION_LETTERS[i]} name`} className="input-field py-1 text-[13px] font-semibold" />
                  <input value={o.note} maxLength={200} placeholder="One line for the client (optional)" onChange={(e) => patchOption(o.id, { note: e.target.value })} aria-label={`Option ${OPTION_LETTERS[i]} note`} className="input-field py-1 text-[11px]" />
                  {stale && (
                    <p className="rounded bg-amber-100 px-2 py-1 text-[11px] text-amber-900" data-testid="option-stale">
                      The design has changed since this was captured — recapture.
                    </p>
                  )}
                  <dl className="grid grid-cols-2 gap-x-2 text-[11px]">
                    <dt className="text-ink-muted">Area</dt>
                    <dd className="text-right font-mono">{area(fig.areaMm2, system)}</dd>
                    <dt className="text-ink-muted">Tiles placed</dt>
                    <dd className="text-right font-mono" data-testid="option-placed">{fig.placed}</dd>
                    <dt className="text-ink-muted">Order</dt>
                    <dd className="text-right font-mono" data-testid="option-order">{orderWords(fig)}</dd>
                    <dt className="text-ink-muted">Boxes</dt>
                    <dd className="text-right font-mono">{fig.boxes ?? '—'}</dd>
                    <dt className="text-ink-muted">Waste</dt>
                    <dd className="text-right font-mono">{formatWaste(fig.wastePct)}</dd>
                  </dl>
                  <ul className="space-y-0.5 text-[10px] text-ink-secondary">
                    {o.surfaces.map((s) => (
                      <li key={s.id} className="flex items-center gap-1">
                        <Swatch color={s.look.color} />
                        {s.look.color2 && <Swatch color={s.look.color2} />}
                        <span className="truncate">
                          {s.name}: {tileSize(s.tile, system)} {patternName(s.tile.pattern).toLowerCase()} · order {s.sheets ? `${sheetsText(s.sheets.counts.reduce((a, n) => a + n, 0))}, ` : ''}{s.orders.reduce((a, n) => a + n, 0)} incl. {s.bufferPct ?? '?'} %
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-baseline justify-between border-t border-hairline pt-2">
                    <span className="text-[11px] text-ink-muted">Total incl. tax</span>
                    <span className="font-mono text-[14px] font-semibold" data-testid="option-total">{formatMoney(cost.total, currency)}</span>
                  </div>
                  {cost.gaps > 0 && <p className="text-[10px] text-amber-800">{cost.gaps} {cost.gaps === 1 ? 'line is' : 'lines are'} not priced yet — see Prices.</p>}
                  <p className="text-[10px] text-ink-muted">Captured {new Date(o.capturedAt).toLocaleString()}</p>
                </div>
                <div className="flex flex-wrap gap-1 border-t border-hairline p-2 text-[11px]">
                  <button onClick={() => patch({ recommended: rec ? null : o.id })} className={`seg px-2 py-0.5 ${rec ? 'seg-active' : 'seg-idle'}`} aria-pressed={rec}>
                    {rec ? '★ Recommended' : '☆ Recommend'}
                  </button>
                  <button onClick={() => void capture(o.id)} disabled={busy !== null || blocked !== null} title={blocked ?? 'Replace this option’s figures and pictures with the current design'} className="seg seg-idle px-2 py-0.5 disabled:opacity-50">
                    {busy === o.id ? 'Capturing…' : 'Recapture'}
                  </button>
                  <button onClick={() => moveOption(o.id, -1)} disabled={i === 0} aria-label="Move left" className="seg seg-idle px-2 py-0.5 disabled:opacity-40">←</button>
                  <button onClick={() => moveOption(o.id, 1)} disabled={i === options.length - 1} aria-label="Move right" className="seg seg-idle px-2 py-0.5 disabled:opacity-40">→</button>
                  <button
                    onClick={() => {
                      if (window.confirm(`Delete option ${OPTION_LETTERS[i]}, “${o.name}”?`)) removeOption(o.id);
                    }}
                    className="seg seg-idle ml-auto px-2 py-0.5 text-red-700"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {options.length > 0 && <BeforePhotoEditor has3d={options.some((o) => o.pictures.walls.length > 0)} />}
    </div>
  );
}
