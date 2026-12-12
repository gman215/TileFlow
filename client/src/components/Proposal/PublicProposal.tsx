import React, { useCallback, useEffect, useState } from 'react';
import { proposalsApi, ProposalError, TOKEN_RE, type Acceptance, type PublicProposalDTO } from '../../api/proposals';
import ProposalDocument, { defaultOption, defaultTicks } from './ProposalDocument';
import { costOption, formatMoney } from './math';
import { dateTimeText } from './format';
import { SnapshotSchema, type ProposalSnapshot } from './types';

/**
 * 022 R4, R5 — `/p/<token>`: the page a client opens from the link. Read-only
 * apart from the answer: choose an option, tick optional items, accept with a
 * typed name, or ask for changes. Loads the snapshot by its token and nothing
 * else — none of the planner (store, worker, canvas, 3D) is imported here.
 */

type Loaded = { dto: PublicProposalDTO; snapshot: ProposalSnapshot };
type State = { kind: 'loading' } | { kind: 'error'; message: string; retry: boolean } | ({ kind: 'ok' } & Loaded);

function useNoIndex(title: string) {
  useEffect(() => {
    const metas = [
      ['robots', 'noindex, nofollow'],
      ['referrer', 'no-referrer'],
    ].map(([name, content]) => {
      const m = document.createElement('meta');
      m.name = name;
      m.content = content;
      document.head.appendChild(m);
      return m;
    });
    document.body.classList.add('proposal-public');
    return () => {
      metas.forEach((m) => m.remove());
      document.body.classList.remove('proposal-public');
    };
  }, []);
  useEffect(() => {
    document.title = title;
  }, [title]);
}

export default function PublicProposal({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [selected, setSelected] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string> | null>(null);
  useNoIndex(state.kind === 'ok' ? `Proposal — ${state.snapshot.business.name || 'tiling'}` : 'Proposal');

  const load = useCallback(async () => {
    if (!TOKEN_RE.test(token)) {
      setState({ kind: 'error', message: 'This proposal link is not valid. Check that it was copied in full.', retry: false });
      return;
    }
    setState({ kind: 'loading' });
    try {
      const dto = await proposalsApi.read(token);
      const parsed = SnapshotSchema.safeParse(dto.snapshot);
      if (!parsed.success) {
        setState({ kind: 'error', message: 'This proposal could not be shown. Ask the installer to send it again.', retry: false });
        return;
      }
      const snapshot = parsed.data as ProposalSnapshot;
      setState({ kind: 'ok', dto, snapshot });
      // An accepted proposal opens on what was accepted.
      if (dto.accepted) {
        setSelected(dto.accepted.option);
        setTicked(new Set(dto.accepted.optional));
      }
    } catch (err) {
      if (err instanceof ProposalError && err.status === 404) setState({ kind: 'error', message: 'This proposal link is not valid, or the proposal has been withdrawn.', retry: false });
      else setState({ kind: 'error', message: err instanceof Error ? err.message : 'Could not load the proposal.', retry: true });
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind !== 'ok') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F3F0] p-6 text-[#1B1B19]">
        <div className="max-w-sm rounded-xl bg-white p-6 text-center shadow-sm" data-testid="public-status">
          {state.kind === 'loading' ? (
            <p className="text-[15px]">Loading your proposal…</p>
          ) : (
            <>
              <p className="text-[15px]">{state.message}</p>
              {state.retry && (
                <button onClick={() => void load()} className="mt-4 min-h-[44px] rounded-lg bg-[#1B1B19] px-5 text-[15px] font-semibold text-white">
                  Try again
                </button>
              )}
            </>
          )}
        </div>
      </main>
    );
  }

  const { dto, snapshot } = state;
  const superseded = dto.latest !== null;
  const closed = superseded || dto.accepted !== null;
  const sel = selected && snapshot.options.some((o) => o.id === selected) ? selected : defaultOption(snapshot);
  const ticks = ticked ?? defaultTicks(snapshot);
  const toggle = (id: string) => {
    const next = new Set(ticks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setTicked(next);
  };

  return (
    <main className="min-h-screen bg-[#F4F3F0] sm:py-6">
      {superseded && (
        <div className="sticky top-0 z-30 bg-amber-100 px-4 py-3 text-center text-[14px] text-amber-950 print:hidden" role="status" data-testid="superseded">
          This proposal has been updated.{' '}
          <a href={dto.latest!} className="font-semibold underline">
            See the latest version
          </a>
        </div>
      )}
      <div className="mx-auto max-w-4xl overflow-hidden bg-white sm:rounded-xl sm:shadow-sm">
        <ProposalDocument
          snapshot={snapshot}
          selected={sel}
          onSelect={closed ? undefined : setSelected}
          ticked={ticks}
          onToggle={closed ? undefined : toggle}
          stickyTotal
        >
          <Respond
            token={token}
            dto={dto}
            snapshot={snapshot}
            selected={sel}
            ticked={ticks}
            onAccepted={(accepted) => setState({ ...state, dto: { ...dto, status: 'accepted', accepted } })}
            onChanges={(changes) => setState({ ...state, dto: { ...dto, status: 'changes_requested', changes } })}
            onSuperseded={(latest) => setState({ ...state, dto: { ...dto, latest } })}
          />
        </ProposalDocument>
      </div>
    </main>
  );
}

function Respond({
  token,
  dto,
  snapshot,
  selected,
  ticked,
  onAccepted,
  onChanges,
  onSuperseded,
}: {
  token: string;
  dto: PublicProposalDTO;
  snapshot: ProposalSnapshot;
  selected: string;
  ticked: ReadonlySet<string>;
  onAccepted: (a: Acceptance) => void;
  onChanges: (c: { message: string; at: string }) => void;
  onSuperseded: (latest: string) => void;
}) {
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'accept' | 'changes' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const option = snapshot.options.find((o) => o.id === selected)!;
  const optional = snapshot.extras.filter((e) => e.kind !== 'included' && ticked.has(e.id)).map((e) => e.id);

  const fail = (err: unknown) => {
    if (err instanceof ProposalError && err.code === 'superseded' && err.latest) onSuperseded(err.latest);
    setError(err instanceof Error ? err.message : 'That did not go through. Try again.');
  };

  if (dto.accepted) {
    const a = dto.accepted;
    const o = snapshot.options.find((x) => x.id === a.option);
    const cost = o ? costOption(o, snapshot.extras, { areaUnit: snapshot.areaUnit, taxPct: snapshot.taxPct, depositPct: snapshot.depositPct }, new Set(a.optional)) : null;
    return (
      <section className="mt-6 rounded-xl border-2 border-emerald-600 bg-emerald-50 p-4" data-testid="acceptance-record">
        <h3 className="text-[16px] font-semibold text-emerald-900">Accepted</h3>
        <p className="mt-1 text-[14px]">
          Option {o?.label} — {o?.name}
          {cost && <> — {formatMoney(cost.total, snapshot.currency)}</>}
          <br />
          by <b>{a.name}</b> on {dateTimeText(a.at)}
        </p>
        <p className="mt-2 text-[12px] text-[#57554F]">
          This is an acceptance record, not a legal e-signature. It keeps the name typed, the time, the option chosen and a fingerprint of this
          proposal (ref. {a.hash.slice(0, 12)}).
        </p>
      </section>
    );
  }
  if (dto.latest) return null;

  const cost = costOption(option, snapshot.extras, { areaUnit: snapshot.areaUnit, taxPct: snapshot.taxPct, depositPct: snapshot.depositPct }, ticked);
  return (
    <section className="mt-6 space-y-4" data-testid="respond">
      {dto.changes && (
        <div className="rounded-xl bg-[#F4F3F0] p-4 text-[14px]" data-testid="changes-sent">
          You asked for changes on {dateTimeText(dto.changes.at)}: <i>“{dto.changes.message}”</i>. The installer will be in touch — you can still accept this
          version.
        </div>
      )}
      <form
        className="rounded-xl border-2 border-[#1B1B19] p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!agree || !name.trim() || busy) return;
          setBusy('accept');
          setError(null);
          try {
            const r = await proposalsApi.accept(token, { name: name.trim(), option: option.id, optional });
            onAccepted(r.accepted);
          } catch (err) {
            fail(err);
          } finally {
            setBusy(null);
          }
        }}
      >
        <h3 className="text-[16px] font-semibold">Accept this proposal</h3>
        <p className="mt-1 text-[14px]">
          Option {option.label} — {option.name}: <b className="tabular-nums">{formatMoney(cost.total, snapshot.currency)}</b>
          {snapshot.depositPct > 0 && <> (deposit {formatMoney(cost.deposit, snapshot.currency)})</>}
        </p>
        <label className="mt-3 block text-[14px]">
          Your full name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#CFCDC7] px-3 text-[16px]" data-testid="accept-name" />
        </label>
        <label className="mt-3 flex items-start gap-3 text-[14px]">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-[#1B1B19]" data-testid="accept-tick" />
          <span>I accept this proposal for option {option.label}, as described above.</span>
        </label>
        <button type="submit" disabled={!agree || !name.trim() || busy !== null} className="mt-3 min-h-[48px] w-full rounded-lg bg-[#1B1B19] text-[16px] font-semibold text-white disabled:opacity-40" data-testid="accept-submit">
          {busy === 'accept' ? 'Sending…' : `Accept option ${option.label}`}
        </button>
        <p className="mt-2 text-[12px] text-[#7A7873]">
          This records your name, the time, your choice and a fingerprint of this proposal for the installer. It is an acceptance record, not a legal
          e-signature. Nothing is charged.
        </p>
      </form>
      <div className="rounded-xl border border-[#E6E4DF] p-4">
        {!asking ? (
          <button onClick={() => setAsking(true)} className="min-h-[44px] w-full rounded-lg border border-[#1B1B19] text-[15px] font-semibold" data-testid="changes-open">
            Request changes
          </button>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!message.trim() || busy) return;
              setBusy('changes');
              setError(null);
              try {
                const r = await proposalsApi.changes(token, message.trim());
                onChanges(r.changes);
                setAsking(false);
                setMessage('');
              } catch (err) {
                fail(err);
              } finally {
                setBusy(null);
              }
            }}
          >
            <label className="block text-[14px]">
              What would you like changed?
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} rows={4} className="mt-1 block w-full rounded-lg border border-[#CFCDC7] p-3 text-[16px]" data-testid="changes-text" />
            </label>
            <button type="submit" disabled={!message.trim() || busy !== null} className="mt-2 min-h-[44px] w-full rounded-lg bg-[#1B1B19] text-[15px] font-semibold text-white disabled:opacity-40" data-testid="changes-submit">
              {busy === 'changes' ? 'Sending…' : 'Send to the installer'}
            </button>
          </form>
        )}
      </div>
      {error && (
        <p className="rounded-lg bg-red-50 p-3 text-[14px] text-red-800" role="alert" data-testid="respond-error">
          {error}
        </p>
      )}
    </section>
  );
}
