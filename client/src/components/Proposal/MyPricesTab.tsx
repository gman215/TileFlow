import React, { useEffect, useState } from 'react';
import { usePriceListStore } from '../../store/priceListStore';
import { useProposalStore } from '../../store/proposalStore';
import type { MeasurementSystem } from '../../utils/measurements';
import { MoneyInput } from './PricesTab';
import { useCurrentCapture } from './useCapture';
import { listProductKey } from './fill';
import { EMAIL } from './supplier';
import {
  isEmptyList,
  LABOUR,
  LENGTH_LABEL,
  listRowId,
  listsEqual,
  MATERIAL_KINDS,
  MAX_LIST_MATERIALS,
  MAX_LIST_PRODUCTS,
  type ListMaterial,
  type ListProduct,
  type PriceList,
} from './priceList';

const AREA: Record<PriceList['unit'], string> = { m2: 'm²', ft2: 'ft²' };
const sel = 'rounded border border-hairline bg-[#F7F6F3] px-1 py-1 text-[11px]';

/** A plain number field; blank is null. */
function NumInput({ value, onChange, label, step = 'any', className = '', integer = false }: { value: number | null; onChange: (v: number | null) => void; label: string; step?: string; className?: string; integer?: boolean }) {
  return (
    <input
      type="number"
      min={0}
      step={step}
      inputMode="decimal"
      value={value ?? ''}
      aria-label={label}
      onChange={(e) => {
        const v = e.target.value === '' ? null : Number(e.target.value);
        onChange(v !== null && Number.isFinite(v) && v > 0 && v <= 100_000 ? (integer ? Math.round(v) : v) : null);
      }}
      className={`input-field py-1 font-mono text-[12px] ${className}`}
    />
  );
}

/** Tile sizes in the app's units: inches, or centimetres. */
const sizeUnit = (system: MeasurementSystem) => (system === 'imperial' ? { label: 'in', mm: 25.4 } : { label: 'cm', mm: 10 });
const toUnit = (mm: number, k: number) => Math.round((mm / k) * 1000) / 1000;

/**
 * 027 R1 — the installer's own prices, reused on every proposal. Kept in this
 * browser; copied into the project when a proposal is priced or saved.
 */
export default function MyPricesTab({ system }: { system: MeasurementSystem }) {
  const list = usePriceListStore((s) => s.list);
  const stored = usePriceListStore((s) => s.stored);
  const setList = usePriceListStore((s) => s.set);
  const projectList = useProposalStore((s) => s.priceList);
  const currency = useProposalStore((s) => s.currency);
  const { surfaces } = useCurrentCapture();
  const [adopted, setAdopted] = useState(false);
  const su = sizeUnit(system);
  const area = AREA[list.unit];
  const len = LENGTH_LABEL[list.unit];

  // A browser with no prices of its own takes the open project's (AC-1.3).
  useEffect(() => {
    if (isEmptyList(list) && projectList && !isEmptyList(projectList)) {
      setList(projectList);
      setAdopted(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (p: Partial<PriceList>) => setList({ ...list, ...p });
  const patchProduct = (id: string, p: Partial<ListProduct>) => update({ products: list.products.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const patchMaterial = (id: string, p: Partial<ListMaterial>) => update({ materials: list.materials.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const differs = projectList && !isEmptyList(projectList) && !isEmptyList(list) && !listsEqual(projectList, list);

  // The sizes on the canvas that the list does not have yet.
  const known = new Set(list.products.map(listProductKey));
  const newSizes = [...new Map(surfaces.filter((s) => !known.has(s.product)).map((s) => [s.product, s])).values()];
  const addDesignSizes = () =>
    update({
      products: [
        ...list.products,
        ...newSizes.slice(0, MAX_LIST_PRODUCTS - list.products.length).map(
          (s): ListProduct => ({
            id: listRowId('p'),
            name: '',
            width: Math.max(s.tile.width, s.tile.height),
            height: Math.min(s.tile.width, s.tile.height),
            hex: s.tile.pattern === 'hexagon',
            price: null,
            per: s.sheets ? 'sheet' : 'box',
            // 035 — pieces in a box of sheets can pass the list's limit.
            perBox: s.perBox !== null && s.perBox <= 10_000 ? s.perBox : null,
            coverage: null,
          })
        ),
      ],
    });

  return (
    <div className="space-y-4" data-testid="my-prices">
      <div className="rounded-lg border border-hairline bg-white p-4 text-[12px]">
        <p className="text-ink-secondary">
          Your own prices, kept in this browser and used on every proposal: <b>Fill from my prices</b> on the Prices step, and every new option is priced from them. The quantities are the layout’s; you can still change any line.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <label>
            <span className="input-label">Prices per</span>
            <select value={list.unit} onChange={(e) => update({ unit: e.target.value as PriceList['unit'] })} aria-label="Price list unit" className={sel}>
              <option value="ft2">ft² and linear ft</option>
              <option value="m2">m² and linear m</option>
            </select>
          </label>
          <label>
            <span className="input-label">Supplier</span>
            <input value={list.supplier.name} maxLength={120} onChange={(e) => update({ supplier: { ...list.supplier, name: e.target.value } })} aria-label="Supplier name" placeholder="Name" className="input-field w-44 py-1" />
          </label>
          <label>
            <span className="input-label">Supplier email</span>
            <input
              type="email"
              value={list.supplier.email}
              maxLength={120}
              onChange={(e) => update({ supplier: { ...list.supplier, email: e.target.value } })}
              aria-label="Supplier email"
              placeholder="orders@supplier.com"
              className={`input-field w-56 py-1 ${list.supplier.email && !EMAIL.test(list.supplier.email.trim()) ? 'border-amber-600' : ''}`}
            />
          </label>
        </div>
        {!stored && <p className="mt-2 text-amber-800">This browser would not save your prices — they are kept with the project when you Save.</p>}
        {adopted && <p className="mt-2 text-ink-secondary" data-testid="prices-adopted">This browser had no prices, so it took the ones this project was priced with.</p>}
        {differs && (
          <p className="mt-2 flex flex-wrap items-center gap-2 rounded bg-amber-50 px-2 py-1 text-amber-900" data-testid="prices-differ">
            This project was priced with a different list.
            <button onClick={() => setList(projectList!)} className="btn-secondary py-0.5 text-[11px]">
              Use this project’s prices
            </button>
          </p>
        )}
      </div>

      <section className="rounded-lg border border-hairline bg-white p-4">
        <h4 className="text-[13px] font-semibold">Tiles</h4>
        <p className="text-[11px] text-ink-muted">Matched to the design by size (either way round). Pieces per box gives boxes exactly; coverage per box is used when pieces are not known.</p>
        <div className="mt-2 space-y-2">
          {list.products.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="list-product">
              <input value={p.name} maxLength={80} onChange={(e) => patchProduct(p.id, { name: e.target.value })} aria-label="Product name" placeholder="Product name" className="input-field w-44 py-1" />
              <NumInput value={toUnit(p.width, su.mm)} onChange={(v) => v && patchProduct(p.id, { width: v * su.mm })} label="Tile width" className="w-16" />
              {!p.hex && (
                <>
                  ×
                  <NumInput value={toUnit(p.height, su.mm)} onChange={(v) => v && patchProduct(p.id, { height: v * su.mm })} label="Tile length" className="w-16" />
                </>
              )}
              <span className="text-ink-muted">{su.label}</span>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={p.hex} onChange={(e) => patchProduct(p.id, { hex: e.target.checked, height: p.width })} /> hex
              </label>
              <span className="ml-2 text-ink-muted">{currency}</span>
              <MoneyInput value={p.price} onChange={(v) => patchProduct(p.id, { price: v })} label="Tile price" className="w-20" />
              <select value={p.per} onChange={(e) => patchProduct(p.id, { per: e.target.value as ListProduct['per'] })} aria-label="Tile priced per" className={sel}>
                <option value="box">per box</option>
                <option value="area">per {area}</option>
                <option value="tile">per tile</option>
                <option value="sheet">per sheet</option>
              </select>
              <NumInput value={p.perBox} onChange={(v) => patchProduct(p.id, { perBox: v === null ? null : Math.max(1, Math.round(v)) })} label="Pieces per box" integer step="1" className="w-16" />
              <span className="text-ink-muted">pcs/box</span>
              <NumInput value={p.coverage} onChange={(v) => patchProduct(p.id, { coverage: v })} label="Coverage per box" className="w-16" />
              <span className="text-ink-muted">{area}/box</span>
              <button onClick={() => update({ products: list.products.filter((x) => x.id !== p.id) })} aria-label={`Remove ${p.name || 'product'}`} className="px-1 text-[14px] text-ink-muted hover:text-red-700">
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={() => update({ products: [...list.products, { id: listRowId('p'), name: '', width: system === 'imperial' ? 24 * 25.4 : 600, height: system === 'imperial' ? 12 * 25.4 : 300, hex: false, price: null, per: 'box', perBox: null, coverage: null }] })}
            disabled={list.products.length >= MAX_LIST_PRODUCTS}
            className="btn-secondary py-1 text-[12px]"
            data-testid="add-list-product"
          >
            Add tile
          </button>
          {newSizes.length > 0 && (
            <button onClick={addDesignSizes} className="btn-secondary py-1 text-[12px]" data-testid="add-design-sizes">
              Add the {newSizes.length === 1 ? 'size' : `${newSizes.length} sizes`} in this design
            </button>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-hairline bg-white p-4">
        <h4 className="text-[13px] font-semibold">Labour</h4>
        <p className="text-[11px] text-ink-muted">Leave a rate blank if you do not charge it. Trim and niches are measured from the wall runs; drains, demolition and prep are added on the Prices step with a count you set.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {LABOUR.map((l) => (
            <label key={l.key} className="rounded border border-hairline p-2 text-[11px]">
              <span className="block font-medium">{l.label}</span>
              <span className="mt-1 flex items-center gap-1">
                <span className="text-ink-muted">{currency}</span>
                <MoneyInput
                  value={list.labour[l.key]}
                  onChange={(v) => {
                    const labour = { ...list.labour };
                    if (v === null) delete labour[l.key];
                    else labour[l.key] = v;
                    update({ labour });
                  }}
                  label={`${l.label} rate`}
                  className="w-20"
                />
                <span className="text-ink-muted">{l.per === 'area' ? `per ${area}` : l.per === 'length' ? `per ${len}` : 'each'}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-hairline bg-white p-4">
        <h4 className="text-[13px] font-semibold">Materials</h4>
        <p className="text-[11px] text-ink-muted">Whole units for the tiled area they are used on: ⌈area ÷ coverage⌉.</p>
        <div className="mt-2 space-y-2">
          {list.materials.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="list-material">
              <select value={m.kind} onChange={(e) => patchMaterial(m.id, { kind: e.target.value as ListMaterial['kind'] })} aria-label="Material kind" className={sel}>
                {MATERIAL_KINDS.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {k.label}
                  </option>
                ))}
              </select>
              <input value={m.name} maxLength={80} onChange={(e) => patchMaterial(m.id, { name: e.target.value })} aria-label="Material name" placeholder="Brand (optional)" className="input-field w-36 py-1" />
              <span className="text-ink-muted">{currency}</span>
              <MoneyInput value={m.price} onChange={(v) => patchMaterial(m.id, { price: v ?? 0 })} label="Material price" className="w-20" />
              <span className="text-ink-muted">per</span>
              <input value={m.unit} maxLength={16} onChange={(e) => patchMaterial(m.id, { unit: e.target.value })} aria-label="Material unit" className="input-field w-16 py-1" />
              <span className="text-ink-muted">covers</span>
              <NumInput value={m.coverage} onChange={(v) => v && patchMaterial(m.id, { coverage: v })} label="Material coverage" className="w-16" />
              <span className="text-ink-muted">{area}, on</span>
              <select value={m.on} onChange={(e) => patchMaterial(m.id, { on: e.target.value as ListMaterial['on'] })} aria-label="Used on" className={sel}>
                <option value="all">floors and walls</option>
                <option value="floor">floors</option>
                <option value="wall">walls</option>
              </select>
              <button onClick={() => update({ materials: list.materials.filter((x) => x.id !== m.id) })} aria-label={`Remove ${m.name || m.kind}`} className="px-1 text-[14px] text-ink-muted hover:text-red-700">
                ×
              </button>
            </div>
          ))}
        </div>
        <button
          onClick={() => update({ materials: [...list.materials, { id: listRowId('m'), name: '', kind: 'thinset', unit: 'bag', price: 0, coverage: list.unit === 'ft2' ? 45 : 4, on: 'all' }] })}
          disabled={list.materials.length >= MAX_LIST_MATERIALS}
          className="btn-secondary mt-3 py-1 text-[12px]"
          data-testid="add-list-material"
        >
          Add material
        </button>
      </section>
    </div>
  );
}
