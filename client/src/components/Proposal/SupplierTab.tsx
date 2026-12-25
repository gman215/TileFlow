import React, { useMemo, useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useOrderStore } from '../../store/orderStore';
import { useProposalStore } from '../../store/proposalStore';
import { effectiveList, usePriceListStore } from '../../store/priceListStore';
import type { MeasurementSystem } from '../../utils/measurements';
import { useCurrentCapture } from './useCapture';
import { AREA_LABEL, formatQty } from './math';
import { tileSize } from './format';
import { EMAIL, mailtoHref, orderCsv, orderText, supplierOrder } from './supplier';
import { OPTION_LETTERS } from './types';
import CountFloor from '../Controls/CountFloor';
import { leftOutNote, materialLines } from '../../utils/materials';
import { useJobExtras } from '../../hooks/useMaterials';

/**
 * 027 R3 — "Order from supplier": what to buy for an option, or for the design
 * on screen (job mode opens here). Copy, CSV, or an email draft in the
 * installer's own mail app — nothing is sent from the server.
 */
export default function SupplierTab({ system }: { system: MeasurementSystem }) {
  const options = useProposalStore((s) => s.options);
  const recommended = useProposalStore((s) => s.recommended);
  const areaUnit = useProposalStore((s) => s.areaUnit);
  const projectName = useTileFlowStore((s) => s.projectName);
  const boxSizes = useTileFlowStore((s) => s.boxSizes);
  const attic = useOrderStore((s) => s.attic);
  const tileMaterials = useOrderStore((s) => s.materials);
  usePriceListStore((s) => s.list); // re-render when the list changes
  const current = useCurrentCapture();
  const [source, setSource] = useState<string>(() => recommended ?? options[0]?.id ?? 'current');
  const [said, setSaid] = useState<string | null>(null);

  const list = effectiveList();
  const opt = options.find((o) => o.id === source);
  const surfaces = opt ? opt.surfaces : current.surfaces;
  const extras = useJobExtras(opt?.surfaces);
  const letter = opt ? OPTION_LETTERS[options.indexOf(opt)] : null;
  const unit = list?.unit ?? (options.length ? areaUnit : system === 'imperial' ? 'ft2' : 'm2');
  const order = useMemo(
    () => supplierOrder(surfaces, { list, attic, boxSizes, unit, sizeName: (s) => tileSize(s.tile, system), materials: materialLines(surfaces, tileMaterials ?? {}, list, system, extras) }),
    [surfaces, tileMaterials, extras, list, attic, boxSizes, unit, system]
  );
  const heading = `Tile order — ${projectName || 'Project'}${opt ? ` — option ${letter}: ${opt.name}` : ''}`;
  const text = orderText(order, heading);
  const email = list?.supplier.email.trim() ?? '';
  const href = mailtoHref(email, `Tile order: ${projectName || 'project'}`, `Hello${list?.supplier.name ? ` ${list.supplier.name}` : ''},\n\nPlease quote / supply:\n\n${text}\n\nThank you`);
  const u = AREA_LABEL[unit];
  const colours = order.tiles.some((l) => l.colour);
  const sheets = order.tiles.some((l) => l.sheets !== null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid('Copied.');
    } catch {
      setSaid('Copy did not work here — select the text below and copy it.');
    }
  };
  const download = () => {
    const blob = new Blob([orderCsv(order)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(projectName || 'tile-order').replace(/[^\w-]+/g, '-').slice(0, 60)}-order.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setSaid('CSV downloaded.');
  };

  return (
    <div className="space-y-4" data-testid="supplier-tab">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-hairline bg-white p-4 text-[12px]">
        <label>
          <span className="input-label">Order for</span>
          <select value={opt ? source : 'current'} onChange={(e) => setSource(e.target.value)} aria-label="Order for" className="rounded border border-hairline bg-[#F7F6F3] px-2 py-1">
            {options.map((o, i) => (
              <option key={o.id} value={o.id}>
                Option {OPTION_LETTERS[i]} — {o.name}
              </option>
            ))}
            <option value="current">The design on screen now</option>
          </select>
        </label>
        <button onClick={() => void copy()} disabled={surfaces.length === 0} className="btn-secondary py-1 text-[12px] disabled:opacity-50" data-testid="supplier-copy">
          Copy
        </button>
        <button onClick={download} disabled={surfaces.length === 0} className="btn-secondary py-1 text-[12px] disabled:opacity-50" data-testid="supplier-csv">
          Download CSV
        </button>
        {href && surfaces.length > 0 ? (
          <a href={href} className="btn-primary py-1 text-[12px]" data-testid="supplier-email">
            Email {list?.supplier.name || 'supplier'}
          </a>
        ) : (
          <span className="flex items-center gap-2">
            <button disabled className="btn-primary py-1 text-[12px] opacity-50" data-testid="supplier-email-off">
              Email supplier
            </button>
            <span className="text-[11px] text-ink-muted">{email && !EMAIL.test(email) ? 'The supplier email in My prices does not look right.' : 'Add your supplier’s email in My prices.'}</span>
          </span>
        )}
        {!opt && <CountFloor />}
        {said && <span className="text-[11px] text-ink-secondary" role="status">{said}</span>}
      </div>

      {surfaces.length === 0 ? (
        <p className="text-[12px] text-ink-muted">Nothing is tiled yet — lay out a floor or a wall run first.</p>
      ) : (
        <div className="rounded-lg border border-hairline bg-white p-4">
          <table className="w-full text-[12px]" data-testid="supplier-table">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wide text-ink-muted">
                <th className="py-1">Product</th>
                {colours && <th>Colour</th>}
                {sheets && <th className="text-right">Sheets</th>}
                <th className="text-right">Pieces</th>
                <th className="text-right">Boxes</th>
                <th className="text-right">Area ({u})</th>
              </tr>
            </thead>
            <tbody>
              {order.tiles.map((l, i) => (
                <tr key={i} className="border-t border-hairline" data-testid="supplier-tile">
                  <td className="py-1">
                    {l.name} <span className="text-ink-muted">· {l.size}</span>
                  </td>
                  {colours && <td>{l.colour}</td>}
                  {sheets && <td className="text-right font-mono font-medium" data-testid="supplier-sheets">{l.sheets === null ? '—' : `${l.sheets} × ${l.perSheet}`}</td>}
                  <td className="text-right font-mono">{l.pieces}</td>
                  <td className="text-right font-mono">{l.boxes === null ? '—' : `${l.boxes}${l.perBox ? ` × ${l.perSheet ? `${l.perBox / l.perSheet} sheets` : l.perBox}` : ''}`}</td>
                  <td className="text-right font-mono">{formatQty(l.area)}</td>
                </tr>
              ))}
              {order.attic.map((a, i) => (
                <tr key={`a${i}`} className="border-t border-hairline text-ink-secondary">
                  <td className="py-1" colSpan={colours ? 2 : 1}>{a.name}</td>
                  {sheets && <td className="text-right font-mono">{a.sheets ?? '—'}</td>}
                  <td className="text-right font-mono">{a.tiles ?? '—'}</td>
                  <td className="text-right font-mono">{a.boxes ?? '—'}</td>
                  <td />
                </tr>
              ))}
              {order.materials.map((m, i) => (
                <tr key={`m${i}`} className="border-t border-hairline" data-testid="supplier-material">
                  <td className="py-1" colSpan={colours ? 2 : 1}>{m.name}</td>
                  <td className="text-right font-mono" colSpan={sheets ? 3 : 2}>
                    {m.qty} {m.unit}
                  </td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-ink-muted">Pieces include the spare for cuts and breakage set per room and run. Boxes are counted on each line’s total.{sheets && ' Sheets are counted once for the job, floor and walls together.'}</p>
          {order.notes.map((n, i) => (
            <p key={i} className="text-[11px] text-amber-800">{n}</p>
          ))}
          {leftOutNote(extras) && <p className="text-[11px] text-amber-800" data-testid="supplier-left-out">{leftOutNote(extras)}</p>}
          {!list && <p className="mt-1 text-[11px] text-ink-muted">Thinset and grout are worked out from the layout (step 5, Materials); backer board, waterproofing, sealant and the like can be turned on there. Add your own products in My prices to name the tiles, and use your coverages.</p>}
          <textarea readOnly value={text} aria-label="Order as text" rows={Math.min(14, text.split('\n').length + 1)} className="mt-3 w-full rounded border border-hairline bg-[#F7F6F3] p-2 font-mono text-[11px]" data-testid="supplier-text" />
        </div>
      )}
    </div>
  );
}
