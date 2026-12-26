/**
 * The cost estimator's arithmetic (005, 037) — every multiplication and every
 * sum the estimate shows happens here, never in the model (Constitution I).
 *
 * The materials are the app's own lines (`ai/job.ts`: the supplier order, the
 * Materials panel, a shower's and a run's extras). From the model come labour,
 * sundries, and a unit price for an app line that has none. Before anything is
 * shown, this module:
 *
 *   1. `appCounts`     leaves out a model line for something the app counts;
 *   2. `sanityFilter`  drops lines a careful person would not trust — no basis,
 *                      impossible numbers, implausible hours (AC-1.5, AC-5.2);
 *   3. `costLines`     prices each line: My prices, the user's price or the
 *                      placeholder, or the model's (AC-3.1), in integer cents.
 *
 * Step 3 is pure and cheap, so a price edit re-runs it locally with no model
 * call (AC-3.3) — which is why prices are kept apart from quantities.
 */

import { z } from 'zod';
import type {
  EstimateCategory,
  EstimateDTO,
  EstimateLineDTO,
  EstimatePricesDTO,
  MeasurementSystem,
} from '@api/_lib/types';
import { lineCents, round2 } from '../components/Proposal/math';
import { isHeater, isHeatMembrane } from '../utils/heat';
import { isStrip } from '../utils/strips';
import { isOtherMat, itemNamed } from '../utils/materials';
import type { AppLine, EstimateJob } from './job';

/** What the arithmetic needs to know about the job — all the app's figures. */
export type EstimateContext = Pick<EstimateJob, 'lines' | 'system' | 'areas' | 'areaM2' | 'patterns' | 'places'>;

// ─── Shape ────────────────────────────────────────────────────────────────────

/**
 * The response shape, checked again in the browser. The route has already
 * validated it with its own mirror; this is the second line, so that whatever
 * reaches the arithmetic — from the route, a proxy, or a test stub — has the
 * fields it reads. Deliberately as loose as the server's: per-line judgement
 * is `sanityFilter`'s job, where one bad line drops alone (AC-5.1, AC-5.2).
 */
const EstimateShape = z.object({
  lineItems: z.array(z.object({
    item: z.string(), category: z.enum(['tile', 'adhesive', 'grout', 'labour', 'other']),
    quantity: z.number(), unit: z.string(), unitCost: z.number(), basis: z.string(),
    source: z.enum(['engine', 'estimated']),
  })).max(20),
  rates: z.array(z.object({ id: z.string(), unitCost: z.number() })).max(60).optional(),
  assumptions: z.array(z.string()).max(12),
  confidence: z.number().min(0).max(1),
  notes: z.string(),
  demoMode: z.literal(true).optional(),
});

/** The estimate if it has the right shape, else null — never a partial one. */
export function parseEstimate(raw: unknown): EstimateDTO | null {
  const r = EstimateShape.safeParse(raw);
  return r.success ? r.data : null;
}

// ─── Prices ───────────────────────────────────────────────────────────────────

/**
 * Placeholder unit prices, per measurement system. Marked as placeholders
 * wherever shown (AC-3.2): they make a first estimate readable, and nothing
 * more — no regional pricing, no live data (out of scope).
 */
export const PLACEHOLDER_PRICES: Record<MeasurementSystem, { tileArea: number; tileEach: number; adhesive: number; grout: number; labour: number }> = {
  imperial: { tileArea: 4, tileEach: 5, adhesive: 0.6, grout: 1.5, labour: 50 }, // per ft², per tile, per lb, per lb, per hour
  metric: { tileArea: 40, tileEach: 5, adhesive: 1.2, grout: 3, labour: 50 },    // per m², per tile, per kg, per kg, per hour
};

/** The unit each price is in, for labels: "per ft²", "per lb", "per hour". */
export function priceUnits(system: MeasurementSystem, tileUnit: 'tile' | 'area') {
  const weight = system === 'imperial' ? 'lb' : 'kg';
  return {
    tile: tileUnit === 'tile' ? 'per tile' : `per ${system === 'imperial' ? 'ft²' : 'm²'}`,
    adhesive: `per ${weight}`,
    grout: `per ${weight}`,
    labour: 'per hour',
  };
}

/**
 * The prices in effect: what the user typed, or the placeholder — and which
 * is which, so the panel can mark placeholders.
 */
export function effectivePrices(
  system: MeasurementSystem,
  typed: Partial<Record<'tile' | 'adhesive' | 'grout' | 'labour', number>>,
  tileUnit: 'tile' | 'area'
): { prices: EstimatePricesDTO; placeholder: Record<'tile' | 'adhesive' | 'grout' | 'labour', boolean> } {
  const d = PLACEHOLDER_PRICES[system];
  return {
    prices: {
      tile: typed.tile ?? (tileUnit === 'tile' ? d.tileEach : d.tileArea),
      tileUnit,
      adhesive: typed.adhesive ?? d.adhesive,
      grout: typed.grout ?? d.grout,
      labour: typed.labour ?? d.labour,
    },
    placeholder: {
      tile: typed.tile === undefined,
      adhesive: typed.adhesive === undefined,
      grout: typed.grout === undefined,
      labour: typed.labour === undefined,
    },
  };
}

// ─── 1. What the app counts already ───────────────────────────────────────────

/** Things named after tile or grout that are not tile or grout. */
const ACCESSORY =
  /\b(spacers?|clips?|wedges?|level+ing|seal(er|ers|ing|ant|ants)|haze|floats?|sponges?|removers?|cleaners?|blades?|trowels?|buckets?|mixers?|paddles?|saws?|cutters?|nippers?|bits?|rental|tools?|delivery|disposal|removal|demolition|backer|underlay\w*|uncoupling|primer|trims?|profiles?|edging|transitions?|thresholds?|caulk\w*|silicone|membrane|waterproof\w*|release|additive|screws?|fasteners?|tapes?|cement ?boards?)\b/i;
const NAMES: Partial<Record<AppLine['counts'], RegExp>> = {
  trim: /\b(trims?|profiles?|edging|bullnose|jolly|schluter)\b/i,
  drain: /\bdrains?\b/i,
  'mortar bed': /\b(deck mud|mud bed|dry[- ]?pack|mortar bed|sloped? (bed|mortar)|pre-?slope|screed)\b/i,
  sealant: /\b(sealants?|silicone|caulk\w*)\b/i,
  membrane: /\b(membrane|waterproof\w*)\b/i,
};
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * True when a model line is for something the app has its own line for (037
 * AC-1.3). Tile, thinset and grout always are; the rest when this job has them.
 * An older route still sends those three: this is what leaves them out.
 */
export function appCounts(line: Pick<EstimateLineDTO, 'item' | 'category'>, app: AppLine[]): boolean {
  if (line.category === 'tile' || line.category === 'adhesive' || line.category === 'grout') return true;
  if (line.category === 'labour') return false;
  const { item } = line;
  if (!ACCESSORY.test(item) && /\b(thin-?set|mortar|adhesive|mastic|grout|tiles?|mosaics?)\b/i.test(item)) return true;
  const named = itemNamed(item);
  return app.some((a) => {
    if (a.counts === 'tile' || a.counts === 'thinset' || a.counts === 'grout') return false;
    if (a.counts === 'heating') return isHeater(item) || (isHeatMembrane(item) && isHeatMembrane(a.item));
    if (a.counts === 'strip') return isStrip(item);
    // 040 — the same item by its usual names; an installer's own product is known by what it is, too.
    if (a.counts === 'waterproofing') return named === 'membrane' || (NAMES.membrane!.test(item) && !isOtherMat(item));
    if (named && named === (a.counts === 'material' ? itemNamed(a.item) : a.counts)) return true;
    if (a.counts !== 'material') return NAMES[a.counts]?.test(item) ?? false;
    const [x, y] = [words(a.item), words(item)];
    return x.length > 3 && y.length > 3 && (x.includes(y) || y.includes(x));
  });
}

// ─── 2. Sanity ────────────────────────────────────────────────────────────────

export interface DroppedLine {
  line: EstimateLineDTO;
  reason: string;
}

const HOUR_UNITS = new Set(['h', 'hr', 'hrs', 'hour', 'hours']);
const AREA_UNITS = new Set(['ft²', 'ft2', 'sq ft', 'sqft', 'm²', 'm2', 'sq m', 'sqm']);
const norm = (unit: string) => unit.trim().toLowerCase().replace(/\.$/, '');

/**
 * Upper bounds on labour, hours per m² tiled. Generous on purpose: they catch a
 * decimal in the wrong place, not second-guess a rate. Herringbone and 45°
 * diagonal are laid at 2–4 ft²/hour where a grid goes at 6–10; a pattern-blind
 * 2 h/m² (≈ 5.4 ft²/h) dropped the model's herringbone line for a 128 ft²
 * kitchen in testing, so these get 5.
 */
const LABOUR_PER_M2 = 2;
const SLOW_PATTERN_LABOUR_PER_M2 = 5;
// Patterns with more cutting and fitting per tile (013 adds basketweave and hexagon).
const SLOW_PATTERNS = new Set(['herringbone', 'diagonal-45', 'basketweave', 'hexagon', 'chevron', 'windmill', 'versailles']);
const MIN_LABOUR_PER_M2 = 0.05;

/**
 * Labour does not scale to zero with the room: setting out, mixing and
 * clean-up take a day whatever the size — here, a day for each room or run. A
 * pure 2 h/m² cap dropped the model's (sensible) 8 h for a 40 ft² bathroom in
 * testing. It still catches 80 h for a bathroom.
 */
const LABOUR_FIXED_HOURS = 8;

/**
 * Drop lines that would put an untrustworthy number on screen. Every drop has
 * a reason, and the caller shows how many — a silently dropped line is how a
 * wrong total hides (AC-5.2).
 */
export function sanityFilter(lines: EstimateLineDTO[], ctx: Pick<EstimateContext, 'areas' | 'areaM2' | 'patterns' | 'places'>) {
  const kept: EstimateLineDTO[] = [];
  const dropped: DroppedLine[] = [];
  const drop = (line: EstimateLineDTO, reason: string) => dropped.push({ line, reason });
  const max = (ctx.patterns.some((p) => SLOW_PATTERNS.has(p)) ? SLOW_PATTERN_LABOUR_PER_M2 : LABOUR_PER_M2) * ctx.areaM2 + LABOUR_FIXED_HOURS * ctx.places;
  const sums = (l: EstimateLineDTO) => l.category === 'labour' && HOUR_UNITS.has(norm(l.unit)) && Number.isFinite(l.quantity) && l.quantity > 0;
  const allHours = lines.filter(sums).reduce((a, l) => a + l.quantity, 0);
  let hours = 0;

  for (const line of lines) {
    if (!line.basis.trim()) { drop(line, 'no basis given'); continue; }
    if (!line.item.trim()) { drop(line, 'no item name'); continue; }
    if (!Number.isFinite(line.quantity) || line.quantity < 0) { drop(line, 'impossible quantity'); continue; }
    if (!Number.isFinite(line.unitCost) || line.unitCost < 0) { drop(line, 'impossible unit cost'); continue; }

    if (line.category === 'labour') {
      if (!HOUR_UNITS.has(norm(line.unit))) { drop(line, `"${line.unit}" is not a unit of time`); continue; }
      // Floors and walls may be two lines: the cap is on what they come to.
      if (hours + line.quantity > max || allHours < MIN_LABOUR_PER_M2 * ctx.areaM2) { drop(line, `implausible hours for the tiled area (${line.quantity} ${line.unit})`); continue; }
      hours += line.quantity;
    } else if (AREA_UNITS.has(norm(line.unit)) && line.quantity > 1.5 * Math.max(...ctx.areas)) {
      drop(line, `more than the tiled area (${line.quantity} ${line.unit})`);
      continue;
    }
    kept.push(line);
  }
  return { kept, dropped };
}

// ─── 3. Costing ───────────────────────────────────────────────────────────────

export interface CostedLine {
  item: string;
  category: EstimateCategory;
  quantity: number;
  unit: string;
  basis: string;
  source: 'engine' | 'estimated';
  /** The price and what it is for: subtotal = amount × qty. Null when there is no price. */
  rate: { amount: number; qty: number; unit: string } | null;
  /** My prices, the price typed above (or its placeholder), or the model's placeholder */
  priced: 'list' | 'user' | 'model' | null;
  /** Why there is no price */
  gap?: string;
  /** For a bag: the price per lb or kg behind it */
  perWeight?: number;
  /** Null when it has no price: not in the total */
  subtotal: number | null;
}

/** Subtotal in whole cents, by the rule a proposal uses: qty to 2 dp × price to the cent. */
const cents = (r: { amount: number; qty: number }) => lineCents(round2(r.qty), r.amount);

/** One app line, priced. The quantity is the app's whatever happens. */
function costAppLine(l: AppLine, prices: EstimatePricesDTO, ctx: Pick<EstimateContext, 'system'>, rates: Map<string, number>): CostedLine {
  const base = { item: l.item, category: l.category, quantity: l.quantity, unit: l.unit, basis: l.basis, source: 'engine' as const };
  const at = (amount: number, qty: number, unit: string, priced: CostedLine['priced'], more: Partial<CostedLine> = {}): CostedLine => {
    const rate = { amount: round2(amount), qty: round2(qty), unit };
    return { ...base, rate, priced, subtotal: cents(rate) / 100, ...more };
  };
  const none = (gap: string): CostedLine => ({ ...base, rate: null, priced: null, gap, subtotal: null });
  const p = l.price;
  switch (p.by) {
    case 'list':
      return at(p.rate, p.qty, p.unit, 'list');
    case 'tile': {
      const area = prices.tileUnit === 'area';
      const qty = area ? p.area : p.pieces;
      if (qty === null) return none('The box size is not set, so its tiles are not known');
      return at(prices.tile ?? 0, qty, area ? (ctx.system === 'imperial' ? 'ft²' : 'm²') : 'tiles', 'user');
    }
    case 'adhesive':
    case 'grout': {
      const per = prices[p.by] ?? 0;
      return at(per * p.weight, l.quantity, l.unit, 'user', { perWeight: per });
    }
    case 'model': {
      const rate = rates.get(l.id);
      return rate === undefined ? none('No price for this yet') : at(rate, l.quantity, l.unit, 'model');
    }
    case 'none':
      return none(p.why);
  }
}

/** The model's unit prices for app lines that asked for one; anything else it sent is ignored. */
function ratesFor(dto: EstimateDTO, app: AppLine[]): Map<string, number> {
  const asked = new Set(app.filter((l) => l.price.by === 'model').map((l) => l.id));
  return new Map((dto.rates ?? []).filter((r) => asked.has(r.id) && Number.isFinite(r.unitCost) && r.unitCost > 0 && r.unitCost <= 100_000).map((r) => [r.id, r.unitCost]));
}

/** The app's lines, then labour, then sundries. */
export function costLines(model: EstimateLineDTO[], dto: EstimateDTO, prices: EstimatePricesDTO, ctx: EstimateContext): CostedLine[] {
  const rates = ratesFor(dto, ctx.lines);
  const mine = ctx.lines.map((l) => costAppLine(l, prices, ctx, rates));
  const theirs = [...model.filter((l) => l.category === 'labour'), ...model.filter((l) => l.category !== 'labour')].map((l): CostedLine => {
    const user = l.category === 'labour' && prices.labour !== null;
    const quantity = round2(l.quantity);
    const rate = { amount: round2(user ? prices.labour! : l.unitCost), qty: quantity, unit: l.unit };
    // A sundry laid over the floor or the walls: that area is the app's when it is exactly it.
    const area = AREA_UNITS.has(norm(l.unit)) && ctx.areas.some((a) => Math.abs(a - l.quantity) < 0.005);
    return { item: l.item, category: l.category, quantity, unit: l.unit, basis: l.basis, source: area ? 'engine' : 'estimated', rate, priced: user ? 'user' : 'model', subtotal: cents(rate) / 100 };
  });
  return [...mine, ...theirs];
}

// ─── Discrepancies ────────────────────────────────────────────────────────────

/**
 * Figures in free text that read as a whole-job amount: a currency amount, or
 * a number in a sentence about a total. Loose on purpose — this only decides
 * what gets logged, never what gets shown.
 */
export function totalClaims(text: string): number[] {
  const out: number[] = [];
  for (const sentence of text.split(/(?<=[.!?;])\s+/)) {
    const aboutTotal = /\b(total|sum|overall|altogether|in all|grand)\b/i.test(sentence);
    for (const m of sentence.matchAll(/([$€£¥])?\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/g)) {
      if (aboutTotal || m[1]) out.push(Number((m[2] + (m[3] ?? '')).replace(/,/g, '')));
    }
  }
  return out;
}

/**
 * The schema has no total field, but `notes` is free text, and a model that
 * volunteers "about $700 in total" there has done arithmetic we did not ask
 * for. It is never displayed — `notes` is not rendered at all — and when it
 * disagrees with the client's total by more than rounding, it is logged for
 * debugging (AC-2.3). Returns what it logged, for tests.
 */
export function logTotalDiscrepancy(notes: string, total: number): number[] {
  const wrong = totalClaims(notes).filter((n) => Math.abs(n - total) > 0.01);
  if (wrong.length > 0) {
    console.warn('[estimate] the model volunteered a total-like figure that differs from the computed total', {
      volunteered: wrong,
      computed: total,
      notes,
    });
  }
  return wrong;
}

// ─── The whole pipeline ───────────────────────────────────────────────────────

export interface EstimateView {
  lines: CostedLine[];
  dropped: DroppedLine[];
  total: number;
  /** Lines without a price, so not in the total */
  unpriced: number;
  assumptions: string[];
  confidence: number;
  demoMode: boolean;
}

/**
 * Model response → what is displayed. Re-run on every price edit with the same
 * response, so editing a price never calls the network (AC-3.3). Returns null
 * when everything the model sent was implausible: that is a failed estimate
 * (design failure table), not a list of materials.
 */
export function buildEstimateView(dto: EstimateDTO, prices: EstimatePricesDTO, ctx: EstimateContext): EstimateView | null {
  const seen = new Set<string>();
  const theirs = dto.lineItems.filter((l) => {
    const key = `${l.category}|${words(l.item)}`;
    if (appCounts(l, ctx.lines) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const { kept, dropped } = sanityFilter(theirs, ctx);
  if (kept.length === 0 && dropped.length > 0) return null;
  const lines = costLines(kept, dto, prices, ctx);
  return {
    lines,
    dropped,
    total: lines.reduce((a, l) => a + (l.rate ? cents(l.rate) : 0), 0) / 100,
    unpriced: lines.filter((l) => l.rate === null).length,
    assumptions: dto.assumptions,
    confidence: dto.confidence,
    demoMode: Boolean(dto.demoMode),
  };
}

/**
 * 022 AC-2.5 — what the proposal may add from an estimate: costed lines that are
 * not tile. What My prices priced is left out: a proposal fills those itself.
 */
export const proposalLines = (view: EstimateView) =>
  view.lines.filter((l) => l.category !== 'tile' && l.rate !== null && l.priced !== 'list').map((l) => ({ item: l.item, quantity: l.rate!.qty, unit: l.unit, unitCost: l.rate!.amount }));
