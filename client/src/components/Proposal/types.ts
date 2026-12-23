/**
 * 022 — the customer proposal's data: the installer's draft (saved with the
 * project as `Project.proposal`) and the immutable snapshot a client sees.
 *
 * Kept free of the store and of React so the public page (`/p/<token>`) can
 * import it without pulling in the planner. The server mirrors these shapes in
 * `server/src/validation.ts`; the caps below are the same numbers.
 */
import { z } from 'zod';
import { PriceListSchema, type PriceList } from './priceList';

export type AreaUnit = 'm2' | 'ft2';
export type TilePriceUnit = 'tile' | 'area' | 'box' | 'sheet';
export type ExtraKind = 'included' | 'optional-off' | 'optional-on';

export const MAX_OPTIONS = 3;
export const MAX_SURFACES = 120;
export const MAX_EXTRAS = 30;
export const MAX_LIST = 20;
export const MAX_TIMELINE = 12;
/** A picture's data URL: a ~900 px JPEG is 60–200 KB of base64 */
export const MAX_PICTURE_CHARS = 400_000;
/** The installer's logo, downscaled to 256 px in the browser */
export const MAX_LOGO_CHARS = 60_000;
/** The whole share body */
export const MAX_SNAPSHOT_BYTES = 3_000_000;
export const OPTION_LETTERS = ['A', 'B', 'C'] as const;

/** One room or wall run in an option — the engine's figures at capture time. */
export interface OptionSurface {
  id: string;
  kind: 'floor' | 'wall';
  name: string;
  /** The engine's `roomArea`, mm² */
  areaMm2: number;
  tile: { width: number; height: number; grout: number; pattern: string };
  /** `productKey` — what a tile price is keyed on */
  product: string;
  look: { color: string; color2?: string; grout: string };
  /** Tiles placed (full + cut) */
  placed: number;
  /** Tiles to order per colour (one entry, or light then dark for a checkerboard) */
  orders: number[];
  /** Installer-only: the buffer the order includes. Never in a snapshot. */
  bufferPct?: number;
  /** Pieces in a box */
  perBox: number | null;
  /** Boxes for the order, when the box size is known */
  boxes: number | null;
  /** The engine's waste % */
  wastePct: number;
  /** 027 — a wall run's exposed edge for trim, mm (top edges, steps, outside corners); absent before 027 */
  trimMm?: number;
  /** 027 — niches on a wall run; absent before 027 */
  niches?: number;
  /** 032 — the part of `areaMm2` inside niches; absent when none is tiled inside, and before 032 */
  nicheMm2?: number;
  /** 035 — absent when the product is sold by the piece, and before 035 */
  sheets?: SurfaceSheets;
}

/** 035 — a surface's part of the job's whole sheets (`utils/sheets.ts`); one entry per colour, as `orders`. */
export interface SurfaceSheets {
  /** Pieces on a sheet */
  pieces: number;
  /** What a sheet covers, mm² */
  areaMm2: number;
  /** Sheets in a box */
  perBox: number | null;
  /** Sheets this surface uses, unrounded */
  needs: number[];
  /** Whole sheets: over every surface of the product they add up to the job's, so one can be 0 */
  counts: number[];
}

export interface TilePrice {
  amount: number;
  per: TilePriceUnit;
}

/**
 * 027 — a priced line that is neither tile nor area labour: edge trim, a niche,
 * a material, drain / demolition / prep, or one the installer typed. Its
 * quantity is frozen when filled, so a snapshot costs without the store.
 */
export interface OptionItem {
  id: string;
  /** The room / run it is grouped under; null = "Materials and other work" */
  surfaceId: string | null;
  label: string;
  qty: number;
  unit: string;
  unitPrice: number;
  /** 'list' = filled from My prices; 'manual' = typed */
  source: 'list' | 'manual';
  /** What it was filled from: 'trim', 'niche', 'drain', 'demo', 'prep', 'material:<id>' */
  ref?: string;
  /** The installer changed it: a refill keeps it */
  edited?: boolean;
}

export const MAX_ITEMS = 60;

export interface OptionPrices {
  /** By product key */
  tile: Record<string, TilePrice>;
  /** Labour per m² / ft² of tiled area; null = no labour line. Walls too, unless `labourWall` is set. */
  labour: number | null;
  /** 027 — labour per m² / ft² of wall; absent = walls use `labour` (022) */
  labourWall?: number | null;
  /** 027 — trim, niches, materials and other lines */
  items?: OptionItem[];
}

export interface OptionPictures {
  /** The Finish plan picture, a JPEG data URL */
  plan: string | null;
  /** 3D pictures of up to two wall runs */
  walls: { name: string; url: string }[];
}

export interface ProposalOption {
  id: string;
  name: string;
  note: string;
  capturedAt: string;
  geometrySig: string;
  surfaces: OptionSurface[];
  pictures: OptionPictures;
  prices: OptionPrices;
}

export interface ExtraItem {
  id: string;
  name: string;
  /** 'area' takes the option's tiled area as the quantity */
  qtyMode: 'fixed' | 'area';
  qty: number;
  unit: string;
  unitPrice: number;
  kind: ExtraKind;
  fromEstimate?: boolean;
}

export interface TimelineStep {
  step: string;
  when: string;
}

/** 027 R4 — the "before" photo, and which of the option's pictures is the "after". */
export interface BeforeAfter {
  photo: string;
  after: 'plan' | '3d';
}

export interface ProposalDraft {
  v: 1;
  currency: string;
  areaUnit: AreaUnit;
  client: { name: string; address: string };
  options: ProposalOption[];
  recommended: string | null;
  extras: ExtraItem[];
  taxPct: number;
  depositPct: number;
  included: string[];
  excluded: string[];
  allowances: string[];
  timeline: TimelineStep[];
  validUntil: string | null;
  notes: string;
  /** 027 — the price list this proposal was last priced with (installer-only; never in a snapshot) */
  priceList?: PriceList;
  /** 027 — before photo and after choice; absent = none */
  before?: BeforeAfter | null;
}

export const EMPTY_DRAFT: ProposalDraft = {
  v: 1,
  currency: '$',
  areaUnit: 'm2',
  client: { name: '', address: '' },
  options: [],
  recommended: null,
  extras: [],
  taxPct: 0,
  depositPct: 0,
  included: [],
  excluded: [],
  allowances: [],
  timeline: [],
  validUntil: null,
  notes: '',
};

export interface Business {
  name: string;
  phone: string;
  email: string;
  web: string;
  address: string;
  /** A small PNG / JPEG data URL, or null */
  logo: string | null;
}

export const EMPTY_BUSINESS: Business = { name: '', phone: '', email: '', web: '', address: '', logo: null };

/** A surface as the client sees it: no buffer %, nothing about cuts. */
export type ClientSurface = Omit<OptionSurface, 'bufferPct'>;

export interface SnapshotOption {
  id: string;
  label: 'A' | 'B' | 'C';
  name: string;
  note: string;
  recommended: boolean;
  pictures: OptionPictures;
  surfaces: ClientSurface[];
  prices: OptionPrices;
}

/** What is shared: immutable once sent, rendered by `ProposalDocument`. */
export interface ProposalSnapshot {
  v: 1;
  issuedAt: string;
  business: Business;
  client: { name: string; address: string };
  projectName: string;
  currency: string;
  areaUnit: AreaUnit;
  system: 'metric' | 'imperial';
  options: SnapshotOption[];
  extras: ExtraItem[];
  taxPct: number;
  depositPct: number;
  included: string[];
  excluded: string[];
  allowances: string[];
  timeline: TimelineStep[];
  validUntil: string | null;
  notes: string;
  /** 027 — before / after block; absent = none */
  before?: BeforeAfter | null;
  /** Of the draft and the design it was built from — "an earlier version" when it differs (AC-5.4) */
  fingerprint: string;
}

// ─── Zod — what the public page and the store accept ──────────────────────────

const text = (max: number) => z.string().max(max);
const money = z.number().finite().min(0).max(10_000_000);
const picture = z.string().max(MAX_PICTURE_CHARS).regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const id = z.string().regex(/^[A-Za-z0-9_:-]{1,60}$/);
const count = z.number().int().min(0).max(10_000_000);

export const SurfaceSchema = z
  .object({
    id,
    kind: z.enum(['floor', 'wall']),
    name: text(100),
    areaMm2: z.number().finite().min(0).max(1e12),
    tile: z.object({
      width: z.number().positive().max(10_000),
      height: z.number().positive().max(10_000),
      grout: z.number().min(0).max(100),
      pattern: text(30),
    }).strict(),
    product: z.string().regex(/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/),
    look: z.object({ color: hex, color2: hex.optional(), grout: hex }).strict(),
    placed: count,
    orders: z.array(count).min(1).max(4),
    bufferPct: z.number().int().min(0).max(50).optional(),
    perBox: z.number().int().min(1).max(10_000_000).nullable(),
    boxes: count.nullable(),
    wastePct: z.number().finite().min(0).max(100),
    trimMm: z.number().finite().min(0).max(1e7).optional(),
    niches: z.number().int().min(0).max(100).optional(),
    nicheMm2: z.number().finite().min(0).max(1e12).optional(),
    // 035 — sold on sheets: what was counted when captured; absent when sold by the piece
    sheets: z
      .object({
        pieces: z.number().int().min(1).max(10_000),
        areaMm2: z.number().positive().max(1e8),
        perBox: z.number().int().min(1).max(1_000).nullable(),
        needs: z.array(z.number().finite().min(0).max(1e7)).min(1).max(4),
        counts: z.array(count).min(1).max(4),
      })
      .strict()
      .optional(),
  })
  .strict();

export const ItemSchema = z
  .object({
    id,
    surfaceId: id.nullable(),
    label: z.string().min(1).max(120),
    qty: z.number().finite().min(0).max(1_000_000),
    unit: text(24),
    unitPrice: money,
    source: z.enum(['list', 'manual']),
    ref: z.string().regex(/^(trim|niche|drain|demo|prep|material:[A-Za-z0-9_-]{1,40})$/).optional(),
    edited: z.boolean().optional(),
  })
  .strict();

export const BeforeSchema = z.object({ photo: picture, after: z.enum(['plan', '3d']) }).strict();

export const PricesSchema = z
  .object({
    tile: z
      .record(z.string().regex(/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/), z.object({ amount: money, per: z.enum(['tile', 'area', 'box', 'sheet']) }).strict())
      .refine((r) => Object.keys(r).length <= 60, 'At most 60 tile prices'),
    labour: money.nullable(),
    labourWall: money.nullable().optional(),
    items: z.array(ItemSchema).max(MAX_ITEMS).optional(),
  })
  .strict();

export const PicturesSchema = z
  .object({ plan: picture.nullable(), walls: z.array(z.object({ name: text(100), url: picture }).strict()).max(2) })
  .strict();

export const ExtraSchema = z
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

export const SnapshotSchema = z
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
        logo: z.string().max(MAX_LOGO_CHARS).regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/).nullable(),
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
            label: z.enum(OPTION_LETTERS),
            name: text(80),
            note: text(200),
            recommended: z.boolean(),
            pictures: PicturesSchema,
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
    before: BeforeSchema.nullable().optional(),
    fingerprint: z.string().regex(/^[0-9a-f]{16}$/),
  })
  .strict();

export const OptionSchema = z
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
  .strict();

export const DraftSchema = z
  .object({
    v: z.literal(1),
    currency: z.string().min(1).max(4),
    areaUnit: z.enum(['m2', 'ft2']),
    client: z.object({ name: text(120), address: text(300) }).strict(),
    options: z.array(OptionSchema).max(MAX_OPTIONS),
    recommended: id.nullable(),
    extras: z.array(ExtraSchema).max(MAX_EXTRAS),
    taxPct: z.number().finite().min(0).max(30),
    depositPct: z.number().finite().min(0).max(100),
    ...lists,
    priceList: PriceListSchema.optional(),
    before: BeforeSchema.nullable().optional(),
  })
  .strict();
