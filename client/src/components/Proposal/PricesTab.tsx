import React, { useState } from 'react';
import { useProposalStore } from '../../store/proposalStore';
import { showerCount } from '../../store/planFeatures';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { effectiveList, usePriceListStore } from '../../store/priceListStore';
import { eachItem, fillOption, materialItem } from './fill';
import { isEmptyList, LABOUR, type PriceList } from './priceList';
import type { MeasurementSystem } from '../../utils/measurements';
import { newId, REGION_SUFFIX } from './capture';
import { AREA_LABEL, costOption, formatMoney, formatPrice, formatQty, round2 } from './math';
import { tileSize } from './format';
import { useOrderStore } from '../../store/orderStore';
import { materialLines } from '../../utils/materials';
import { jobExtras } from '../../hooks/useMaterials';
import { OPTION_LETTERS, type AreaUnit, type ExtraItem, type OptionItem, type ProposalOption, type TilePriceUnit } from './types';

const CURRENCIES = ['$', '€', '£', '¥', '₹', 'R', 'C$', 'A$'];

/** A price field: blank is "no price", never zero (AC-2.6). */
export function MoneyInput({ value, onChange, label, className = '' }: { value: number | null | undefined; onChange: (v: number | null) => void; label: string; className?: string }) {
  return (
    <input
      type="number"
      min={0}
      step="0.01"
      inputMode="decimal"
      value={value ?? ''}
      aria-label={label}
      onChange={(e) => {
        const v = e.target.value === '' ? null : Number(e.target.value);
        onChange(v !== null && Number.isFinite(v) && v >= 0 && v <= 10_000_000 ? v : null);
      }}
      className={`input-field py-1 font-mono text-[12px] ${className}`}
    />
  );
}

/**
 * 027 R2 — price one option from My prices; returns the notes to show. The
 * list used is copied into the draft, so the project keeps what it was priced
 * with.
 */
export function fillFromList(o: ProposalOption, list: PriceList, unit: AreaUnit, system: MeasurementSystem): string[] {
  // 016 — each shower floor in the job has a drain to price.
  const r = fillOption(o, list, unit, (s) => tileSize(s.tile, system), showerCount(useTileFlowStore.getState()), materialLines(o.surfaces, useOrderStore.getState().materials ?? {}, list, system, jobExtras(o.surfaces)));
  const { applyFill, patch } = useProposalStore.getState();
  applyFill(o.id, { surfaces: r.surfaces, prices: r.prices });
  patch({ priceList: list });
  return r.filled === 0 ? ['Nothing in My prices matched this option.', ...r.notes] : r.notes;
}

/** Whether there is a list to price with: this browser's, or the project's. */
function useHasList(): boolean {
  const own = usePriceListStore((s) => s.list);
  const project = useProposalStore((s) => s.priceList);
  return !isEmptyList(own) || !isEmptyList(project);
}

/** 027 AC-2.5, 2.6 — the option's other lines: trim, niches, materials, drain / demolition / prep, typed lines. */
function ItemsEditor({ o, letter }: { o: ProposalOption; letter: string }) {
  const currency = useProposalStore((s) => s.currency);
  const { addItem, patchItem, removeItem } = useProposalStore.getState();
  const list = usePriceListStore((s) => s.list);
  const items = o.prices.items ?? [];
  const where = (it: OptionItem) => (it.surfaceId === null ? 'whole job' : o.surfaces.find((s) => s.id === it.surfaceId)?.name ?? 'whole job');
  // A niche's own tile (032) is part of its run.
  const runs = o.surfaces.filter((s) => s.kind === 'wall' && !REGION_SUFFIX.test(s.id));
  // What "Add from my prices" offers: each-rates and priced materials.
  const offers = [
    ...LABOUR.filter((l) => l.per === 'each' && list.labour[l.key] !== undefined).map((l) => ({ id: `l:${l.key}`, label: `${l.label} — ${formatPrice(list.labour[l.key]!, currency)} each` })),
    ...list.materials.filter((m) => m.price > 0).map((m) => ({ id: `m:${m.id}`, label: `${m.name || m.kind} — ${formatPrice(m.price, currency)} per ${m.unit}` })),
  ];
  const add = (id: string) => {
    if (id.startsWith('l:')) {
      const key = id.slice(2) as 'drain' | 'demo' | 'prep' | 'niche';
      const it = eachItem(key, list, key === 'niche' && runs.length === 1 ? runs[0].id : null);
      if (it) addItem(o.id, it);
    } else if (id.startsWith('m:')) {
      const m = list.materials.find((x) => x.id === id.slice(2));
      const it = m && materialItem(m, o.surfaces, list);
      if (it) addItem(o.id, it);
    }
  };
  return (
    <div className="mt-3 rounded border border-hairline p-2" data-testid={`items-${letter}`}>
      <div className="text-[11px] font-medium">Other lines for this option</div>
      {items.length === 0 && <p className="text-[10px] text-ink-muted">Trim, niches and materials come in with Fill from my prices. Add drains, demolition or anything else here.</p>}
      <div className="mt-1 space-y-1">
        {items.map((it) => (
          <div key={it.id} className="flex flex-wrap items-center gap-1 text-[11px]" data-testid="item-row">
            <input value={it.label} maxLength={120} onChange={(e) => patchItem(o.id, it.id, { label: e.target.value || ' ' })} aria-label="Line" className="input-field w-48 py-1" />
            <span className="text-[10px] text-ink-muted">({where(it)})</span>
            <MoneyInput value={it.qty} onChange={(v) => patchItem(o.id, it.id, { qty: round2(v ?? 0) })} label={`Quantity of ${it.label}`} className="w-20" />
            <input value={it.unit} maxLength={24} onChange={(e) => patchItem(o.id, it.id, { unit: e.target.value })} aria-label="Unit" className="input-field w-14 py-1" />
            <span className="text-ink-muted">× {currency}</span>
            <MoneyInput value={it.unitPrice} onChange={(v) => patchItem(o.id, it.id, { unitPrice: v ?? 0 })} label={`Price of ${it.label}`} className="w-20" />
            {it.source === 'list' && (
              <span className="rounded border border-hairline px-1 text-[9px] text-ink-muted" title={it.edited ? 'You changed this line — Fill from my prices keeps it' : 'From My prices — Fill works it out again'}>
                {it.edited ? 'changed by you' : 'from my prices'}
              </span>
            )}
            <button onClick={() => removeItem(o.id, it.id)} aria-label={`Remove ${it.label}`} className="px-1 text-[14px] text-ink-muted hover:text-red-700">
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          onClick={() => addItem(o.id, { id: newId('e').replace(/^e/, 'i'), surfaceId: null, label: 'New line', qty: 1, unit: 'each', unitPrice: 0, source: 'manual' })}
          className="btn-secondary py-0.5 text-[11px]"
          data-testid={`add-item-${letter}`}
        >
          Add line
        </button>
        {offers.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              add(e.target.value);
              e.target.value = '';
            }}
            aria-label={`Option ${letter}: add from my prices`}
            className="rounded border border-hairline bg-[#F7F6F3] px-1 py-1 text-[11px]"
            data-testid={`add-from-list-${letter}`}
          >
            <option value="">Add from my prices…</option>
            {offers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

function OptionPrices({ o, letter, system }: { o: ProposalOption; letter: string; system: MeasurementSystem }) {
  const areaUnit = useProposalStore((s) => s.areaUnit);
  const currency = useProposalStore((s) => s.currency);
  const extras = useProposalStore((s) => s.extras);
  const taxPct = useProposalStore((s) => s.taxPct);
  const depositPct = useProposalStore((s) => s.depositPct);
  const { setTilePrice, setLabour, setLabourWall } = useProposalStore.getState();
  const [notes, setNotes] = useState<string[] | null>(null);
  const hasList = useHasList();
  const hasWall = o.surfaces.some((s) => s.kind === 'wall');
  // One price per product, whichever rooms and runs use it.
  const products = [...new Map(o.surfaces.map((s) => [s.product, s])).values()];
  const cost = costOption(o, extras, { areaUnit, taxPct, depositPct });
  const unit = AREA_LABEL[areaUnit];
  return (
    <div className="rounded-lg border border-hairline bg-white p-4" data-testid={`prices-${letter}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-[13px] font-semibold">
          Option {letter} <span className="font-normal text-ink-secondary">— {o.name}</span>
        </h4>
        <button
          onClick={() => {
            const list = effectiveList();
            if (list) setNotes(fillFromList(o, list, areaUnit, system));
          }}
          disabled={!hasList}
          title={hasList ? 'Tile prices, labour, trim, niches and materials from My prices, with this option’s quantities' : 'Add your prices in My prices first'}
          className="btn-secondary ml-auto py-0.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
          data-testid={`fill-${letter}`}
        >
          Fill from my prices
        </button>
      </div>
      {notes && (
        <div className="mt-1 text-[11px] text-ink-secondary" data-testid={`fill-notes-${letter}`}>
          {notes.length === 0 ? 'Filled from your prices.' : notes.map((n, i) => <p key={i}>{n}</p>)}
        </div>
      )}
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {products.map((s) => {
          const price = o.prices.tile[s.product];
          const users = o.surfaces.filter((x) => x.product === s.product).map((x) => x.name).join(', ');
          return (
            <div key={s.product} className="rounded border border-hairline p-2">
              <div className="text-[11px] font-medium">
                Tile {tileSize(s.tile, system)} <span className="font-normal text-ink-muted">({users})</span>
              </div>
              <div className="mt-1 flex items-center gap-1">
                <span className="text-[11px] text-ink-muted">{currency}</span>
                <MoneyInput
                  value={price?.amount}
                  label={`Option ${letter} tile ${s.product} price`}
                  onChange={(v) => setTilePrice(o.id, s.product, v === null ? null : { amount: v, per: price?.per ?? 'area' })}
                  className="w-24"
                />
                <select
                  value={price?.per ?? 'area'}
                  aria-label={`Option ${letter} tile ${s.product} priced per`}
                  // No price yet: nothing to re-unit — a blank stays a gap, never a 0 (AC-2.6).
                  disabled={!price}
                  onChange={(e) => price && setTilePrice(o.id, s.product, { amount: price.amount, per: e.target.value as TilePriceUnit })}
                  className="rounded border border-hairline bg-[#F7F6F3] px-1 py-1 text-[11px]"
                >
                  <option value="area">per {unit}</option>
                  <option value="tile">per tile</option>
                  <option value="sheet" disabled={!s.sheets}>per sheet{s.sheets ? ` of ${s.sheets.pieces}` : ' (not on sheets)'}</option>
                  <option value="box" disabled={s.perBox === null}>per box{s.perBox === null ? (s.sheets ? ' (set sheets/box)' : ' (set Per box)') : s.sheets ? ` of ${s.sheets.perBox} sheets` : ` of ${s.perBox}`}</option>
                </select>
              </div>
            </div>
          );
        })}
        <div className="rounded border border-hairline p-2">
          <div className="text-[11px] font-medium">Installation labour{hasWall ? ' — floors' : ''}</div>
          <div className="mt-1 flex items-center gap-1">
            <span className="text-[11px] text-ink-muted">{currency}</span>
            <MoneyInput value={o.prices.labour} label={`Option ${letter} labour rate`} onChange={(v) => setLabour(o.id, v)} className="w-24" />
            <span className="text-[11px] text-ink-muted">per {unit} tiled</span>
          </div>
        </div>
        {hasWall && (
          <div className="rounded border border-hairline p-2">
            <div className="text-[11px] font-medium">Installation labour — walls</div>
            <div className="mt-1 flex items-center gap-1">
              <span className="text-[11px] text-ink-muted">{currency}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={o.prices.labourWall ?? ''}
                placeholder={o.prices.labourWall === undefined ? 'as floors' : ''}
                aria-label={`Option ${letter} wall labour rate`}
                onChange={(e) => {
                  const v = e.target.value === '' ? undefined : Number(e.target.value);
                  setLabourWall(o.id, v !== undefined && Number.isFinite(v) && v >= 0 && v <= 10_000_000 ? v : undefined);
                }}
                className="input-field w-24 py-1 font-mono text-[12px]"
              />
              <span className="text-[11px] text-ink-muted">per {unit} of wall{o.prices.labourWall === null ? ' — none' : ''}</span>
            </div>
          </div>
        )}
      </div>

      <ItemsEditor o={o} letter={letter} />

      <table className="mt-3 w-full text-[11px]">
        <tbody>
          {cost.groups.map((g) => (
            <React.Fragment key={g.surfaceId}>
              <tr>
                <td colSpan={3} className="pt-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                  {g.name} {g.kind === 'wall' && '(walls)'}
                </td>
              </tr>
              {g.lines.map((l) => (
                <tr key={l.key} className="border-t border-hairline">
                  <td className="py-0.5">{l.label}</td>
                  <td className="py-0.5 text-right font-mono text-ink-secondary">
                    {l.amount === null && l.unitPrice === 0 ? `${formatQty(l.qty)} ${l.unit}` : `${formatQty(l.qty)} ${l.unit} × ${formatPrice(l.unitPrice, currency)}`}
                  </td>
                  <td className="py-0.5 text-right font-mono">{l.amount === null ? <span className="text-amber-800">{l.gap}</span> : formatMoney(l.amount, currency)}</td>
                </tr>
              ))}
            </React.Fragment>
          ))}
          {cost.job.length > 0 && (
            <tr>
              <td colSpan={3} className="pt-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Materials and other work</td>
            </tr>
          )}
          {cost.job.map((l) => (
            <tr key={l.key} className="border-t border-hairline">
              <td className="py-0.5">{l.label}</td>
              <td className="py-0.5 text-right font-mono text-ink-secondary">
                {formatQty(l.qty)} {l.unit} × {formatPrice(l.unitPrice, currency)}
              </td>
              <td className="py-0.5 text-right font-mono">{l.amount === null ? '—' : formatMoney(l.amount, currency)}</td>
            </tr>
          ))}
          {cost.extras.length > 0 && (
            <tr>
              <td colSpan={3} className="pt-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Other items</td>
            </tr>
          )}
          {cost.extras.map((l) => (
            <tr key={l.key} className={`border-t border-hairline ${l.on ? '' : 'text-ink-muted'}`}>
              <td className="py-0.5">
                {l.label} {l.kind !== 'included' && <span className="text-[10px]">(optional{l.on ? ', ticked' : ''})</span>}
              </td>
              <td className="py-0.5 text-right font-mono text-ink-secondary">
                {formatQty(l.qty)} {l.unit} × {formatPrice(l.unitPrice, currency)}
              </td>
              <td className="py-0.5 text-right font-mono">{l.amount === null ? '—' : formatMoney(l.amount, currency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="font-mono">
          <tr className="border-t border-ink/30">
            <td colSpan={2} className="pt-1 font-sans">Subtotal</td>
            <td className="pt-1 text-right">{formatMoney(cost.subtotal, currency)}</td>
          </tr>
          <tr>
            <td colSpan={2} className="font-sans">Tax {taxPct} %</td>
            <td className="text-right">{formatMoney(cost.tax, currency)}</td>
          </tr>
          <tr className="font-semibold">
            <td colSpan={2} className="font-sans">Total</td>
            <td className="text-right" data-testid={`prices-total-${letter}`}>{formatMoney(cost.total, currency)}</td>
          </tr>
          {depositPct > 0 && (
            <tr>
              <td colSpan={2} className="font-sans">Deposit {depositPct} %</td>
              <td className="text-right">{formatMoney(cost.deposit, currency)}</td>
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}

/** 022 R2 — the installer's prices; every amount is computed in `math.ts`. */
export default function PricesTab({ system }: { system: MeasurementSystem }) {
  const options = useProposalStore((s) => s.options);
  const extras = useProposalStore((s) => s.extras);
  const currency = useProposalStore((s) => s.currency);
  const areaUnit = useProposalStore((s) => s.areaUnit);
  const taxPct = useProposalStore((s) => s.taxPct);
  const depositPct = useProposalStore((s) => s.depositPct);
  const estimateLines = useProposalStore((s) => s.estimateLines);
  const { patch, addExtra, patchExtra, removeExtra } = useProposalStore.getState();
  const hasList = useHasList();
  const [filledAll, setFilledAll] = useState(false);

  const addFromEstimate = () => {
    for (const l of estimateLines ?? []) {
      addExtra({ id: newId('e'), name: l.item.slice(0, 120), qtyMode: 'fixed', qty: Math.round(l.quantity * 100) / 100, unit: l.unit.slice(0, 24), unitPrice: l.unitCost, kind: 'included', fromEstimate: true });
    }
  };
  const pct = (v: string, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n * 100) / 100)) : 0;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-hairline bg-white p-4 text-[12px]">
        <label>
          <span className="input-label">Currency</span>
          <select value={currency} onChange={(e) => patch({ currency: e.target.value })} aria-label="Currency" className="rounded border border-hairline bg-[#F7F6F3] px-2 py-1">
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>
          <span className="input-label">Area prices per</span>
          <select value={areaUnit} onChange={(e) => patch({ areaUnit: e.target.value as 'm2' | 'ft2' })} aria-label="Area unit" className="rounded border border-hairline bg-[#F7F6F3] px-2 py-1">
            <option value="m2">m²</option>
            <option value="ft2">ft²</option>
          </select>
        </label>
        <label>
          <span className="input-label">Tax %</span>
          <input type="number" min={0} max={30} step="0.01" value={taxPct} onChange={(e) => patch({ taxPct: pct(e.target.value, 30) })} aria-label="Tax percent" className="input-field w-24 py-1 font-mono" />
        </label>
        <label>
          <span className="input-label">Deposit %</span>
          <input type="number" min={0} max={100} step="1" value={depositPct} onChange={(e) => patch({ depositPct: pct(e.target.value, 100) })} aria-label="Deposit percent" className="input-field w-24 py-1 font-mono" />
        </label>
        <span className="text-[10px] text-ink-muted">The currency is a label — nothing is converted. Every total is worked out here from your prices.</span>
      </div>

      {options.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <button
            onClick={() => {
              const list = effectiveList();
              if (!list) return;
              for (const o of useProposalStore.getState().options) fillFromList(o, list, areaUnit, system);
              setFilledAll(true);
            }}
            disabled={!hasList}
            title={hasList ? undefined : 'Add your prices in My prices first'}
            className="btn-secondary py-1 text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="fill-all"
          >
            Fill every option from my prices
          </button>
          {filledAll && <span className="text-ink-secondary">Done — lines you changed by hand were kept.</span>}
        </div>
      )}
      {options.length === 0 && <p className="text-[12px] text-ink-muted">Capture an option first to price its tiles and labour.</p>}
      {options.map((o, i) => <OptionPrices key={o.id} o={o} letter={OPTION_LETTERS[i]} system={system} />)}

      <div className="rounded-lg border border-hairline bg-white p-4">
        <h4 className="text-[13px] font-semibold">Other items <span className="font-normal text-ink-muted">— on every option</span></h4>
        <p className="text-[11px] text-ink-muted">Preparation, materials, removal, trims. Optional items are ones the client can tick; “per area” takes each option’s tiled area.</p>
        <div className="mt-2 space-y-2">
          {extras.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="extra-row">
              <input value={e.name} maxLength={120} onChange={(ev) => patchExtra(e.id, { name: ev.target.value })} aria-label="Item" placeholder="Item" className="input-field w-48 py-1" />
              <select value={e.qtyMode} onChange={(ev) => patchExtra(e.id, { qtyMode: ev.target.value as ExtraItem['qtyMode'] })} aria-label="Quantity from" className="rounded border border-hairline bg-[#F7F6F3] px-1 py-1">
                <option value="fixed">Fixed qty</option>
                <option value="area">Per {AREA_LABEL[areaUnit]} tiled</option>
              </select>
              {e.qtyMode === 'fixed' && (
                <>
                  <MoneyInput value={e.qty} label="Quantity" onChange={(v) => patchExtra(e.id, { qty: v ?? 0 })} className="w-20" />
                  <input value={e.unit} maxLength={24} onChange={(ev) => patchExtra(e.id, { unit: ev.target.value })} aria-label="Unit" placeholder="unit" className="input-field w-16 py-1" />
                </>
              )}
              <span className="text-ink-muted">× {currency}</span>
              <MoneyInput value={e.unitPrice} label="Unit price" onChange={(v) => patchExtra(e.id, { unitPrice: v ?? 0 })} className="w-24" />
              <select value={e.kind} onChange={(ev) => patchExtra(e.id, { kind: ev.target.value as ExtraItem['kind'] })} aria-label="Included or optional" className="rounded border border-hairline bg-[#F7F6F3] px-1 py-1">
                <option value="included">Included</option>
                <option value="optional-off">Optional — not ticked</option>
                <option value="optional-on">Optional — ticked</option>
              </select>
              {e.fromEstimate && <span className="rounded border border-hairline px-1 text-[9px] text-ink-muted" title="Quantity and unit cost from the AI cost estimate — check them">from the estimate</span>}
              <button onClick={() => removeExtra(e.id)} aria-label={`Remove ${e.name || 'item'}`} className="px-1 text-[14px] text-ink-muted hover:text-red-700">×</button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => addExtra({ id: newId('e'), name: 'New item', qtyMode: 'fixed', qty: 1, unit: 'job', unitPrice: 0, kind: 'included' })}
            className="btn-secondary py-1 text-[12px]"
            data-testid="add-extra"
          >
            Add item
          </button>
          <button
            onClick={addFromEstimate}
            disabled={!estimateLines || estimateLines.length === 0}
            title={!estimateLines ? 'Run the cost estimate in the sidebar first (it needs the AI to be available)' : undefined}
            className="btn-secondary py-1 text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="add-from-estimate"
          >
            Add lines from the cost estimate
          </button>
          {!estimateLines && <span className="text-[10px] text-ink-muted">Run the cost estimate in the sidebar first — its adhesive, grout and labour lines come in as items you can edit.</span>}
        </div>
      </div>
    </div>
  );
}
