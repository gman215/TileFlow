import { describe, expect, it } from 'vitest';
import { deriveFloors, MM_PER_INCH as IN, planFromRoom, stockFor, stripLine, stripNeeds, stripsOf, STRIP_STOCK, type Opening, type Plan, type Room, type TileConfig } from '..';

const tile: TileConfig = { width: 300, height: 300, grout: 3, pattern: 'grid' };
const planWith = (o: Partial<Opening> = {}): Plan => {
  const plan = planFromRoom({ width: 3000, height: 2000 } as Room, { tileConfig: tile, alignment: 'center-tile', weights: { alpha: 1, beta: 0.5 } }, 'interior-2x4', 'metric', null);
  return { ...plan, openings: [{ id: 'd', wallId: plan.walls[0].id, kind: 'door', center: 1500, roughWidth: 800, roughHeight: 2050, ...o }] };
};

describe('045 — strips from stock', () => {
  it.each<[string, number[], number]>([
    // By hand, 2500 mm stock and 3 mm a cut: 3 × 813 + 2 cuts = 2445.
    ['three 32 in doors in one length', [32 * IN, 32 * IN, 32 * IN], 1],
    ['four in two', [32 * IN, 32 * IN, 32 * IN, 32 * IN], 2],
    // 5000 mm of strip, but no 1000 is made of two offcuts of 500: each length gives two.
    ['five of 1000 in three, never joined', [1000, 1000, 1000, 1000, 1000], 3],
    ['the cuts count: two of 1250 do not come from 2500', [1250, 1250], 2],
    ['two of 1248 do', [1248, 1248], 1],
    ['a whole length', [2500], 1],
    ['longest first, whatever the order given', [700, 1700, 1700, 700], 2],
    ['wider than the stock: whole ones and a piece', [3200, 1700], 2],
    ['none', [], 0],
  ])('%s', (_n, pieces, want) => expect(stockFor(pieces, STRIP_STOCK)).toBe(want));

  it('packs each kind apart, and stone by the piece and its length', () => {
    const n = stripNeeds([{ kind: 'flat', length: 800 }, { kind: 't-bar', length: 800 }, { kind: 'flat', length: 900 }, { kind: 'stone', length: 700 }, { kind: 'stone', length: 900 }, { kind: 'stone', length: 700.2 }]);
    expect(n.map((x) => [x.kind, x.qty, Math.round(x.size), x.lengths.length])).toEqual([['flat', 1, 2500, 2], ['t-bar', 1, 2500, 1], ['stone', 1, 900, 1], ['stone', 2, 700, 2]]);
    expect(n.some((x) => x.joined)).toBe(false);
    expect(stripNeeds([{ kind: 'flat', length: 3000 }])[0].joined).toBe(true);
    expect(stripNeeds([])).toEqual([]);
  });
});

describe('045 — a strip and its door', () => {
  it('is as wide as the door, unless it has a length; gone with the door', () => {
    const plan = planWith();
    const s = { id: 's', kind: 'flat' as const, openingId: 'd' };
    expect(stripsOf([s], plan)[0].length).toBe(800);
    expect(stripsOf([{ ...s, length: 760 }], plan)[0].length).toBe(760);
    expect(stripsOf([s], { openings: [] })).toEqual([]);
    expect(stripsOf([s], planWith({ kind: 'window' }))).toEqual([]);
    expect(stripsOf([s], null)).toEqual([]);
    expect(stripsOf([{ id: 'x', kind: 'flat', length: 900 }], plan)).toHaveLength(1);
  });

  it.each([{}, { floorTransition: 'through', side: 'left' }, { floorTransition: 'through', side: 'right' }, { floorTransition: 'room-side', side: 'left' }, { floorTransition: 'room-side', side: 'right' }] as Partial<Opening>[])('lies where the tile stops: %o', (o) => {
    const plan = planWith(o);
    const [p, q] = stripLine(plan, plan.openings[0])!;
    expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeCloseTo(800, 6);
    const d = deriveFloors(plan).rooms.get(plan.rooms[0].id)!;
    const inside = d.tileBoundary!.vertices;
    // The room is on one side of the wall: its floor either reaches the strip or, stopping at its own face, is within the gap of it.
    const near = Math.min(...inside.map((v) => Math.min(Math.hypot(v.x - p.x, v.y - p.y), Math.hypot(v.x - q.x, v.y - q.y))));
    const reaches = d.wallLine !== undefined;
    if (reaches) expect(near).toBeLessThan(0.01);
    else {
      const face = d.finishBoundary!.vertices;
      // On the line of the room's own face.
      expect(Math.min(...face.map((v, i) => { const w = face[(i + 1) % face.length]; const L = Math.hypot(w.x - v.x, w.y - v.y); return Math.abs((w.x - v.x) * (p.y - v.y) - (w.y - v.y) * (p.x - v.x)) / L; }))).toBeLessThan(0.01);
    }
  });
});
