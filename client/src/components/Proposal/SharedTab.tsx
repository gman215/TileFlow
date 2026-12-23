import React, { useCallback, useEffect, useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { draftOf, proposalPayload, useProposalStore } from '../../store/proposalStore';
import { api } from '../../api/client';
import { proposalsApi, ProposalError, type SharedVersion } from '../../api/proposals';
import { buildSnapshot } from './capture';
import { readBusiness } from './business';
import type { MeasurementSystem } from '../../utils/measurements';
import { costOption, formatMoney } from './math';
import { dateTimeText } from './format';
import { SnapshotSchema, type ProposalSnapshot } from './types';
import { useProjects } from '../../offline/projects';
import { isNetworkFailure } from '../../offline/localProject';

const linkOf = (token: string) => `${window.location.origin}/p/${token}`;

function CopyLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <input readOnly value={linkOf(token)} onFocus={(e) => e.target.select()} aria-label="Link for the client" className="input-field w-72 py-0.5 font-mono text-[11px]" data-testid="share-link" />
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(linkOf(token));
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            /* the field is selectable for a manual copy */
          }
        }}
        className="btn-secondary py-0.5 text-[11px]"
      >
        {copied ? 'Copied' : 'Copy link'}
      </button>
      <a href={linkOf(token)} target="_blank" rel="noreferrer noopener" className="text-[11px] underline">
        Open
      </a>
    </span>
  );
}

/**
 * 022 AC-3.5, R4 — "Share with client", from the preview. The project's draft
 * is saved first (so what was shared is what the project keeps, and an
 * acceptance compares against it after a reload), then the snapshot is built
 * at the click — today's date, the business details as they are now — and
 * posted. Needs a saved project: the server keys proposals on it.
 */
export function ShareButton({ ready, waiting, geometry, onShared }: { ready: boolean; waiting?: boolean; geometry: string | null; onShared: () => void }) {
  const projectId = useTileFlowStore((s) => s.projectId);
  const noServer = useProjects((s) => s.server === 'none');
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState<{ token: string; version: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const blocked = waiting ? 'Wait for the layout to finish computing' : !ready ? 'Capture an option first' : !projectId ? (noServer ? 'A link for your client needs a server, and this site has none. Print the proposal or save it as a PDF instead' : 'Save the project first (Save in the top bar)') : null;
  const share = async () => {
    // 036 — the draft is only a stand-in for one this version cannot read: never send it over that.
    if (!projectId || geometry === null || useProposalStore.getState().unread !== null) return;
    setBusy(true);
    setError(null);
    try {
      const draft = draftOf(useProposalStore.getState());
      try {
        await api.updateProject(projectId, { proposal: proposalPayload(draft) });
      } catch (err) {
        // No connection is the common case on site: say so plainly, as the share call itself does.
        setError(
          isNetworkFailure(err)
            ? 'Could not reach the server. Check your connection and try again.'
            : `Could not save the proposal with the project, so it was not shared: ${err instanceof Error ? err.message : 'error'}`
        );
        return;
      }
      const { projectName, system } = useTileFlowStore.getState();
      const snapshot = buildSnapshot(draft, readBusiness(), { projectName, system: system as MeasurementSystem, geometry });
      const r = await proposalsApi.share(projectId, snapshot);
      setShared({ token: r.token, version: r.version });
      onShared();
    } catch (err) {
      setError(err instanceof ProposalError && err.status === 400 ? 'The server refused this proposal — it may be too large. Recapture with fewer pictures.' : err instanceof Error ? err.message : 'Could not share.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        onClick={() => void share()}
        disabled={busy || blocked !== null}
        title={blocked ?? 'Save this proposal on the server and get a link for your client'}
        className="btn-primary py-1 text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
        data-testid="share-proposal"
      >
        {busy ? 'Sharing…' : 'Share with client'}
      </button>
      {blocked && <span className="text-[11px] text-ink-muted">{blocked}</span>}
      {shared && (
        <span className="flex flex-wrap items-center gap-1 text-[11px]" data-testid="share-result">
          Version {shared.version} shared: <CopyLink token={shared.token} />
        </span>
      )}
      {error && <span className="text-[11px] text-red-700" role="alert">{error}</span>}
    </span>
  );
}

const STATUS: Record<SharedVersion['status'], { label: string; cls: string }> = {
  sent: { label: 'Sent', cls: 'bg-[#F0EFEB] text-ink-secondary' },
  viewed: { label: 'Viewed', cls: 'bg-sky-100 text-sky-900' },
  changes_requested: { label: 'Changes requested', cls: 'bg-amber-100 text-amber-900' },
  accepted: { label: 'Accepted', cls: 'bg-emerald-100 text-emerald-900' },
};

/** The accepted option, name and total — the total recomputed from the snapshot that was accepted. */
function AcceptedLine({ v, projectId }: { v: SharedVersion; projectId: string }) {
  const [snap, setSnap] = useState<ProposalSnapshot | null>(null);
  useEffect(() => {
    let live = true;
    proposalsApi
      .one(projectId, v.id)
      .then((r) => {
        const p = SnapshotSchema.safeParse(r.snapshot);
        if (live && p.success) setSnap(p.data as ProposalSnapshot);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [projectId, v.id]);
  const o = snap?.options.find((x) => x.id === v.acceptedOption);
  const total = snap && o ? costOption(o, snap.extras, { areaUnit: snap.areaUnit, taxPct: snap.taxPct, depositPct: snap.depositPct }, new Set(v.acceptedOptional ?? [])).total : null;
  return (
    <div className="text-[12px]" data-testid="accepted-line">
      Accepted <b>option {o?.label ?? '?'}</b>
      {o && <> — {o.name}</>} by <b>{v.acceptedName}</b> on {v.acceptedAt && dateTimeText(v.acceptedAt)}
      {total !== null && snap && <> · total <b className="font-mono">{formatMoney(total, snap.currency)}</b></>}
      {(v.acceptedOptional?.length ?? 0) > 0 && <> · with {v.acceptedOptional!.length} optional {v.acceptedOptional!.length === 1 ? 'item' : 'items'}</>}
      <div className="text-[10px] text-ink-muted">An acceptance record (name, time, option, ref. {v.acceptedHash?.slice(0, 12)}), not a legal e-signature.</div>
    </div>
  );
}

/**
 * 022 AC-4.5, AC-5.4 — every version shared for this project and what the
 * client did with it. An acceptance of a proposal that has since been edited
 * (prices, options, terms or the rooms' shape) is shown as for an earlier version.
 */
export default function SharedTab({ fingerprintNow, refreshKey }: { fingerprintNow: string | null; refreshKey: number }) {
  const projectId = useTileFlowStore((s) => s.projectId);
  const [rows, setRows] = useState<SharedVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await proposalsApi.list(projectId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);
  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (!projectId) return <p className="text-[12px] text-ink-muted">Save the project to share proposals and see what your client did with them.</p>;
  const latest = rows?.[0]?.version;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h4 className="text-[13px] font-semibold">Shared versions</h4>
        <button onClick={() => void load()} disabled={loading} className="btn-secondary py-0.5 text-[11px] disabled:opacity-50" data-testid="refresh-status">
          {loading ? 'Checking…' : 'Refresh'}
        </button>
      </div>
      {error && <p className="text-[12px] text-red-700">{error}</p>}
      {rows && rows.length === 0 && <p className="text-[12px] text-ink-muted">Nothing shared yet — use Preview as client, then Share with client.</p>}
      {rows?.map((v) => {
        const st = STATUS[v.status] ?? STATUS.sent;
        const earlier = v.status === 'accepted' && fingerprintNow !== null && v.fingerprint !== fingerprintNow;
        return (
          <div key={v.id} className="space-y-1 rounded-lg border border-hairline bg-white p-3" data-testid={`version-${v.version}`}>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <b>v{v.version}</b>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${st.cls}`} data-testid="version-status">
                {st.label}
              </span>
              <span className="text-ink-muted">shared {dateTimeText(v.createdAt)}</span>
              {v.viewedAt && <span className="text-ink-muted">· first opened {dateTimeText(v.viewedAt)}</span>}
              {v.version !== latest && <span className="text-ink-muted">· replaced by v{latest}</span>}
            </div>
            <CopyLink token={v.token} />
            {v.status === 'accepted' && <AcceptedLine v={v} projectId={projectId} />}
            {earlier && (
              <p className="rounded bg-amber-100 px-2 py-1 text-[11px] text-amber-900" data-testid="accepted-earlier">
                Accepted for an earlier version (v{v.version}) — the proposal or the design has changed since. Share again for the client to accept the new one.
              </p>
            )}
            {v.changeRequest && (
              <p className="text-[12px]" data-testid="change-request">
                Changes requested {v.changeRequestedAt && dateTimeText(v.changeRequestedAt)}: <i>“{v.changeRequest}”</i>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
