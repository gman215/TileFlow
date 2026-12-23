/**
 * 027 R1 — "My prices": the installer's own rates, reused on every proposal.
 *
 * Kept in this browser (like 022's business details) and copied into the
 * proposal draft when used, so the project carries the prices it was quoted
 * with. Installer-only: never part of a client snapshot or the fingerprint.
 *
 * Store-free and planner-free: `types.ts` (which the public page imports)
 * imports the schema from here, so nothing heavy may be imported.
 */
import { z } from 'zod';

export type ListUnit = 'm2' | 'ft2';
export type LabourKey = 'floor' | 'wall' | 'trim' | 'niche' | 'drain' | 'demo' | 'prep';

export interface ListProduct {
  id: string;
  name: string;
  /** Tile size, mm; a hexagon's width is across the flats */
  width: number;
  height: number;
  hex: boolean;
  /** Null until typed: a product without a price prices nothing (never $0) */
  price: number | null;
  per: 'box' | 'area' | 'tile' | 'sheet';
  /** Pieces in a box, when known */
  perBox: number | null;
  /** Area a box covers, in the list's unit, when known */
  coverage: number | null;
}

export interface ListMaterial {
  id: string;
  name: string;
  kind: 'thinset' | 'grout' | 'membrane' | 'other';
  /** "bag", "pail", "roll" */
  unit: string;
  price: number;
  /** Area one unit covers, in the list's unit */
  coverage: number;
  on: 'floor' | 'wall' | 'all';
}

export interface PriceList {
  v: 1;
  /** Area unit of every per-area rate and coverage; lengths are then m or ft */
  unit: ListUnit;
  products: ListProduct[];
  labour: Partial<Record<LabourKey, number>>;
  materials: ListMaterial[];
  supplier: { name: string; email: string };
}

export const MAX_LIST_PRODUCTS = 60;
export const MAX_LIST_MATERIALS = 20;

export const EMPTY_PRICE_LIST: PriceList = { v: 1, unit: 'ft2', products: [], labour: {}, materials: [], supplier: { name: '', email: '' } };

export const LENGTH_LABEL: Record<ListUnit, string> = { m2: 'm', ft2: 'ft' };

/** The labour rates, in the order the editor shows them, with what each is charged per. */
export const LABOUR: { key: LabourKey; label: string; per: 'area' | 'length' | 'each'; client: string }[] = [
  { key: 'floor', label: 'Floor tiling', per: 'area', client: 'Installation labour' },
  { key: 'wall', label: 'Wall tiling', per: 'area', client: 'Installation labour' },
  { key: 'trim', label: 'Edge trim', per: 'length', client: 'Edge trim (finished edges)' },
  { key: 'niche', label: 'Niche', per: 'each', client: 'Shower niche' },
  { key: 'drain', label: 'Drain', per: 'each', client: 'Drain' },
  { key: 'demo', label: 'Demolition', per: 'each', client: 'Remove old flooring / tile' },
  { key: 'prep', label: 'Prep / levelling', per: 'each', client: 'Surface prep and levelling' },
];

export const MATERIAL_KINDS: { kind: ListMaterial['kind']; label: string; client: string }[] = [
  { kind: 'thinset', label: 'Thinset', client: 'Tile adhesive (thinset)' },
  { kind: 'grout', label: 'Grout', client: 'Grout' },
  { kind: 'membrane', label: 'Membrane', client: 'Waterproofing membrane' },
  { kind: 'other', label: 'Other', client: '' },
];

const money = z.number().finite().min(0).max(10_000_000);
const listId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);

export const ListProductSchema = z
  .object({
    id: listId,
    name: z.string().max(80),
    width: z.number().positive().max(10_000),
    height: z.number().positive().max(10_000),
    hex: z.boolean(),
    price: money.nullable(),
    per: z.enum(['box', 'area', 'tile', 'sheet']),
    perBox: z.number().int().min(1).max(10_000).nullable(),
    coverage: z.number().positive().max(10_000).nullable(),
  })
  .strict();

export const ListMaterialSchema = z
  .object({
    id: listId,
    name: z.string().max(80),
    kind: z.enum(['thinset', 'grout', 'membrane', 'other']),
    unit: z.string().max(16),
    price: money,
    coverage: z.number().positive().max(100_000),
    on: z.enum(['floor', 'wall', 'all']),
  })
  .strict();

export const PriceListSchema = z
  .object({
    v: z.literal(1),
    unit: z.enum(['m2', 'ft2']),
    products: z.array(ListProductSchema).max(MAX_LIST_PRODUCTS),
    labour: z
      .object({ floor: money, wall: money, trim: money, niche: money, drain: money, demo: money, prep: money })
      .partial()
      .strict(),
    materials: z.array(ListMaterialSchema).max(MAX_LIST_MATERIALS),
    supplier: z.object({ name: z.string().max(120), email: z.string().max(120) }).strict(),
  })
  .strict();

/**
 * Stored settings are outside input: keep what is well formed, item by item —
 * one bad product does not lose the whole list.
 */
export function parsePriceList(raw: unknown): PriceList {
  if (!raw || typeof raw !== 'object') return structuredClone(EMPTY_PRICE_LIST);
  const o = raw as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  const products = arr(o.products)
    .map((p) => ListProductSchema.safeParse(p))
    .filter((r) => r.success)
    .map((r) => r.data as ListProduct)
    .slice(0, MAX_LIST_PRODUCTS);
  const materials = arr(o.materials)
    .map((p) => ListMaterialSchema.safeParse(p))
    .filter((r) => r.success)
    .map((r) => r.data as ListMaterial)
    .slice(0, MAX_LIST_MATERIALS);
  const labour: PriceList['labour'] = {};
  const lr = (o.labour && typeof o.labour === 'object' ? o.labour : {}) as Record<string, unknown>;
  for (const { key } of LABOUR) {
    const v = lr[key];
    if (money.safeParse(v).success) labour[key] = v as number;
  }
  const sup = (o.supplier && typeof o.supplier === 'object' ? o.supplier : {}) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  return {
    v: 1,
    unit: o.unit === 'm2' ? 'm2' : 'ft2',
    products,
    labour,
    materials,
    supplier: { name: str(sup.name, 120), email: str(sup.email, 120) },
  };
}

/** Nothing priced: no products, rates or materials (a supplier alone prices nothing). */
export const isEmptyList = (l: PriceList | null | undefined) =>
  !l || (l.products.length === 0 && l.materials.length === 0 && Object.keys(l.labour).length === 0);

const sorted = (v: unknown): unknown =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])]))
    : Array.isArray(v)
      ? v.map(sorted)
      : v;

export const listsEqual = (a: PriceList | null | undefined, b: PriceList | null | undefined) => JSON.stringify(sorted(a ?? null)) === JSON.stringify(sorted(b ?? null));

const KEY = 'tileflow.prices.v1';

export function readPriceList(): PriceList {
  try {
    const raw = localStorage.getItem(KEY);
    return parsePriceList(raw ? JSON.parse(raw) : null);
  } catch {
    return structuredClone(EMPTY_PRICE_LIST);
  }
}

/** False when the browser refused (private mode, quota) — the editor says so. */
export function writePriceList(l: PriceList): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(parsePriceList(l)));
    return true;
  } catch {
    return false;
  }
}

/** A short random id for a list row. */
export function listRowId(prefix: 'p' | 'm'): string {
  const b = new Uint8Array(4);
  crypto.getRandomValues(b);
  return prefix + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
