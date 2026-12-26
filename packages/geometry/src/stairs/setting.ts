/** 042 — what a flight adds to 040's setting materials. The table is in the spec's design.md, section 6. */
import type { SettingPlace, SettingSurface } from '../materials/setting';
import { frontStock, type StairFlight, type StairLayout } from './layout';

/** A flight's surfaces: `<id>:tread` and `<id>:riser`. */
export const STAIR_PART = /:(tread|riser)$/;

/** One place to tick a flight. Its corners are its own; it has no floor edge or field joints. */
export function stairPlace(f: StairFlight, l: StairLayout): SettingPlace {
  return {
    id: f.id, kind: l.tread ? 'floor' : 'wall', edge: 0, onRooms: [], corners: l.corners, field: 0, sloped: false, boarded: 0, nicheEdge: 0,
    ...(f.edge === 'trim' ? { fronts: { count: l.fronts.count, mm: f.width } } : {}),
  };
}

/** What whole pieces lose of the stock beyond their own length, mm. */
export function frontsExtra(places: SettingPlace[], counted: Pick<SettingSurface, 'id' | 'trimMm'>[], stock: number): number {
  return places.reduce((a, p) => a + (p.fronts && counted.some((s) => s.trimMm > 0 && s.id.startsWith(`${p.id}:`)) ? frontStock(p.fronts.count, p.fronts.mm, stock) - p.fronts.count * p.fronts.mm : 0), 0);
}
