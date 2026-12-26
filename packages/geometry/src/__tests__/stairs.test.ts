import { describe, expect, it } from 'vitest';
import { stairScene, stairCamera, STAIR_VIEWS, changesOfPlane, frontStock, layoutStair, MM_PER_INCH as IN, settingNeeds, stairAt, stairCuts, stairJoints, stairPlace, stairRise, stairTrim, type SettingSurface, type StairFlight, type TileConfig } from '..';

const flat: TileConfig = { width: 24 * IN, height: 12 * IN, grout: IN / 8, pattern: 'grid' };
const mosaic: TileConfig = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' };
/** 13 risers and 12 treads, 36 in wide, 7½ in rise, 10 in run with 1 in nosing, 12 × 24 laid flat, 10 mm thick. */
const F: StairFlight = { id: 'st1', name: 'Stairs', width: 36 * IN, risers: 13, rise: 7.5 * IN, run: 10 * IN, nosing: IN, thickness: 10, top: 'floor', treads: true, faces: true, tileConfig: flat, left: 'wall', right: 'wall', edge: 'trim', align: 'auto' };
const FT2 = (12 * IN) ** 2;
const laid = (r: { fullTileCount: number; cutTileCount: number } | null) => r!.fullTileCount + r!.cutTileCount;

describe('the flight worked by hand', () => {
  const l = layoutStair(F);
  it('sizes: 12 treads 11 in deep, 13 riser tiles 7½ in less the tread tile, 97½ in up', () => {
    expect([l.treads, l.risers]).toEqual([12, 13]);
    expect(l.treadDepth / IN).toBeCloseTo(11);
    expect(l.total / IN).toBeCloseTo(97.5);
    expect(l.faces.map((f) => [f.id, f.times])).toEqual([['tread', 12], ['riser', 13]]);
    expect(l.faces[1].height).toBeCloseTo(7.5 * IN - 10);
  });
  it('a joint in the middle: two pieces 17 15/16 in, not a tile with 5 7/8 in each side', () => {
    expect(l.faces.map((f) => f.on)).toEqual(['joint', 'joint']);
    expect(l.faces[0].side! / IN).toBeCloseTo(17.9375);
    expect(layoutStair({ ...F, align: 'tile' }).faces[0].side! / IN).toBeCloseTo(5.875);
  });
  it('24 tiles on the treads and 26 on the risers: 33 ft² and 13 × 36 in × 180.5 mm', () => {
    expect([laid(l.tread), laid(l.riser)]).toEqual([24, 26]);
    expect(l.tread!.roomArea / FT2).toBeCloseTo(33);
    expect(l.riser!.roomArea).toBeCloseTo(13 * 36 * IN * 180.5);
  });
  it('one joint line on both, the whole edge at the nose, the cut at the back and at the foot', () => {
    expect(l.lined).toBe(true);
    const joints = l.faces.map((f) => [...new Set(f.result.tiles.flatMap((t) => t.clipped.vertices.map((v) => Math.round(v.x * 10) / 10)))].sort((a, b) => a - b));
    expect(joints[0]).toEqual(joints[1]);
    // The uncut tile ends at the nose (y = depth) and starts at the riser's top (y = 0).
    for (const t of l.faces[0].result.tiles) expect(Math.max(...t.original.vertices.map((v) => v.y))).toBeCloseTo(11 * IN);
    for (const t of l.faces[1].result.tiles) expect(Math.min(...t.original.vertices.map((v) => v.y))).toBeCloseTo(0);
    expect(l.faces[0].end! / IN).toBeCloseTo(11);
  });
  it('the cut list has one row a face, for every step', () => {
    expect(stairCuts(l, 1).map((g) => [g.label, g.face, g.each, g.times, g.count])).toEqual([['A', 'tread', 2, 12, 24], ['B', 'riser', 2, 13, 26]]);
  });
  it('39 ft of front for 13 risers, whatever the top step is', () => {
    expect(stairTrim(F, l) / 304.8).toBeCloseTo(39);
    const t = layoutStair({ ...F, top: 'tread' });
    expect([t.treads, t.risers, stairTrim(F, t) / 304.8]).toEqual([13, 13, expect.closeTo(39)]);
    expect(stairTrim({ edge: 'tile' }, l)).toBe(0);
  });
});

describe('offcuts', () => {
  it('two treads out of one 12 × 24 laid the other way: 3 pieces a tread, 18 tiles', () => {
    const l = layoutStair({ ...F, faces: false, tileConfig: { ...flat, width: 12 * IN, height: 24 * IN } });
    expect(l.faces[0].on).toBe('tile');
    expect(stairCuts(l, 1).reduce((a, g) => a + g.count, 0)).toBe(36);
    expect(laid(l.tread)).toBe(18);
  });
  it('never three from a tile, though three risers would fit in 24 in', () => {
    const l = layoutStair({ ...F, treads: false, tileConfig: { ...flat, width: 36 * IN, height: 24 * IN } });
    expect(laid(l.riser)).toBe(7);
  });
  it('narrow pieces come side by side from one tile', () => {
    // A tile in the middle leaves 5 7/8 in each side: four of them and three 3 mm saw cuts are 23.85 in of a 24 in tile.
    const l = layoutStair({ ...F, faces: false, align: 'tile' });
    // 12 whole-width tiles cut to depth, and 24 side pieces at 4 a tile.
    expect(laid(l.tread)).toBe(12 + 6);
  });
  it('two colours are cut from their own', () => {
    const l = layoutStair({ ...F, tileConfig: { ...flat, width: 12 * IN, pattern: 'checkerboard' } });
    expect(l.tread!.variantCounts!.reduce((a, c) => a + c.full + c.cut, 0)).toBe(laid(l.tread));
  });
  it('a herringbone counts a tile a cut, as a floor does', () => {
    const l = layoutStair({ ...F, tileConfig: { width: 12 * IN, height: 6 * IN, grout: 3, pattern: 'herringbone' } });
    expect(laid(l.tread)).toBe(12 * laid(l.faces[0].result));
  });
});

describe('a mosaic riser', () => {
  const l = layoutStair({ ...F, riserTile: mosaic });
  it('is a product of its own: 17 across and 4 up on each', () => {
    expect(l.oneTile).toBe(false);
    expect(l.lined).toBe(false);
    expect(laid(l.tread)).toBe(24);
    // 17 tiles and 16 joints are 34 + 2 = 36 in exactly. Up, 180.5 mm is 3 rows and one cut to 18.6 mm.
    const across = l.faces[1].result.tiles.length / 4;
    expect(across).toBe(17);
    expect(laid(l.riser)).toBe(13 * 17 * 4);
    expect(l.faces[1].end!).toBeCloseTo(180.5 - 3 * 2.125 * IN);
    expect(l.faces[1].side).toBeNull();
    expect(l.riser!.cutTileCount).toBe(13 * l.faces[1].result.cutTileCount);
  });
});

describe('patterns', () => {
  it.each(['offset-1/2', 'offset-1/3', 'offset-1/4'] as const)('%s: the course at the nose and the one at the riser’s top are the same', (pattern) => {
    const l = layoutStair({ ...F, tileConfig: { width: 6 * IN, height: 3 * IN, grout: 3, pattern } });
    const starts = (y: (v: number[]) => boolean, i: number) => l.faces[i].result.tiles.filter((t) => y(t.original.vertices.map((v) => v.y))).map((t) => Math.round(Math.min(...t.original.vertices.map((v) => v.x)))).sort((a, b) => a - b);
    expect(starts((ys) => Math.abs(Math.max(...ys) - 11 * IN) < 0.1, 0)).toEqual(starts((ys) => Math.abs(Math.min(...ys)) < 0.1, 1));
  });
});

describe('sides, bottom riser, what is tiled', () => {
  it('open sides add each tread’s depth and each riser tile’s height; walls add corners', () => {
    const side = 12 * 11 * IN + 13 * 180.5;
    const l = layoutStair({ ...F, right: 'open' });
    expect(l.openSides).toBeCloseTo(side);
    expect(l.corners).toBeCloseTo(13 * 36 * IN + side);
  });
  it('a different bottom riser is one more face', () => {
    const l = layoutStair({ ...F, firstRise: 8.5 * IN });
    expect(l.faces.map((f) => [f.id, f.times])).toEqual([['tread', 12], ['riser', 12], ['first', 1]]);
    expect(stairRise({ ...F, firstRise: 8.5 * IN }) / IN).toBeCloseTo(98.5);
    expect(l.notes.map((n) => n.id)).toEqual(['uneven', 'steep']);
    expect(l.riser!.roomArea).toBeCloseTo(36 * IN * (12 * 180.5 + 8.5 * IN - 10));
  });
  it('one riser with its own height, and a flight of one step up to the floor', () => {
    const l = layoutStair({ ...F, risers: 1, firstRise: 6 * IN });
    expect(l.faces.map((f) => [f.id, f.times])).toEqual([['first', 1]]);
    expect(l.tread).toBeNull();
  });
  it('treads or risers alone', () => {
    const t = layoutStair({ ...F, faces: false });
    expect([t.riser, t.lined, t.corners / IN - (12 * 11 * 2)]).toEqual([null, null, expect.closeTo(12 * 36)]);
    expect(layoutStair({ ...F, treads: false }).tread).toBeNull();
  });
  it('the steps stand on each other: a tread’s back is the next riser', () => {
    const [t, r] = [stairAt(F, 'tread', 3), stairAt(F, 'riser', 4)];
    expect(t.z + t.height).toBeCloseTo(r.z);
    expect(r.y).toBeCloseTo(t.y);
    expect(stairAt(F, 'riser', 3).y + stairAt(F, 'riser', 3).height + F.thickness).toBeCloseTo(t.y);
  });
});

describe('setting materials, a row of the table each', () => {
  const l = layoutStair(F);
  const surfaces: SettingSurface[] = (['tread', 'riser'] as const).map((k) => ({
    id: `st1:${k}`, kind: k === 'tread' ? 'floor' : 'wall', name: k, areaMm2: l[k]!.roomArea, tile: flat, placed: laid(l[k]), onSheets: false, trimMm: k === 'riser' ? stairTrim(F, l) : 0,
  }));
  const place = stairPlace(F, l);
  const need = (setting: Parameters<typeof settingNeeds>[2]) => settingNeeds(surfaces, [place], setting, 'imperial');
  const [tread, riser] = surfaces.map((s) => s.areaMm2);

  it('board: treads as floor, risers as wall', () => {
    const n = need({ board: { places: ['st1'], sheet: 'small' } }).filter((x) => x.item === 'board');
    expect(n.map((x) => [x.on, x.need])).toEqual([['floor', expect.closeTo(tread * 1.1)], ['wall', expect.closeTo(riser * 1.1)]]);
  });
  it('primer on both', () => {
    expect(need({ primer: { places: ['st1'] } })[0].need).toBeCloseTo((tread + riser) / FT2 / 150);
  });
  it('membrane on both, with the corners once', () => {
    const ft = l.corners / 304.8;
    expect(need({ membrane: { places: ['st1'], kind: 'liquid' } })[0].need).toBeCloseTo((tread + riser) / FT2 / 40 + ft / 80);
  });
  it('spacers and clips by the tiles laid', () => {
    expect(need({ spacers: {} })[0].need).toBeCloseTo(50 * 1.1);
    expect(need({ clips: {} })[0].places).toEqual(['st1']);
    expect(need({ clips: {} })[0].need).toBeGreaterThan(50 * 2);
  });
  it('spacers and clips by the pieces, where two come out of a tile', () => {
    const tall = { ...F, faces: false, tileConfig: { ...flat, width: 12 * IN, height: 24 * IN } };
    const t = layoutStair(tall);
    const one = [{ ...surfaces[0], tile: tall.tileConfig, placed: laid(t.tread) }];
    expect([one[0].placed, settingNeeds(one, [stairPlace(tall, t)], { spacers: {} }, 'imperial')[0].need]).toEqual([18, expect.closeTo(36 * 1.1)]);
    expect(settingNeeds(one, null, { spacers: {} }, 'imperial')[0].need).toBeCloseTo(18 * 1.1);
  });
  it('sealant: 13 feet of a riser and both sides, once', () => {
    const hand = 13 * 36 * IN + 2 * (12 * 11 * IN + 13 * 180.5);
    expect(changesOfPlane([place], ['st1'])).toBeCloseTo(hand);
    expect(need({ sealant: { places: ['st1'] } })[0].length).toBeCloseTo(hand);
  });
  it('trim: a front is one piece, so 13 × 36 in take 7 lengths of 8 ft, not 6; 5 of 10 ft', () => {
    const [short] = need({ trim: { stock: 'short' } });
    expect([short.qty, short.length! / 304.8]).toEqual([7, expect.closeTo(39)]);
    expect(need({ trim: { stock: 'long' } })[0].qty).toBe(5);
    expect(frontStock(3, 3000, 2500)).toBe(9000);
  });
  it('trim: nothing for the tile’s own edge', () => {
    const plain = surfaces.map((s) => ({ ...s, trimMm: 0 }));
    expect(settingNeeds(plain, [stairPlace({ ...F, edge: 'tile' }, l)], { trim: { stock: 'short' } }, 'imperial')).toEqual([]);
  });
});

describe('marks for a story pole', () => {
  it('one joint in the middle, 18 in from the side; slid an inch, 19', () => {
    const at = (f: StairFlight) => layoutStair(f).faces.map((x) => stairJoints(x)!.across.map((m) => Math.round((m.fromLeft / IN) * 1000) / 1000));
    expect(at(F)).toEqual([[18], [18]]);
    expect(at({ ...F, shift: IN })).toEqual([[19], [19]]);
    expect(stairJoints(layoutStair(F).faces[0])!.deep).toEqual([]);
  });
  it('a mosaic riser from the top: joints at 2 1/16, 4 3/16, 6 5/16 in', () => {
    const l = layoutStair({ ...F, riserTile: mosaic });
    const j = stairJoints(l.faces[1])!;
    expect(j.deep.map((x) => Math.round((x / IN) * 1e4) / 1e4)).toEqual([2.0625, 4.1875, 6.3125]);
    expect(j.staggered).toBe(false);
  });
  it('a tread two courses deep from its nose; a brick bond says it is staggered; none for herringbone', () => {
    const six: TileConfig = { width: 12 * IN, height: 6 * IN, grout: IN / 8, pattern: 'offset-1/2' };
    const j = stairJoints(layoutStair({ ...F, tileConfig: six }).faces[0])!;
    expect(j.deep.map((x) => x / IN)).toEqual([expect.closeTo(6.0625)]);
    expect(j.staggered).toBe(true);
    expect(stairJoints(layoutStair({ ...F, tileConfig: { ...six, pattern: 'herringbone' } }).faces[0])).toBeNull();
  });
});

describe('the flight standing (3D)', () => {
  const l = layoutStair(F);
  const { parts, bounds, body, noses, floors } = stairScene(F, l);
  const area = (m: { positions: Float32Array; indices: Uint32Array }) => {
    let a = 0;
    for (let i = 0; i < m.indices.length; i += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => [0, 1, 2].map((c) => m.positions[m.indices[i + k] * 3 + c]));
      const [u, v] = [q.map((x, c) => x - p[c]), r.map((x, c) => x - p[c])];
      a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    }
    return a;
  };
  const faceArea = (p: (typeof parts)[number]) => Object.values(p.tiles.faces).reduce((a, m) => a + area(m), 0);
  it('draws every piece of the count, once, at its size', () => {
    expect(parts.map((p) => [p.kind, p.tiles.tiles.length])).toEqual([['tread', 24], ['riser', 26]]);
    const cut = (id: string) => l.faces.find((f) => f.id === id)!;
    for (const p of parts) {
      const f = cut(p.kind);
      const one = f.result.tiles.reduce((a, t) => a + Math.abs(t.clipped.vertices.reduce((s, v, k, all) => s + v.x * all[(k + 1) % all.length].y - all[(k + 1) % all.length].x * v.y, 0)) / 2, 0);
      expect(faceArea(p) / (one * f.times)).toBeCloseTo(1, 4);
    }
  });
  it('the treads by hand: 24 pieces of 17 15/16 × 11 in', () => {
    expect(faceArea(parts[0]) / (24 * 17.9375 * 11 * IN * IN)).toBeCloseTo(1, 4);
  });
  it('treads face up at each step, risers face you, and nothing is outside the flight', () => {
    const ys = (p: (typeof parts)[number]) => [...new Set(Object.values(p.tiles.faces).flatMap((m) => [...m.positions].filter((_, i) => i % 3 === 1).map((v) => Math.round(v))))].sort((a, b) => a - b);
    expect(ys(parts[0])).toEqual(Array.from({ length: 12 }, (_, i) => Math.round((i + 1) * 7.5 * IN)));
    expect(ys(parts[1])[0]).toBe(0);
    expect(Math.max(...ys(parts[1]))).toBe(Math.round(97.5 * IN - 10));
    expect([bounds.max.x, bounds.max.y / IN]).toEqual([36 * IN, 97.5]);
    for (const m of [body, noses, floors]) expect([...m.positions].every(Number.isFinite)).toBe(true);
  });
  it('a face left bare is not drawn as tile', () => {
    expect(stairScene({ ...F, faces: false }, layoutStair({ ...F, faces: false })).parts.map((p) => p.kind)).toEqual(['tread']);
    expect(stairScene({ ...F, treads: false }, layoutStair({ ...F, treads: false })).parts.map((p) => p.kind)).toEqual(['riser']);
  });
  it('the camera sees all of it from every side', () => {
    for (const aspect of [0.6, 1.8])
      for (const v of STAIR_VIEWS) {
        const c = stairCamera(bounds, v.from, 50, aspect);
        const d = Math.hypot(c.position.x - c.target.x, c.position.y - c.target.y, c.position.z - c.target.z);
        expect(d).toBeGreaterThan(97.5 * IN / 2);
        expect(c.position.y).toBeGreaterThan(0);
      }
  });
});
