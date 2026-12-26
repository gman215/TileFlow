/** 042 — Job mode for a flight of stairs: one step's cuts, each to be made for every step that has it. */
import type { Polygon, StairFlight, StairLayout, Vec2 } from '@tileflow/geometry';
import { cutTileName } from '../../hooks/useCutList';
import { boxesForOrders } from '../../utils/boxes';
import { stairLines } from '../../utils/stairOrder';
import { FACE_NAME } from '../../utils/stairText';
import type { MeasurementSystem } from '../../utils/measurements';
import type { JobData, JobRow } from '../Job/useJobData';
import { placeFaces, stairCutList } from './stairNet';
import { stairOrder } from './stairOrders';

const move = (p: Polygon, d: Vec2): Polygon => ({ vertices: p.vertices.map((v) => ({ x: v.x + d.x, y: v.y + d.y })) });

export function stairJob(f: StairFlight, l: StairLayout, system: MeasurementSystem, boxSizes: Record<string, number>, bufferPct: number): JobData {
  const placed = placeFaces(l, 60);
  const rowsOf = (riser: boolean): JobRow[] =>
    stairCutList(l, system)
      .filter((g) => (g.face !== 'tread') === riser)
      .map((g) => {
        const { face, at } = placed.find((p) => p.face.id === g.face)!;
        const tiles = new Map(face.result.tiles.map((t) => [t.id, t]));
        return {
          id: g.label,
          kind: g.kind,
          ...(g.variant !== undefined ? { variant: g.variant } : {}),
          ...(cutTileName(g, g.tileConfig) ? { from: cutTileName(g, g.tileConfig) } : {}),
          width: g.width,
          height: g.height,
          ...(g.notch ? { notch: g.notch } : {}),
          count: g.count,
          steps: g.times,
          walls: g.times > 1 ? `${FACE_NAME[g.face]}, ${g.each} on each of ${g.times}` : FACE_NAME[g.face],
          pieces: g.pieces.map((p) => {
            const t = tiles.get(p.tileId)!;
            return { poly: move(t.pieces?.[p.piece] ?? t.clipped, at), labelAt: { x: p.labelAt.x, y: p.labelAt.y + at.y }, labelSize: p.labelSize };
          }),
        };
      });
  const lines = stairLines(f, bufferPct);
  const { first, orders, order, names, other } = stairOrder(lines);
  const all = lines.reduce((a, x) => a + x.placed, 0);
  const y = placed.filter((p) => p.face.kind === 'riser');
  return {
    scope: 'stair',
    scopeKey: `stair:${f.id}`,
    title: f.name,
    tileConfig: first.tile,
    rows: other ? rowsOf(false) : [...rowsOf(false), ...rowsOf(true)],
    regions: other
      ? [{ id: 'riser', name: 'Risers', tileConfig: other.tile, rows: rowsOf(true), box: { minX: 0, maxX: f.width, minY: y[0].at.y, maxY: Math.max(...y.map((p) => p.at.y + p.face.height)) } }]
      : [],
    drawing: {
      outlines: placed.map(({ face, at }) => ({ vertices: [at, { x: face.width, y: at.y }, { x: face.width, y: at.y + face.height }, { x: 0, y: at.y + face.height }] })),
      holes: [],
      tiles: placed.flatMap(({ face, at }) => face.result.tiles.filter((t) => !t.isOutside).flatMap((t) => (t.pieces?.length ? t.pieces : [t.clipped]).map((p) => move(p, at)))),
    },
    order: {
      order: order + (other?.order ?? 0),
      bufferPct: first.pct,
      colourOrders: orders,
      names,
      regions: other ? [{ name: 'Risers', order: other.order, pct: other.pct, placed: other.placed, tile: other.tile }] : [],
      placed: { field: other ? first.placed : all, all },
      box: other || (orders.length > 1 && first.tile.pattern !== 'checkerboard') ? null : boxesForOrders(orders, boxSizes[first.key]),
      perBox: boxSizes[first.key],
    },
    precision: system === 'metric' ? '1 mm' : '1/16 in',
    stair: { flight: f, layout: l },
  };
}
