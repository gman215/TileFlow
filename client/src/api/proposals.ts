/**
 * 022 — the proposal routes. Store-free: the public page imports this too.
 * Every call has a timeout, so a slow or dead network ends in a message, never
 * a spinner that does not stop.
 */
import type { ProposalSnapshot } from '../components/Proposal/types';

export class ProposalError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly latest?: string,
    readonly retryAfterSeconds?: number
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 20_000;
/** A share carries pictures (up to ~3 MB): on a slow 3G uplink that is over a minute. */
const SHARE_TIMEOUT_MS = 120_000;

async function call<T>(path: string, init?: RequestInit, timeoutMs = TIMEOUT_MS): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const slow = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new ProposalError(slow ? 'The server took too long to answer. Try again.' : 'Could not reach the server. Check your connection and try again.', 0, 'network');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; code?: string; latest?: string; retryAfterSeconds?: number };
    const message =
      res.status === 429
        ? `Too many attempts — try again in ${Math.ceil((b.retryAfterSeconds ?? 60) / 60)} min.`
        : res.status === 413
          ? 'That is too large to send.'
          : res.status >= 500
            ? 'The server could not do that just now. Try again shortly.'
            : b.error ?? 'Request failed';
    throw new ProposalError(message, res.status, b.code, b.latest, b.retryAfterSeconds);
  }
  return body as T;
}

export interface Shared {
  id: string;
  token: string;
  version: number;
  createdAt: string;
  status: string;
  url: string;
}

export interface Acceptance {
  option: string;
  name: string;
  at: string;
  optional: string[];
  hash: string;
}

/** A shared version as the installer's app lists it. */
export interface SharedVersion {
  id: string;
  version: number;
  token: string;
  status: 'sent' | 'viewed' | 'accepted' | 'changes_requested';
  createdAt: string;
  viewedAt: string | null;
  acceptedOption: string | null;
  acceptedName: string | null;
  acceptedAt: string | null;
  acceptedHash: string | null;
  acceptedOptional: string[] | null;
  changeRequest: string | null;
  changeRequestedAt: string | null;
  fingerprint: string;
  snapshotHash: string;
}

/** What `/p/<token>` gets. The snapshot is checked with Zod before it is shown. */
export interface PublicProposalDTO {
  version: number;
  createdAt: string;
  status: SharedVersion['status'];
  snapshot: unknown;
  accepted: Acceptance | null;
  changes: { message: string; at: string } | null;
  latest: string | null;
}

export const proposalsApi = {
  share: (projectId: string, snapshot: ProposalSnapshot) =>
    call<Shared>(`/projects/${encodeURIComponent(projectId)}/proposals`, { method: 'POST', body: JSON.stringify({ snapshot }) }, SHARE_TIMEOUT_MS),
  list: (projectId: string) => call<SharedVersion[]>(`/projects/${encodeURIComponent(projectId)}/proposals`),
  one: (projectId: string, id: string) => call<SharedVersion & { snapshot: unknown }>(`/projects/${encodeURIComponent(projectId)}/proposals/${encodeURIComponent(id)}`),
  read: (token: string) => call<PublicProposalDTO>(`/proposals/${token}`),
  accept: (token: string, body: { name: string; option: string; optional: string[] }) =>
    call<{ status: 'accepted'; accepted: Acceptance }>(`/proposals/${token}/accept`, { method: 'POST', body: JSON.stringify({ accept: true, ...body }) }),
  changes: (token: string, message: string) =>
    call<{ status: 'changes_requested'; changes: { message: string; at: string } }>(`/proposals/${token}/changes`, { method: 'POST', body: JSON.stringify({ message }) }),
};

export const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
