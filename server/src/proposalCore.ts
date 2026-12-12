import { createHash, randomBytes } from 'node:crypto';

/**
 * 022 — the pure parts of sharing a proposal: the token, the snapshot's hash,
 * and what the public page is allowed to see. No database, so `node:test`
 * covers them directly.
 */

/** 24 random bytes = 192 bits, base64url: 32 characters, URL-safe (AC-4.1). */
export function newToken(): string {
  return randomBytes(24).toString('base64url');
}

/** The only shape a token can have — checked before any query (AC-6.3). */
export const TOKEN = /^[A-Za-z0-9_-]{32}$/;

/** JSON with object keys sorted: equal data, equal text, equal hash. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(',')}}`;
}

/**
 * SHA-256 of the canonical JSON, hex. Taken when the snapshot is posted and
 * stored: Postgres `jsonb` reorders keys, so hashing the stored value later
 * would not reproduce it.
 */
export function snapshotHash(snapshot: unknown): string {
  return createHash('sha256').update(canonicalJson(snapshot), 'utf8').digest('hex');
}

export const OPEN_STATUSES = ['sent', 'viewed', 'changes_requested'] as const;

export interface ProposalRow {
  id: string;
  projectId: string;
  version: number;
  token: string;
  snapshot: unknown;
  snapshotHash: string;
  fingerprint: string;
  createdAt: Date;
  status: string;
  viewedAt: Date | null;
  acceptedOption: string | null;
  acceptedName: string | null;
  acceptedAt: Date | null;
  acceptedHash: string | null;
  acceptedOptional: unknown;
  changeRequest: string | null;
  changeRequestedAt: Date | null;
}

/**
 * What `GET /api/proposals/:token` returns (AC-4.2): the snapshot and the
 * page's own state. Never the project id, the row id, the fingerprint or the
 * token itself; another proposal only as a link to the latest version.
 */
export function publicView(row: ProposalRow, latest: { version: number; token: string } | null) {
  return {
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    snapshot: row.snapshot,
    accepted: row.acceptedAt
      ? {
          option: row.acceptedOption,
          name: row.acceptedName,
          at: row.acceptedAt.toISOString(),
          optional: Array.isArray(row.acceptedOptional) ? row.acceptedOptional : [],
          hash: row.acceptedHash,
        }
      : null,
    changes: row.changeRequestedAt ? { message: row.changeRequest, at: row.changeRequestedAt.toISOString() } : null,
    latest: latest && latest.version > row.version ? `/p/${latest.token}` : null,
  };
}

/** The ids a client may accept and tick, from the stored snapshot. */
export function snapshotChoices(snapshot: unknown): { options: Set<string>; optional: Set<string> } {
  const s = (snapshot ?? {}) as { options?: { id?: unknown }[]; extras?: { id?: unknown; kind?: unknown }[] };
  const ids = (xs: { id?: unknown }[] | undefined) => new Set((xs ?? []).map((x) => x.id).filter((x): x is string => typeof x === 'string'));
  return {
    options: ids(s.options),
    optional: ids((s.extras ?? []).filter((e) => e.kind === 'optional-off' || e.kind === 'optional-on')),
  };
}
