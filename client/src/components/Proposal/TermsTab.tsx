import React, { useState } from 'react';
import { useProposalStore } from '../../store/proposalStore';
import { prepareLogo, writeBusiness } from './business';
import { MAX_LIST, MAX_TIMELINE, type Business } from './types';

/** One item per line; blank lines kept while typing, dropped from what is shared. */
function ListField({ label, hint, value, onChange, testId }: { label: string; hint: string; value: string[]; onChange: (v: string[]) => void; testId: string }) {
  return (
    <label className="block">
      <span className="input-label">{label}</span>
      <textarea
        rows={4}
        value={value.join('\n')}
        placeholder={hint}
        onChange={(e) => onChange(e.target.value.split('\n').slice(0, MAX_LIST).map((x) => x.slice(0, 200)))}
        className="input-field text-[12px]"
        data-testid={testId}
      />
    </label>
  );
}

/** 022 R3 — what the client is told besides the price: who, what's in, when, until when. */
export function TermsTab() {
  const client = useProposalStore((s) => s.client);
  const included = useProposalStore((s) => s.included);
  const excluded = useProposalStore((s) => s.excluded);
  const allowances = useProposalStore((s) => s.allowances);
  const timeline = useProposalStore((s) => s.timeline);
  const validUntil = useProposalStore((s) => s.validUntil);
  const notes = useProposalStore((s) => s.notes);
  const { patch, setList } = useProposalStore.getState();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3 rounded-lg border border-hairline bg-white p-4">
        <h4 className="text-[13px] font-semibold">Client</h4>
        <label className="block">
          <span className="input-label">Name</span>
          <input value={client.name} maxLength={120} onChange={(e) => patch({ client: { ...client, name: e.target.value } })} className="input-field" aria-label="Client name" />
        </label>
        <label className="block">
          <span className="input-label">Address of the job</span>
          <textarea rows={2} value={client.address} maxLength={300} onChange={(e) => patch({ client: { ...client, address: e.target.value } })} className="input-field" aria-label="Client address" />
        </label>
        <label className="block">
          <span className="input-label">Valid until</span>
          <input type="date" value={validUntil ?? ''} onChange={(e) => patch({ validUntil: /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : null })} className="input-field" aria-label="Valid until" />
        </label>
        <label className="block">
          <span className="input-label">Notes for the client</span>
          <textarea rows={3} value={notes} maxLength={1000} onChange={(e) => patch({ notes: e.target.value })} className="input-field text-[12px]" aria-label="Notes" />
        </label>
      </div>
      <div className="space-y-3 rounded-lg border border-hairline bg-white p-4">
        <ListField label="Included" hint={'Tiles, adhesive and grout\nLevelling up to 3 mm\nClean-up'} value={included} onChange={(v) => setList('included', v)} testId="list-included" />
        <ListField label="Not included" hint={'Moving furniture\nPlumbing and electrics'} value={excluded} onChange={(v) => setList('excluded', v)} testId="list-excluded" />
        <ListField label="Allowances" hint={'Tile allowance: 45 per m² — a dearer tile is extra'} value={allowances} onChange={(v) => setList('allowances', v)} testId="list-allowances" />
      </div>
      <div className="space-y-2 rounded-lg border border-hairline bg-white p-4 md:col-span-2">
        <h4 className="text-[13px] font-semibold">Estimated timeline</h4>
        {timeline.map((t, i) => (
          <div key={i} className="flex gap-2">
            <input value={t.step} maxLength={120} placeholder="Step" aria-label={`Timeline step ${i + 1}`} onChange={(e) => patch({ timeline: timeline.map((x, j) => (j === i ? { ...x, step: e.target.value } : x)) })} className="input-field flex-1 py-1 text-[12px]" />
            <input value={t.when} maxLength={60} placeholder="When / how long" aria-label={`Timeline when ${i + 1}`} onChange={(e) => patch({ timeline: timeline.map((x, j) => (j === i ? { ...x, when: e.target.value } : x)) })} className="input-field w-48 py-1 text-[12px]" />
            <button onClick={() => patch({ timeline: timeline.filter((_, j) => j !== i) })} aria-label={`Remove step ${i + 1}`} className="px-1 text-[14px] text-ink-muted hover:text-red-700">×</button>
          </div>
        ))}
        <button onClick={() => patch({ timeline: [...timeline, { step: '', when: '' }] })} disabled={timeline.length >= MAX_TIMELINE} className="btn-secondary py-1 text-[12px] disabled:opacity-50" data-testid="add-step">
          Add step
        </button>
      </div>
    </div>
  );
}

/** 022 AC-3.1 — the installer's own details, kept in this browser. */
export function BusinessTab({ value: b, onChange: setB }: { value: Business; onChange: (b: Business) => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const update = (next: Business) => {
    setB(next);
    setMsg(writeBusiness(next) ? null : 'This browser would not save your details (private window or storage full).');
  };
  const field = (key: Exclude<keyof Business, 'logo'>, label: string, max: number) => (
    <label className="block">
      <span className="input-label">{label}</span>
      <input value={b[key]} maxLength={max} onChange={(e) => update({ ...b, [key]: e.target.value })} className="input-field" aria-label={`Business ${label.toLowerCase()}`} />
    </label>
  );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3 rounded-lg border border-hairline bg-white p-4">
        {field('name', 'Business name', 120)}
        {field('phone', 'Phone', 60)}
        {field('email', 'Email', 120)}
        {field('web', 'Website', 200)}
        <label className="block">
          <span className="input-label">Address</span>
          <textarea rows={2} value={b.address} maxLength={300} onChange={(e) => update({ ...b, address: e.target.value })} className="input-field" aria-label="Business address" />
        </label>
      </div>
      <div className="space-y-3 rounded-lg border border-hairline bg-white p-4">
        <span className="input-label">Logo</span>
        {b.logo ? <img src={b.logo} alt="Your logo" className="max-h-24 max-w-[200px] rounded border border-hairline object-contain" /> : <p className="text-[11px] text-ink-muted">No logo.</p>}
        <div className="flex gap-2">
          <label className="btn-secondary cursor-pointer py-1 text-[12px]">
            {b.logo ? 'Replace logo' : 'Upload logo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              data-testid="logo-input"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  update({ ...b, logo: await prepareLogo(file) });
                } catch (err) {
                  setMsg(err instanceof Error ? err.message : 'That logo could not be used.');
                }
              }}
            />
          </label>
          {b.logo && <button onClick={() => update({ ...b, logo: null })} className="btn-secondary py-1 text-[12px]">Remove</button>}
        </div>
        <p className="text-[10px] text-ink-muted">Kept in this browser only and copied into each proposal you share. Resized to 256 px.</p>
        {msg && <p className="text-[11px] text-red-700">{msg}</p>}
      </div>
    </div>
  );
}
