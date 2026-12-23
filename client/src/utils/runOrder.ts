/**
 * 032 — what a wall run buys: its own tile, with the niche insides laid in it,
 * and any other tile its niches have. One list for the run card, the takeoff,
 * the captured options (so the supplier order and materials), the sheet and
 * Job mode. Counts are the engine's (`runProducts`); the order is 015's.
 */
import { runProducts, type LayoutResult, type RunLayout, type TileConfig, type WallRun } from '@tileflow/geometry';
import { colourOrders, defaultBuffer, lineNames } from './order';
import { productKey } from './boxes';

export interface RunLine {
  /** 'wall', then 'niche', 'niche2' … */
  id: string;
  /** "Walls", or "Walls and niche" when the inside is in the same tile; "Niche" for another tile */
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

/** Rounded niche by niche, so an inside is the same mm² whichever tile it is in. */
const whole = (niches: { area: number }[]) => niches.reduce((a, n) => a + Math.round(n.area), 0);

/** `pct` is the run's overage; another tile takes its own pattern's. */
export function runLines(run: Pick<WallRun, 'tileConfig'>, layout: Pick<RunLayout, 'total' | 'interiors'>, pct: number): RunLine[] {
  return runProducts(run, layout).map((p, i) => {
    const wall = p.kind === 'wall';
    const own = wall ? pct : defaultBuffer(p.tileConfig.pattern);
    const orders = colourOrders(p.result, own);
    const nicheMm2 = whole(p.niches);
    return {
      id: wall ? 'wall' : i === 1 ? 'niche' : `niche${i}`,
      name: wall ? (nicheMm2 ? 'Walls and niche' : 'Walls') : 'Niche',
      tile: p.tileConfig,
      key: productKey(p.tileConfig),
      counts: p.result,
      pct: own,
      orders,
      names: lineNames(p.tileConfig, p.result),
      order: orders.reduce((a, n) => a + n, 0),
      placed: p.result.fullTileCount + p.result.cutTileCount,
      areaMm2: (wall ? Math.round(layout.total.roomArea) : 0) + nicheMm2,
      nicheMm2,
    };
  });
}

/** The opening's edges, mm: where a niche needs a trim, beside 027's own trim length. */
export const nicheEdges = (layout: Pick<RunLayout, 'interiors'>): number => (layout.interiors ?? []).reduce((a, n) => a + 2 * (n.box.width + n.box.height), 0);
