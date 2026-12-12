import { z } from 'zod';

/**
 * 022 — the customer proposal's shapes, server side: the installer's draft
 * (saved as `Project.proposal`), the snapshot a share posts, and the client's
 * accept / request-changes bodies. Mirrors `client/src/components/Proposal/
 * types.ts` with the same caps; `test/proposal.test.ts` parses one fixture with
 * both so they cannot drift apart unnoticed.
 */

export const MAX_OPTIONS = 3;
export const MAX_SURFACES = 120;
export const MAX_EXTRAS = 30;
export const MAX_LIST = 20;
export const MAX_TIMELINE = 12;
export const MAX_PICTURE_CHARS = 400_000;
export const MAX_LOGO_CHARS = 60_000;
/** The whole snapshot, serialised */
export const MAX_SNAPSHOT_BYTES = 3_000_000;

const text = (max: number) => z.string().max(max);
const money = z.number().finite().min(0).max(10_000_000);
const dataUrl = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;
const picture = z.string().max(MAX_PICTURE_CHARS).regex(dataUrl);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const id = z.string().regex(/^[A-Za-z0-9_:-]{1,60}$/);
const count = z.number().int().min(0).max(10_000_000);
const product = z.string().regex(/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/);

const SurfaceSchema = z
  .object({
    id,
    kind: z.enum(['floor', 'wall']),
    name: text(100),
    areaMm2: z.number().finite().min(0).max(1e12),
    tile: z
      .object({
        width: z.number().positive().max(10_000),
        height: z.number().positive().max(10_000),
        grout: z.number().min(0).max(100),
        pattern: text(30),
      })
      .strict(),
    product,
    look: z.object({ color: hex, color2: hex.optional(), grout: hex }).strict(),
    placed: count,
    orders: z.array(count).min(1).max(2),
    bufferPct: z.number().int().min(0).max(50).optional(),
    perBox: z.number().int().min(1).max(10_000).nullable(),
    boxes: count.nullable(),
    wastePct: z.number().finite().min(0).max(100),
  })
  .strict();

const PricesSchema = z
  .object({
    tile: z
      .record(product, z.object({ amount: money, per: z.enum(['tile', 'area', 'box']) }).strict())
      .refine((r) => Object.keys(r).length <= 60, 'At most 60 tile prices'),
    labour: money.nullable(),
  })
  .strict();

const PicturesSchema = z
  .object({ plan: picture.nullable(), walls: z.array(z.object({ name: text(100), url: picture }).strict()).max(2) })
  .strict();

const ExtraSchema = z
  .object({
    id,
    name: z.string().min(1).max(120),
    qtyMode: z.enum(['fixed', 'area']),
    qty: z.number().finite().min(0).max(1_000_000),
    unit: text(24),
    unitPrice: money,
    kind: z.enum(['included', 'optional-off', 'optional-on']),
    fromEstimate: z.boolean().optional(),
  })
  .strict();

const lists = {
  included: z.array(text(200)).max(MAX_LIST),
  excluded: z.array(text(200)).max(MAX_LIST),
  allowances: z.array(text(200)).max(MAX_LIST),
  timeline: z.array(z.object({ step: text(120), when: text(60) }).strict()).max(MAX_TIMELINE),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  notes: text(1000),
};

/** Serialised size in bytes — the cap is on what is stored, not on what parsed. */
const within = (max: number) => (v: unknown) => Buffer.byteLength(JSON.stringify(v), 'utf8') <= max;

export const ProposalDraftSchema = z
  .object({
    v: z.literal(1),
    currency: z.string().min(1).max(4),
    areaUnit: z.enum(['m2', 'ft2']),
    client: z.object({ name: text(120), address: text(300) }).strict(),
    options: z
      .array(
        z
          .object({
            id,
            name: text(80),
            note: text(200),
            capturedAt: z.string().max(40),
            geometrySig: z.string().max(20_000),
            surfaces: z.array(SurfaceSchema).min(1).max(MAX_SURFACES),
            pictures: PicturesSchema,
            prices: PricesSchema,
          })
          .strict()
      )
      .max(MAX_OPTIONS),
    recommended: id.nullable(),
    extras: z.array(ExtraSchema).max(MAX_EXTRAS),
    taxPct: z.number().finite().min(0).max(30),
    depositPct: z.number().finite().min(0).max(100),
    ...lists,
  })
  .strict()
  .refine(within(MAX_SNAPSHOT_BYTES), 'The proposal is too large — recapture with fewer pictures');

export const ProposalSnapshotSchema = z
  .object({
    v: z.literal(1),
    issuedAt: z.string().max(40),
    business: z
      .object({
        name: text(120),
        phone: text(60),
        email: text(120),
        web: text(200),
        address: text(300),
        logo: z.string().max(MAX_LOGO_CHARS).regex(dataUrl).nullable(),
      })
      .strict(),
    client: z.object({ name: text(120), address: text(300) }).strict(),
    projectName: text(200),
    currency: z.string().min(1).max(4),
    areaUnit: z.enum(['m2', 'ft2']),
    system: z.enum(['metric', 'imperial']),
    options: z
      .array(
        z
          .object({
            id,
            label: z.enum(['A', 'B', 'C']),
            name: text(80),
            note: text(200),
            recommended: z.boolean(),
            pictures: PicturesSchema,
            // The client never sees the buffer % (AC-3.3): refused, not stripped.
            surfaces: z.array(SurfaceSchema.omit({ bufferPct: true })).min(1).max(MAX_SURFACES),
            prices: PricesSchema,
          })
          .strict()
      )
      .min(1)
      .max(MAX_OPTIONS),
    extras: z.array(ExtraSchema).max(MAX_EXTRAS),
    taxPct: z.number().finite().min(0).max(30),
    depositPct: z.number().finite().min(0).max(100),
    ...lists,
    fingerprint: z.string().regex(/^[0-9a-f]{16}$/),
  })
  .strict()
  .superRefine((s, ctx) => {
    const ids = s.options.map((o) => o.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Option ids repeat' });
    if (s.options.some((o, i) => o.label !== ['A', 'B', 'C'][i])) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Options are lettered A, B, C in order' });
    if (s.options.filter((o) => o.recommended).length > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'At most one recommended option' });
    const extras = s.extras.map((e) => e.id);
    if (new Set(extras).size !== extras.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['extras'], message: 'Extra ids repeat' });
  })
  .refine(within(MAX_SNAPSHOT_BYTES), 'The proposal is too large — recapture with fewer pictures');

export const ShareProposalSchema = z.object({ snapshot: ProposalSnapshotSchema }).strict();

export const AcceptSchema = z
  .object({
    accept: z.literal(true),
    name: z.string().trim().min(1).max(120),
    option: id,
    optional: z.array(id).max(MAX_EXTRAS).default([]),
  })
  .strict();

export const ChangesSchema = z.object({ message: z.string().trim().min(1).max(2000) }).strict();

export type ProposalSnapshotInput = z.infer<typeof ProposalSnapshotSchema>;
