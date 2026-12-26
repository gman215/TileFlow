import React from 'react';
import { formatWaste } from '../../utils/measurements';
import { costOption, formatMoney, formatPrice, formatQty, optionFigures, orderWords, type OptionCost } from './math';
import { area, dateText, patternName, tileSize, groutWidth } from './format';
import type { ProposalSnapshot, SnapshotOption } from './types';
import { BeforeAfterBlock } from './BeforeAfterBlock';

/**
 * 022 R3 — the page a client reads: the preview, the PDF and `/p/<token>` are
 * this one component, given a snapshot and nothing else (no store), so what
 * the installer previews is what the client gets.
 *
 * It shows the client's figures only — never start lines, cut letters, cut
 * counts, slivers or the buffer % (AC-3.3); the snapshot does not carry them.
 * Every amount comes from `math.ts`.
 */

export interface DocumentProps {
  snapshot: ProposalSnapshot;
  /** The option whose line items are shown (and which the client would accept) */
  selected: string;
  onSelect?: (id: string) => void;
  /** Optional extras ticked; the client may tick them when `onToggle` is given */
  ticked: ReadonlySet<string>;
  onToggle?: (id: string) => void;
  /** Under the details: the public page's accept / request-changes block */
  children?: React.ReactNode;
  /** A fixed total bar at the bottom on a phone (the public page) */
  stickyTotal?: boolean;
}

const sw = (c: string): React.CSSProperties => ({ background: c, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' });

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-3 w-3 shrink-0 rounded-sm border border-black/20 align-[-1px]" style={sw(color)} />;
}

function OptionCard({ o, s, cost, selected, onSelect }: { o: SnapshotOption; s: ProposalSnapshot; cost: OptionCost; selected: boolean; onSelect?: () => void }) {
  const fig = optionFigures(o.surfaces);
  const Tag = onSelect ? 'button' : 'div';
  // 042 — stairs alone: their own picture is the picture, with no empty place for a floor's.
  const stairsOnly = o.pictures.walls.length > 0 && o.surfaces.every((x) => /:(tread|riser)$/.test(x.id));
  return (
    <Tag
      {...(onSelect ? { type: 'button' as const, onClick: onSelect, 'aria-pressed': selected } : {})}
      className={`proposal-card flex w-full flex-col overflow-hidden rounded-xl border-2 bg-white text-left ${selected ? 'border-[#1B1B19]' : 'border-[#E6E4DF]'} ${onSelect ? 'cursor-pointer hover:border-[#57554F]' : ''}`}
      data-testid={`doc-option-${o.label}`}
    >
      <div className="relative bg-[#F4F3F0]">
        {o.pictures.plan ? <img src={o.pictures.plan} alt={`Option ${o.label}: the floor`} className="aspect-[4/3] w-full object-contain" /> : <div className={stairsOnly ? 'h-10' : 'aspect-[4/3] w-full'} />}
        <span className="absolute left-2 top-2 rounded-md bg-[#1B1B19] px-2 py-0.5 text-[13px] font-bold text-white" style={sw('#1B1B19')}>
          {o.label}
        </span>
        {o.recommended && (
          <span className="absolute right-2 top-2 rounded-md bg-emerald-600 px-2 py-0.5 text-[12px] font-semibold text-white" style={sw('#059669')}>
            Recommended
          </span>
        )}
      </div>
      {o.pictures.walls.length > 0 && (
        <div className="flex gap-1 bg-[#F4F3F0] px-1 pb-1">
          {o.pictures.walls.map((w) => (
            <figure key={w.name} className="flex-1">
              <img src={w.url} alt={`Option ${o.label}: ${w.name} in 3D`} className="aspect-[3/2] w-full rounded object-cover" />
              <figcaption className="text-center text-[10px] text-[#57554F]">{w.name}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div>
          <div className="text-[15px] font-semibold leading-snug">{o.name || `Option ${o.label}`}</div>
          {o.note && <div className="text-[12px] text-[#57554F]">{o.note}</div>}
        </div>
        <ul className="space-y-1 text-[12px] text-[#3A3935]">
          {o.surfaces.map((x) => (
            <li key={x.id} className="flex items-start gap-1.5">
              <span className="mt-0.5 flex gap-0.5">
                <Swatch color={x.look.color} />
                {x.look.color2 && <Swatch color={x.look.color2} />}
              </span>
              <span>
                <b className="font-medium">{x.name}</b>
                {x.kind === 'wall' && !x.id.endsWith(':riser') && ' (walls)'}: {tileSize(x.tile, s.system)}, {patternName(x.tile.pattern).toLowerCase()}, {groutWidth(x.tile.grout, s.system)} grout
                <span className="inline-flex items-center gap-1"> <Swatch color={x.look.grout} /></span>
              </span>
            </li>
          ))}
        </ul>
        <dl className="grid grid-cols-2 gap-x-2 text-[12px]">
          <dt className="text-[#7A7873]">Tiled area</dt>
          <dd className="text-right tabular-nums">{area(fig.areaMm2, s.system)}</dd>
          <dt className="text-[#7A7873]">Tiles laid</dt>
          <dd className="text-right tabular-nums">{fig.placed}</dd>
          <dt className="text-[#7A7873]">Tiles to buy</dt>
          <dd className="text-right tabular-nums">{orderWords(fig)}{fig.boxes !== null && ` (${fig.boxes} ${fig.boxes === 1 ? 'box' : 'boxes'})`}</dd>
          <dt className="text-[#7A7873]">Offcuts (waste)</dt>
          <dd className="text-right tabular-nums">{formatWaste(fig.wastePct)}</dd>
        </dl>
        <div className="mt-auto flex items-baseline justify-between border-t border-[#E6E4DF] pt-2">
          <span className="text-[12px] text-[#7A7873]">Total{s.taxPct > 0 ? ' incl. tax' : ''}</span>
          <span className="text-[18px] font-bold tabular-nums" data-testid={`doc-total-${o.label}`}>{formatMoney(cost.total, s.currency)}</span>
        </div>
        {onSelect && <span className={`rounded-md py-1 text-center text-[12px] font-semibold ${selected ? 'bg-[#1B1B19] text-white' : 'bg-[#F0EFEB] text-[#3A3935]'}`}>{selected ? 'Selected' : 'Choose this option'}</span>}
      </div>
    </Tag>
  );
}

function Details({ o, s, cost, onToggle }: { o: SnapshotOption; s: ProposalSnapshot; cost: OptionCost; onToggle?: (id: string) => void }) {
  const cur = s.currency;
  const row = (label: React.ReactNode, qty: string, amount: number | null, key: string, muted = false) => (
    <tr key={key} className={`border-t border-[#E6E4DF] align-top ${muted ? 'text-[#9A9893]' : ''}`}>
      <td className="py-1.5 pr-2">{label}</td>
      <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums text-[#57554F]">{qty}</td>
      <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{amount === null ? '—' : formatMoney(amount, cur)}</td>
    </tr>
  );
  const optional = cost.extras.filter((e) => e.kind !== 'included');
  return (
    <section className="proposal-details" data-testid={`doc-details-${o.label}`}>
      <h3 className="mb-1 text-[16px] font-semibold">
        Option {o.label}: {o.name}
      </h3>
      <p className="text-[12px] text-[#7A7873]">Each line is quantity × price. Areas are the tiled surface; tiles are what will be bought, spare included.</p>
      <table className="w-full text-[13px]">
        <tbody>
          {cost.groups.map((g) => (
            <React.Fragment key={g.surfaceId}>
              <tr>
                <td colSpan={3} className="pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-wide text-[#7A7873]">
                  {g.name}
                  {g.kind === 'wall' && ' — walls'}
                </td>
              </tr>
              {g.lines.map((l) =>
                // An unpriced line is the installer's gap; the client sees it as not priced, never as free.
                row(l.label, l.amount === null ? 'not priced' : `${formatQty(l.qty)} ${l.unit} × ${formatPrice(l.unitPrice, cur)}`, l.amount, l.key)
              )}
            </React.Fragment>
          ))}
          {cost.job.length > 0 && (
            <tr>
              <td colSpan={3} className="pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-wide text-[#7A7873]">Materials and other work</td>
            </tr>
          )}
          {cost.job.map((l) => row(l.label, `${formatQty(l.qty)} ${l.unit} × ${formatPrice(l.unitPrice, cur)}`, l.amount, l.key))}
          {cost.extras.some((e) => e.kind === 'included') && (
            <tr>
              <td colSpan={3} className="pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-wide text-[#7A7873]">Other items</td>
            </tr>
          )}
          {cost.extras.filter((e) => e.kind === 'included').map((e) => row(e.label, `${formatQty(e.qty)} ${e.unit} × ${formatPrice(e.unitPrice, cur)}`, e.amount, e.key))}
          {optional.length > 0 && (
            <tr>
              <td colSpan={3} className="pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-wide text-[#7A7873]">
                Optional {onToggle ? '— tick to add' : ''}
              </td>
            </tr>
          )}
          {optional.map((e) =>
            row(
              onToggle ? (
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="checkbox" checked={e.on} onChange={() => onToggle(e.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#1B1B19]" data-testid={`optional-${e.id}`} />
                  <span>{e.label}</span>
                </label>
              ) : (
                <span>
                  {e.label} <span className="text-[11px] text-[#7A7873]">({e.on ? 'included below' : 'not included below'})</span>
                </span>
              ),
              `${formatQty(e.qty)} ${e.unit} × ${formatPrice(e.unitPrice, cur)}`,
              e.amount,
              e.key,
              !e.on
            )
          )}
        </tbody>
        <tfoot className="tabular-nums">
          <tr className="border-t-2 border-[#1B1B19]">
            <td colSpan={2} className="pt-2">Subtotal</td>
            <td className="pt-2 text-right">{formatMoney(cost.subtotal, cur)}</td>
          </tr>
          {s.taxPct > 0 && (
            <tr>
              <td colSpan={2}>Tax ({s.taxPct} %)</td>
              <td className="text-right">{formatMoney(cost.tax, cur)}</td>
            </tr>
          )}
          <tr className="text-[16px] font-bold">
            <td colSpan={2} className="pt-1">Total</td>
            <td className="pt-1 text-right" data-testid={`doc-details-total-${o.label}`}>{formatMoney(cost.total, cur)}</td>
          </tr>
          {s.depositPct > 0 && (
            <tr>
              <td colSpan={2}>Deposit to book the work ({s.depositPct} % of the total)</td>
              <td className="text-right font-semibold" data-testid={`doc-deposit-${o.label}`}>{formatMoney(cost.deposit, cur)}</td>
            </tr>
          )}
        </tfoot>
      </table>
      {cost.gaps > 0 && <p className="mt-1 text-[12px] text-amber-800">Some lines are not priced yet and are not in the total.</p>}
    </section>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="mb-1 text-[13px] font-semibold">{title}</h4>
      <ul className="ml-4 list-disc space-y-0.5 text-[13px] text-[#3A3935]">
        {items.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
    </div>
  );
}

export default function ProposalDocument({ snapshot: s, selected, onSelect, ticked, onToggle, children, stickyTotal }: DocumentProps) {
  const terms = { areaUnit: s.areaUnit, taxPct: s.taxPct, depositPct: s.depositPct };
  const costs = s.options.map((o) => costOption(o, s.extras, terms, ticked));
  const selIndex = Math.max(0, s.options.findIndex((o) => o.id === selected));
  const sel = s.options[selIndex];
  const b = s.business;
  const contact = [b.phone, b.email, b.web].filter(Boolean);
  return (
    <article className="proposal-doc mx-auto w-full max-w-4xl bg-white px-4 pb-24 pt-5 text-[#1B1B19] sm:px-8 sm:pb-10 print:max-w-none print:px-0 print:pb-0" data-testid="proposal-document">
      <style>{'@page { margin: 12mm; }'}</style>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#1B1B19] pb-4">
        <div className="flex items-center gap-3">
          {b.logo && <img src={b.logo} alt={b.name ? `${b.name} logo` : 'Logo'} className="max-h-16 max-w-[140px] object-contain" />}
          <div>
            <div className="text-[18px] font-bold leading-tight">{b.name || 'Your installer'}</div>
            {contact.length > 0 && <div className="text-[12px] text-[#57554F]">{contact.join(' · ')}</div>}
            {b.address && <div className="whitespace-pre-line text-[12px] text-[#57554F]">{b.address}</div>}
          </div>
        </div>
        <div className="text-right text-[12px] text-[#57554F]">
          <div className="text-[16px] font-semibold text-[#1B1B19]">Tiling proposal</div>
          <div>{dateText(s.issuedAt.slice(0, 10))}</div>
          {s.validUntil && <div>Valid until {dateText(s.validUntil)}</div>}
        </div>
      </header>

      <section className="mt-4 text-[13px]">
        <div className="text-[#7A7873]">Prepared for</div>
        <div className="text-[15px] font-semibold">{s.client.name || '—'}</div>
        {s.client.address && <div className="whitespace-pre-line text-[#3A3935]">{s.client.address}</div>}
        {s.projectName && <div className="mt-1 text-[#57554F]">Project: {s.projectName}</div>}
      </section>

      <section className="mt-5">
        <h2 className="mb-2 text-[17px] font-semibold">{s.options.length > 1 ? `${s.options.length} options` : 'Your option'}</h2>
        <div className={`grid gap-3 ${s.options.length === 3 ? 'sm:grid-cols-3 print:grid-cols-3' : s.options.length === 2 ? 'sm:grid-cols-2 print:grid-cols-2' : 'sm:max-w-sm print:max-w-[45%]'}`}>
          {s.options.map((o, i) => (
            <OptionCard key={o.id} o={o} s={s} cost={costs[i]} selected={o.id === sel.id} onSelect={onSelect ? () => onSelect(o.id) : undefined} />
          ))}
        </div>
        <p className="mt-2 text-[11px] text-[#7A7873]">
          Colours on screen and in print are a guide — check a real tile and grout sample. Tile counts are measured from the layout of your rooms; “to buy” includes spare for cuts and breakage.
        </p>
      </section>

      {/* 027 R4 — before / after, for the option on screen (on paper: the one chosen, the recommended by default) */}
      {s.before && <BeforeAfterBlock before={s.before} option={sel} />}

      {/* On screen: the chosen option. On paper: every option (AC-3.4). */}
      <section className="mt-6 print:hidden">
        <Details o={sel} s={s} cost={costs[selIndex]} onToggle={onToggle} />
      </section>
      <div className="hidden print:block">
        {s.options.map((o, i) => (
          <div key={o.id} className="mt-6 break-inside-avoid">
            <Details o={o} s={s} cost={costs[i]} />
          </div>
        ))}
      </div>

      {children && <div className="print:hidden">{children}</div>}

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <List title="Included" items={s.included} />
        <List title="Not included" items={s.excluded} />
        <List title="Allowances" items={s.allowances} />
        {s.timeline.length > 0 && (
          <div>
            <h4 className="mb-1 text-[13px] font-semibold">Estimated timeline</h4>
            <table className="w-full text-[13px]">
              <tbody>
                {s.timeline.map((t, i) => (
                  <tr key={i} className="border-t border-[#E6E4DF]">
                    <td className="py-1 pr-2">{t.step}</td>
                    <td className="py-1 text-right text-[#57554F]">{t.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {s.notes && <p className="mt-4 whitespace-pre-line text-[13px] text-[#3A3935]">{s.notes}</p>}
      <footer className="mt-6 border-t border-[#E6E4DF] pt-3 text-[11px] text-[#7A7873]">
        {s.validUntil ? `Prices valid until ${dateText(s.validUntil)}. ` : ''}Quantities are measured from the planned layout; the final count is confirmed on site. Prepared with TileFlow.
      </footer>

      {stickyTotal && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E6E4DF] bg-white/95 px-4 py-2 shadow-[0_-2px_8px_rgba(0,0,0,0.06)] backdrop-blur sm:hidden print:hidden" data-testid="sticky-total">
          <div className="mx-auto flex max-w-4xl items-center justify-between">
            <span className="text-[13px]">
              Option {sel.label}
              {s.depositPct > 0 && <span className="text-[#7A7873]"> · deposit {formatMoney(costs[selIndex].deposit, s.currency)}</span>}
            </span>
            <span className="text-[18px] font-bold tabular-nums">{formatMoney(costs[selIndex].total, s.currency)}</span>
          </div>
        </div>
      )}
    </article>
  );
}

/** The optional extras ticked by default — each one's own setting. */
export function defaultTicks(s: Pick<ProposalSnapshot, 'extras'>): Set<string> {
  return new Set(s.extras.filter((e) => e.kind === 'optional-on').map((e) => e.id));
}

/** The option a page opens on: the recommended one, else the first. */
export function defaultOption(s: Pick<ProposalSnapshot, 'options'>): string {
  return (s.options.find((o) => o.recommended) ?? s.options[0]).id;
}
