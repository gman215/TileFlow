import { create } from 'zustand';
import { parsePriceList } from '../components/Proposal/priceList';
import { DraftSchema, EMPTY_DRAFT, MAX_EXTRAS, MAX_ITEMS, MAX_OPTIONS, type ExtraItem, type OptionItem, type ProposalDraft, type ProposalOption, type TilePrice } from '../components/Proposal/types';

/**
 * 022 — the customer proposal being written: options, prices, extras, terms.
 * Saved with the project (`Project.proposal`), so prices are no longer
 * session-only (a deliberate change from 005 AC-3.4: a quote that forgets its
 * prices cannot be re-sent).
 *
 * Its own store, like 015's order settings: nothing here is a layout input, so
 * the worker never sees it and the layout store stays as it is.
 */

/** A line from the last AI estimate, offered to "Add lines from the cost estimate" (AC-2.5). */
export interface EstimateLine {
  item: string;
  quantity: number;
  unit: string;
  unitCost: number;
}

type ListKey = 'included' | 'excluded' | 'allowances';

interface ProposalState extends ProposalDraft {
  /** The estimate panel's last costed non-tile lines; not saved */
  estimateLines: EstimateLine[] | null;
  /** 036 — the saved proposal as it is, when this version cannot read it; it is saved back untouched. Null = read, or none. */
  unread: unknown;
  patch: (p: Partial<ProposalDraft>) => void;
  /** `unread`: the raw value, when `d` is only an empty stand-in for it */
  load: (d: ProposalDraft, unread?: unknown) => void;
  /** A new project starts with an empty proposal — the business details are the browser's, not this */
  reset: () => void;
  addOption: (o: ProposalOption) => void;
  replaceOption: (id: string, o: Omit<ProposalOption, 'id' | 'name' | 'note' | 'prices'>) => void;
  patchOption: (id: string, p: Partial<Pick<ProposalOption, 'name' | 'note'>>) => void;
  removeOption: (id: string) => void;
  moveOption: (id: string, by: -1 | 1) => void;
  setTilePrice: (optionId: string, product: string, price: TilePrice | null) => void;
  setLabour: (optionId: string, rate: number | null) => void;
  /** 027 — the wall rate; undefined = walls use the labour rate (022) */
  setLabourWall: (optionId: string, rate: number | null | undefined) => void;
  /** 027 — an option priced from My prices: its prices, and surfaces with boxes worked out */
  applyFill: (optionId: string, fill: Pick<ProposalOption, 'surfaces' | 'prices'>) => void;
  addItem: (optionId: string, item: OptionItem) => void;
  /** An installer's change: the line is marked edited, so a refill keeps it */
  patchItem: (optionId: string, itemId: string, p: Partial<Pick<OptionItem, 'label' | 'qty' | 'unit' | 'unitPrice'>>) => void;
  removeItem: (optionId: string, itemId: string) => void;
  addExtra: (e: ExtraItem) => void;
  patchExtra: (id: string, p: Partial<Omit<ExtraItem, 'id'>>) => void;
  removeExtra: (id: string) => void;
  setList: (key: ListKey, items: string[]) => void;
  setEstimateLines: (lines: EstimateLine[] | null) => void;
}

const mapOption = (options: ProposalOption[], id: string, f: (o: ProposalOption) => ProposalOption) => options.map((o) => (o.id === id ? f(o) : o));

export const useProposalStore = create<ProposalState>()((set) => ({
  ...EMPTY_DRAFT,
  estimateLines: null,
  unread: null,
  patch: (p) => set(p),
  load: (d, unread = null) => set({ ...EMPTY_DRAFT, priceList: undefined, before: undefined, ...d, unread }),
  reset: () => set({ ...EMPTY_DRAFT, priceList: undefined, before: undefined, unread: null }),
  addOption: (o) => set((s) => (s.options.length >= MAX_OPTIONS ? {} : { options: [...s.options, o], recommended: s.recommended ?? o.id })),
  replaceOption: (id, o) => set((s) => ({ options: mapOption(s.options, id, (old) => ({ ...old, ...o })) })),
  patchOption: (id, p) => set((s) => ({ options: mapOption(s.options, id, (o) => ({ ...o, ...p })) })),
  removeOption: (id) =>
    set((s) => {
      const options = s.options.filter((o) => o.id !== id);
      return { options, recommended: s.recommended === id ? options[0]?.id ?? null : s.recommended };
    }),
  moveOption: (id, by) =>
    set((s) => {
      const i = s.options.findIndex((o) => o.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= s.options.length) return {};
      const options = [...s.options];
      [options[i], options[j]] = [options[j], options[i]];
      return { options };
    }),
  setTilePrice: (optionId, product, price) =>
    set((s) => ({
      options: mapOption(s.options, optionId, (o) => {
        const tile = { ...o.prices.tile };
        if (price) tile[product] = price;
        else delete tile[product];
        return { ...o, prices: { ...o.prices, tile } };
      }),
    })),
  setLabour: (optionId, rate) => set((s) => ({ options: mapOption(s.options, optionId, (o) => ({ ...o, prices: { ...o.prices, labour: rate } })) })),
  setLabourWall: (optionId, rate) =>
    set((s) => ({
      options: mapOption(s.options, optionId, (o) => {
        const { labourWall: _w, ...prices } = o.prices;
        return { ...o, prices: rate === undefined ? prices : { ...prices, labourWall: rate } };
      }),
    })),
  applyFill: (optionId, fill) => set((s) => ({ options: mapOption(s.options, optionId, (o) => ({ ...o, surfaces: fill.surfaces, prices: fill.prices })) })),
  addItem: (optionId, item) =>
    set((s) => ({
      options: mapOption(s.options, optionId, (o) => {
        const items = o.prices.items ?? [];
        return items.length >= MAX_ITEMS ? o : { ...o, prices: { ...o.prices, items: [...items, item] } };
      }),
    })),
  patchItem: (optionId, itemId, p) =>
    set((s) => ({
      options: mapOption(s.options, optionId, (o) => ({ ...o, prices: { ...o.prices, items: (o.prices.items ?? []).map((i) => (i.id === itemId ? { ...i, ...p, ...(i.source === 'list' ? { edited: true } : {}) } : i)) } })),
    })),
  removeItem: (optionId, itemId) =>
    set((s) => ({
      options: mapOption(s.options, optionId, (o) => {
        const items = (o.prices.items ?? []).filter((i) => i.id !== itemId);
        const { items: _i, ...prices } = o.prices;
        return { ...o, prices: items.length ? { ...prices, items } : prices };
      }),
    })),
  addExtra: (e) => set((s) => (s.extras.length >= MAX_EXTRAS ? {} : { extras: [...s.extras, e] })),
  patchExtra: (id, p) => set((s) => ({ extras: s.extras.map((e) => (e.id === id ? { ...e, ...p } : e)) })),
  removeExtra: (id) => set((s) => ({ extras: s.extras.filter((e) => e.id !== id) })),
  setList: (key, items) => set({ [key]: items } as Pick<ProposalDraft, ListKey>),
  setEstimateLines: (estimateLines) => set({ estimateLines }),
}));

/** The schemas' cap on a quantity. */
const MAX_QTY = 1_000_000;

/**
 * 036 — what the fields let through and the schemas do not: a blank extra (its name just
 * cleared), a quantity past the cap. Saved as typed, they made the whole proposal unreadable.
 */
const savable = <T extends { name?: string; qty: number }>(rows: T[]): T[] =>
  rows.some((r) => r.name === '' || r.qty > MAX_QTY) ? rows.map((r) => ({ ...r, ...(r.name === '' ? { name: ' ' } : {}), qty: Math.min(r.qty, MAX_QTY) })) : rows;

/** Only the draft — what is saved and fingerprinted. */
export function draftOf(s: ProposalDraft): ProposalDraft {
  return {
    v: 1,
    currency: s.currency,
    areaUnit: s.areaUnit,
    client: s.client,
    options: s.options.map((o) => (o.prices.items ? { ...o, prices: { ...o.prices, items: savable(o.prices.items) } } : o)),
    recommended: s.recommended,
    extras: savable(s.extras),
    taxPct: s.taxPct,
    depositPct: s.depositPct,
    included: s.included,
    excluded: s.excluded,
    allowances: s.allowances,
    timeline: s.timeline,
    validUntil: s.validUntil,
    notes: s.notes,
    // 027 — absent unless set, so a 022 draft saves and fingerprints as it did
    // 036: only its well-formed lines, as this browser keeps it
    ...(s.priceList ? { priceList: parsePriceList(s.priceList) } : {}),
    ...(s.before ? { before: s.before } : {}),
  };
}

/**
 * A stored draft is outside input (as 015's `parseOrderSettings`): one that
 * does not parse loads as empty rather than half-applied. Null or absent is a
 * project saved before 022. 036: what did not parse, most likely a newer
 * version's, comes back as `unread`, so that no save writes over it.
 */
export function readDraft(raw: unknown): { draft: ProposalDraft; unread: unknown } {
  if (raw === null || raw === undefined) return { draft: { ...EMPTY_DRAFT }, unread: null };
  const r = DraftSchema.safeParse(raw);
  if (!r.success) {
    console.warn('[proposal] the saved proposal could not be read; it is kept as it is');
    return { draft: { ...EMPTY_DRAFT }, unread: raw };
  }
  const d = r.data as ProposalDraft;
  // A recommendation must name one of the options.
  return { draft: { ...d, recommended: d.options.some((o) => o.id === d.recommended) ? d.recommended : null }, unread: null };
}

/** Put a saved proposal, read or not, in the store. */
export function loadSavedProposal(raw: unknown): void {
  const { draft, unread } = readDraft(raw);
  useProposalStore.getState().load(draft, unread);
}

/** What to save: null for a proposal nobody has started, so old projects stay as they were. */
export function proposalPayload(d: ProposalDraft): ProposalDraft | null {
  const blank = JSON.stringify({ ...EMPTY_DRAFT, currency: d.currency, areaUnit: d.areaUnit });
  return JSON.stringify(draftOf(d)) === blank ? null : draftOf(d);
}

/** 036 — the open project's proposal as every save writes it: one that could not be read goes back as it came. */
export function savedProposal(): ProposalDraft | null {
  const s = useProposalStore.getState();
  return s.unread !== null ? (s.unread as ProposalDraft) : proposalPayload(s);
}
