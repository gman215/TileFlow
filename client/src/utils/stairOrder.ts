/**
 * 042 — what a flight of stairs buys: its treads (a floor) and its risers (a
 * wall). In one tile they are bought together, rounded once: the risers' order
 * is what the two come to less the treads' own, as a baseboard cut from the
 * floor tile is (041). One list for the card, the takeoff, the captured
 * options, the sheet and Job mode; the counts are the engine's.
 */
import type { LayoutResult, StairFlight, TileConfig } from '@tileflow/geometry';
import { stairLayout, trimOf } from '../store/stairs';
import { addedBoxes, colourOrders, colourTiles, defaultBuffer, lineNames, orderQuantity } from './order';
import { boxesForOrders, productKey, type BoxOrder } from './boxes';

export interface StairLine {
  id: 'tread' | 'riser';
  kind: 'floor' | 'wall';
  name: 'Treads' | 'Risers';
  tile: TileConfig;
  key: string;
  counts: LayoutResult;
  pct: number;
  orders: number[];
  names: string[];
  order: number;
  placed: number;
  areaMm2: number;
  /** In the treads' tile and bought with it: `orders` are what it adds */
  joined?: true;
  trimMm?: number;
}

/** `pct` is the flight's overage; the risers' own tile takes its pattern's, as a niche's does. */
export function stairLines(f: StairFlight, pct: number): StairLine[] {
  const l = stairLayout(f);
  const out: StairLine[] = [];
  const trim = trimOf(f);
  for (const id of ['tread', 'riser'] as const) {
    const counts = l[id];
    if (!counts) continue;
    const first = out[0];
    const joined = Boolean(first) && !f.riserTile;
    const tile = id === 'riser' ? f.riserTile ?? f.tileConfig : f.tileConfig;
    const own = id === 'riser' && f.riserTile ? defaultBuffer(tile.pattern) : pct;
    const orders = joined ? colourTiles(counts).map((n, i) => orderQuantity(n + colourTiles(first.counts)[i], own) - first.orders[i]) : colourOrders(counts, own);
    out.push({
      id, kind: id === 'tread' ? 'floor' : 'wall', name: id === 'tread' ? 'Treads' : 'Risers', tile, key: productKey(tile), counts, pct: own, orders,
      names: lineNames(tile, counts), order: orders.reduce((a, n) => a + n, 0), placed: counts.fullTileCount + counts.cutTileCount, areaMm2: Math.round(counts.roomArea),
      ...(joined ? { joined: true as const } : {}),
      // Counted once: with the risers, or with treads that have none.
      ...(id === 'riser' || !l.riser ? { trimMm: trim } : {}),
    });
  }
  return out;
}

/** Boxes for one line; the risers in the treads' tile add to theirs. */
export const stairBoxes = (line: StairLine, lines: StairLine[], perBox: number | undefined): BoxOrder | null =>
  line.joined ? addedBoxes(lines[0].orders, line.orders, (n) => boxesForOrders(n, perBox)) : boxesForOrders(line.orders, perBox);

interface Part { id: string; product: string; tile: { pattern: string }; look: { color: string; color2?: string; grout: string } }
/** The surface this one is bought with: risers in their treads' tile and colour. */
export const boughtWith = <T extends Part>(s: T, surfaces: T[]): T | undefined =>
  s.id.endsWith(':riser')
    ? surfaces.find((t) => t.id === `${s.id.slice(0, -6)}:tread` && t.product === s.product && t.tile.pattern === s.tile.pattern && t.look.color === s.look.color && t.look.color2 === s.look.color2)
    : undefined;
