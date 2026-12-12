import { Router, Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import type { ZodSchema } from 'zod';
import { prisma } from '../db.js';
import { asyncHandler, validate } from '../middleware/index.js';
import { rateLimit } from '../rateLimit.js';
import { AcceptSchema, ChangesSchema, ShareProposalSchema } from '../proposalSchemas.js';
import { newToken, OPEN_STATUSES, publicView, snapshotChoices, snapshotHash, TOKEN } from '../proposalCore.js';

/**
 * 022 — sharing a customer proposal.
 *
 * `installer` is mounted at /api/projects/:id/proposals (the app's side: share,
 * list, read one). `publicRoutes` is mounted at /api/proposals and is all a
 * client's browser ever calls: read by token, accept, request changes.
 *
 * Token hygiene (AC-6.3): the format is checked before any query; lookups are
 * `findUnique` + a null check and writes go by row id, so no Prisma error ever
 * echoes a token; public handlers catch their own errors and log a fixed line.
 */

const MINUTE = 60_000;

// ─── Installer side ───────────────────────────────────────────────────────────

export const installer = Router({ mergeParams: true });

/** Fields the app's status list needs — never the snapshot, which can be MBs. */
const LIST_FIELDS = {
  id: true,
  version: true,
  token: true,
  status: true,
  createdAt: true,
  viewedAt: true,
  acceptedOption: true,
  acceptedName: true,
  acceptedAt: true,
  acceptedHash: true,
  acceptedOptional: true,
  changeRequest: true,
  changeRequestedAt: true,
  fingerprint: true,
  snapshotHash: true,
} as const;

installer.post(
  '/',
  rateLimit(20, 10 * MINUTE),
  validate(ShareProposalSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const projectId = req.params.id;
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const { snapshot } = req.body;
    const hash = snapshotHash(snapshot);
    // The next version for the project; two shares at once collide on
    // (projectId, version) and the loser tries again.
    for (let attempt = 0; attempt < 3; attempt++) {
      const last = await prisma.proposal.findFirst({ where: { projectId }, orderBy: { version: 'desc' }, select: { version: true } });
      try {
        const row = await prisma.proposal.create({
          data: {
            projectId,
            version: (last?.version ?? 0) + 1,
            token: newToken(),
            snapshot,
            snapshotHash: hash,
            fingerprint: snapshot.fingerprint,
          },
          select: { id: true, token: true, version: true, createdAt: true, status: true },
        });
        res.status(201).json({ ...row, url: `/p/${row.token}` });
        return;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        throw err;
      }
    }
    res.status(409).json({ error: 'Another share was in progress — try again.' });
  })
);

installer.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const rows = await prisma.proposal.findMany({ where: { projectId: req.params.id }, orderBy: { version: 'desc' }, select: LIST_FIELDS });
    res.json(rows);
  })
);

installer.get(
  '/:pid',
  asyncHandler(async (req: Request, res: Response) => {
    const row = await prisma.proposal.findFirst({ where: { id: req.params.pid, projectId: req.params.id }, select: { ...LIST_FIELDS, snapshot: true } });
    if (!row) {
      res.status(404).json({ error: 'Proposal not found' });
      return;
    }
    res.json(row);
  })
);

// ─── Public side ──────────────────────────────────────────────────────────────

export const publicRoutes = Router();

publicRoutes.use((_req, res, next) => {
  // A proposal is private to whoever has the link (AC-4.2).
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const readLimit = rateLimit(120, MINUTE);
const writeLimit = rateLimit(10, 10 * MINUTE);

/** A public handler: the token checked first, errors caught here with nothing of the request logged. */
function guarded(handler: (req: Request<{ token: string }>, res: Response, token: string) => Promise<void>) {
  return (req: Request<{ token: string }>, res: Response, _next: NextFunction) => {
    const token = req.params.token;
    if (typeof token !== 'string' || !TOKEN.test(token)) {
      res.status(404).json({ error: 'Proposal not found' });
      return;
    }
    handler(req, res, token).catch((err: unknown) => {
      console.error('Public proposal route failed:', err instanceof Prisma.PrismaClientKnownRequestError ? err.code : err instanceof Error ? err.name : 'error');
      if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
    });
  };
}

/** Zod for a public body, without handing anything to the shared error handler. */
function body<S extends ZodSchema>(schema: S, req: Request, res: Response): import('zod').infer<S> | null {
  const r = schema.safeParse(req.body);
  if (!r.success) {
    res.status(400).json({ error: 'Validation error', details: r.error.errors.map((e) => ({ path: e.path, message: e.message })) });
    return null;
  }
  return r.data;
}

async function latestOf(projectId: string) {
  return prisma.proposal.findFirst({ where: { projectId }, orderBy: { version: 'desc' }, select: { version: true, token: true } });
}

publicRoutes.get(
  '/:token',
  readLimit,
  guarded(async (_req, res, token) => {
    let row = await prisma.proposal.findUnique({ where: { token } });
    if (!row) {
      res.status(404).json({ error: 'Proposal not found' });
      return;
    }
    // The first open of the link (AC-4.5).
    if (row.status === 'sent') {
      const now = new Date();
      const r = await prisma.proposal.updateMany({ where: { id: row.id, status: 'sent' }, data: { status: 'viewed', viewedAt: now } });
      if (r.count === 1) row = { ...row, status: 'viewed', viewedAt: now };
    }
    res.json(publicView(row, await latestOf(row.projectId)));
  })
);

/** The proposal if it can still be answered, else the 404 / 409 already sent. */
async function openProposal(res: Response, token: string) {
  const row = await prisma.proposal.findUnique({ where: { token } });
  if (!row) {
    res.status(404).json({ error: 'Proposal not found' });
    return null;
  }
  const latest = await latestOf(row.projectId);
  if (latest && latest.version > row.version) {
    res.status(409).json({ error: 'This proposal has been updated.', code: 'superseded', latest: `/p/${latest.token}` });
    return null;
  }
  if (row.status === 'accepted') {
    res.status(409).json({ error: 'This proposal has already been accepted.', code: 'accepted' });
    return null;
  }
  return row;
}

publicRoutes.post(
  '/:token/accept',
  writeLimit,
  guarded(async (req, res, token) => {
    const input = body(AcceptSchema, req, res);
    if (!input) return;
    const row = await openProposal(res, token);
    if (!row) return;
    const choices = snapshotChoices(row.snapshot);
    if (!choices.options.has(input.option) || input.optional.some((id) => !choices.optional.has(id))) {
      res.status(400).json({ error: 'That option is not in this proposal.' });
      return;
    }
    const at = new Date();
    const optional = [...new Set(input.optional)];
    const r = await prisma.proposal.updateMany({
      where: { id: row.id, status: { in: [...OPEN_STATUSES] } },
      data: { status: 'accepted', acceptedOption: input.option, acceptedName: input.name, acceptedAt: at, acceptedHash: row.snapshotHash, acceptedOptional: optional },
    });
    if (r.count !== 1) {
      res.status(409).json({ error: 'This proposal has already been accepted.', code: 'accepted' });
      return;
    }
    res.json({ status: 'accepted', accepted: { option: input.option, name: input.name, at: at.toISOString(), optional, hash: row.snapshotHash } });
  })
);

publicRoutes.post(
  '/:token/changes',
  writeLimit,
  guarded(async (req, res, token) => {
    const input = body(ChangesSchema, req, res);
    if (!input) return;
    const row = await openProposal(res, token);
    if (!row) return;
    const at = new Date();
    const r = await prisma.proposal.updateMany({
      where: { id: row.id, status: { in: [...OPEN_STATUSES] } },
      data: { status: 'changes_requested', changeRequest: input.message, changeRequestedAt: at },
    });
    if (r.count !== 1) {
      res.status(409).json({ error: 'This proposal has already been accepted.', code: 'accepted' });
      return;
    }
    res.json({ status: 'changes_requested', changes: { message: input.message, at: at.toISOString() } });
  })
);
