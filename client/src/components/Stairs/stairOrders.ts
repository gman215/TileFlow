import type { StairFlight, StairLayout } from '@tileflow/geometry';
import type { StairLine } from '../../utils/stairOrder';

/** The flight's order: the treads' tile, with the risers when they are in it. */
export function stairOrder(lines: StairLine[]) {
  const [first, second] = lines;
  const joined = second?.joined ? second : undefined;
  const orders = first.orders.map((n, i) => n + (joined?.orders[i] ?? 0));
  return { first, orders, order: orders.reduce((a, n) => a + n, 0), names: first.names, other: second && !joined ? second : undefined };
}

/** "The 36 cut pieces on the treads come out of 18 tiles" where offcuts are used. */
export function offcutText(l: StairLayout): string | null {
  const out = (['tread', 'riser'] as const).flatMap((k) => {
    const pieces = l.faces.filter((x) => x.kind === k).reduce((a, x) => a + x.times * x.result.cutTileCount, 0);
    const tiles = l[k]?.cutTileCount ?? 0;
    return pieces > tiles ? [`the ${pieces} cut pieces on the ${k}s come out of ${tiles} tiles`] : [];
  });
  if (!out.length) return null;
  const text = out.join('; ');
  return `${text[0].toUpperCase()}${text.slice(1)}: offcuts are used where a tile’s own edge can still face the front.`;
}

/** What one flight finishes its edges with. */
export const edgeText = (f: Pick<StairFlight, 'edge'>) => (f.edge === 'trim' ? 'Edge trim' : 'Tile edges to finish');
