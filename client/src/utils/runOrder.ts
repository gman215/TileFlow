/**
 * 032 — what a wall run buys: its own tile, with the niche insides laid in it,
 * any other tile its niches have, its accent band (038) and benches (039). One list for the run card, the takeoff,
 * the captured options (so the supplier order and materials), the sheet and
 * Job mode. Counts are the engine's (`runProducts`); the order is 015's.
 */
import { runProducts, type LayoutResult, type RunLayout, type TileConfig, type WallRun } from '@tileflow/geometry';
import { colourOrders, defaultBuffer, lineNames } from './order';
import { productKey } from './boxes';

export interface RunLine {
  /** 'wall', then 'niche', 'niche2' …, then 'band' (038), then 'bench', 'bench2' … (039) */
  id: string;
  /** "Walls", or "Walls and niche" when the inside is in the same tile; "Niche" for another tile; "Band"; "Bench" */
  name: string;
  tile: TileConfig;
  key: string;
  /** Counts and areas, niche insides included */
  counts: LayoutResult;
  pct: number;
  orders: number[];
  names: string[];
  order: number;
  placed: number;
  /** Whole mm² */
  areaMm2: number;
  /** Of that, inside niches */
  nicheMm2: number;
}

/** "Walls", "Walls and niche", "Walls, niche and bench": what is laid in one tile. */
const together = (parts: string[]) => parts.join(', ').replace(/, ([^,]*)$/, ' and $1');
const PART = { wall: 'Walls', niche: 'Niche', band: 'Band', bench: 'Bench' };

/** Rounded niche by niche, so an inside is the same mm² whichever tile it is in. */
const whole = (niches: { area: number }[]) => niches.reduce((a, n) => a + Math.round(n.area), 0);

/** `pct` is the run's overage; another tile takes its own pattern's. */
export function runLines(run: Pick<WallRun, 'tileConfig'>, layout: Pick<RunLayout, 'total' | 'interiors' | 'band' | 'benches'>, pct: number): RunLine[] {
  // Whole mm² that add up to the walls', so a band does not change the option's signature.
  const bandMm2 = Math.round(layout.band?.total.roomArea ?? 0);
  const wallMm2 = Math.round(layout.total.roomArea + (layout.band?.total.roomArea ?? 0)) - bandMm2;
  let bench = 0;
  return runProducts(run, layout).map((p, i) => {
    const wall = p.kind === 'wall';
    const band = p.kind === 'band';
    const own = wall ? pct : defaultBuffer(p.tileConfig.pattern);
    const orders = colourOrders(p.result, own);
    const nicheMm2 = whole(p.niches);
    const benchMm2 = whole(p.benches ?? []);
    return {
      id: wall ? 'wall' : band ? 'band' : p.kind === 'bench' ? (++bench === 1 ? 'bench' : `bench${bench}`) : i === 1 ? 'niche' : `niche${i}`,
      name: together([PART[p.kind], ...(wall && nicheMm2 ? ['niche'] : []), ...(benchMm2 && p.kind !== 'bench' ? ['bench'] : [])]),
      tile: p.tileConfig,
      key: productKey(p.tileConfig),
      counts: p.result,
      pct: own,
      orders,
      names: lineNames(p.tileConfig, p.result),
      order: orders.reduce((a, n) => a + n, 0),
      placed: p.result.fullTileCount + p.result.cutTileCount,
      areaMm2: (wall ? wallMm2 : band ? bandMm2 : 0) + nicheMm2 + benchMm2,
      nicheMm2,
    };
  });
}

/** 039 — the edges of the benches that stand out, mm: along the front and the ends that show, and down their corners. A slab has its own edge. */
export const benchEdges = (layout: Pick<RunLayout, 'benches'>): number =>
  (layout.benches ?? []).reduce((a, b) => {
    const ends = b.faces.filter((f) => f.id === 'left' || f.id === 'right');
    return a + (b.slab ? 0 : b.box.width + ends.length * b.depth) + ends.reduce((s, f) => s + f.height, 0);
  }, 0);

/** The opening's edges, mm: where a niche needs a trim, beside 027's own trim length. */
export const nicheEdges = (layout: Pick<RunLayout, 'interiors'>): number => (layout.interiors ?? []).reduce((a, n) => a + 2 * (n.box.width + n.box.height), 0);
