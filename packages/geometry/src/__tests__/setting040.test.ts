import { describe, expect, it } from 'vitest';
import {
  boardedToward, changesOfPlane, clipsPerTile, computeLayout, floorPlace, isLargeTile, packFor, presetAssembly, screwsPerSheet, settingBeds, settingNeeds,
  spacersPerTile, thinsetNeeds, BOARD_SHEETS, type JobSetting, type MaterialTile, type PatternType, type Plan, type SettingPlace, type SettingSurface, type TileConfig,
  benchEdges, curbEdges, layoutRun, runPlace, type DerivedFloors, type LayoutResult, type Room, type WallBench, type WallRun,
} from '../index';

const IN = 25.4;
const FT = 304.8;
const FT2 = FT * FT;
const t = (w: number, h: number, pattern: PatternType = 'grid', grout = 3): MaterialTile => ({ width: w * IN, height: h * IN, grout, pattern });

describe('levelling clips', () => {
  // Clips a tile, from ft² a bag of 96 (QEP) or clips a ft² (Tuscan). Never more than 5 % short of one.
  it.each([
    [12, 24, 96 / (38.4 / 2), 5],
    [6, 24, 96 / 24, 4],
    [16, 16, 96 / (41 / (16 * 16 / 144)), 4],
    [18, 18, 96 / (56 / (18 * 18 / 144)), 4],
    [24, 24, 96 / (68 / 4), 6],
    [24, 48, 8, 8],
  ])('%d × %d in', (w, h, chart, ours) => {
    expect(clipsPerTile(t(w, h))).toBe(ours);
    expect(ours * 1.1).toBeGreaterThan(chart);
    expect(ours).toBeLessThan(chart * 1.1);
  });
  it('a metric tile is its nominal inch size', () => {
    expect(clipsPerTile({ width: 600, height: 1200, grout: 2, pattern: 'grid' })).toBe(8);
    expect(clipsPerTile({ width: 300, height: 600, grout: 2, pattern: 'grid' })).toBe(5);
  });
});

describe('spacers', () => {
  const cases: [PatternType, number, number][] = [
    ['grid', 300, 300], ['diagonal-45', 300, 300], ['checkerboard', 300, 300], ['chevron', 400, 100], ['offset-1/2', 600, 300], ['offset-1/3', 600, 300], ['offset-1/4', 600, 300],
    ['herringbone', 300, 100], ['basketweave', 203, 100], ['hexagon', 200, 200], ['windmill', 300, 150], ['versailles', 200, 200], ['random-plank', 900, 150],
  ];
  it.each(cases)('%s: at least the crossings of a laid room, and not twice them', (pattern, width, height) => {
    const c: TileConfig = { width, height, grout: 4, pattern };
    const l = computeLayout({ width: 9000, height: 8000 }, c, 0, 0, { alpha: 1, beta: 1 });
    // Whole tiles' corners, those within a joint's diagonal of each other being one crossing.
    const seen: { x: number; y: number }[] = [];
    const grid = new Map<string, { x: number; y: number }[]>();
    const far = 4 * 1.6 * (pattern === 'chevron' ? 1.6 : 1);
    for (const p of l.tiles.filter((x) => !x.isOutside)) for (const v of p.original.vertices) {
      if (v.x < 0 || v.y < 0 || v.x > 9000 || v.y > 8000) continue;
      const [cx, cy] = [Math.floor(v.x / 20), Math.floor(v.y / 20)];
      let hit = false;
      for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) hit = (grid.get(`${cx + i}|${cy + j}`) ?? []).some((q) => Math.hypot(q.x - v.x, q.y - v.y) < far);
      if (hit) continue;
      seen.push(v);
      grid.set(`${cx}|${cy}`, [...(grid.get(`${cx}|${cy}`) ?? []), v]);
    }
    const placed = l.fullTileCount + l.cutTileCount;
    const ours = placed * spacersPerTile({ pattern }) * 1.1;
    expect(ours).toBeGreaterThan(seen.length * 0.98);
    expect(ours).toBeLessThan(seen.length * 2);
  });
});

it('fasteners a sheet follow the 8 in and 16 in spacing', () => {
  const { small, large } = BOARD_SHEETS.imperial;
  // 3 × 5: 6 rows of 9 on a floor; 5 studs of 6 on a wall. 4 × 8: 7 × 13; 7 × 7.
  expect([screwsPerSheet(small, 'floor'), screwsPerSheet(small, 'wall'), screwsPerSheet(large, 'floor'), screwsPerSheet(large, 'wall')]).toEqual([54, 30, 91, 49]);
});

it('small packages while two do, else large ones', () => {
  expect([0.1, 1, 1.2, 2, 2.1, 3.5, 3.6, 7.1].map((n) => { const p = packFor(n, [1, 3.5]); return [p.qty, p.size]; })).toEqual([[1, 1], [1, 1], [2, 1], [2, 1], [1, 3.5], [1, 3.5], [2, 3.5], [3, 3.5]]);
});

const surface = (id: string, kind: 'floor' | 'wall', ft2: number, more: Partial<SettingSurface> = {}): SettingSurface => ({ id, kind, name: id, areaMm2: ft2 * FT2, tile: t(12, 24), placed: ft2 / 2, onSheets: false, trimMm: 0, ...more });
const place = (id: string, kind: 'floor' | 'wall', more: Partial<SettingPlace> = {}): SettingPlace => ({ id, kind, edge: 0, onRooms: [], corners: 0, field: 0, sloped: false, boarded: 0, nicheEdge: 0, ...more });
const need = (s: SettingSurface[], p: SettingPlace[] | null, setting: JobSetting, system: 'imperial' | 'metric' = 'imperial') => settingNeeds(s, p, setting, system).map((n) => [n.item, n.on ?? '', n.qty]);

describe('needs', () => {
  const floor = surface('room', 'floor', 60);
  const walls = surface('w', 'wall', 80);
  const places = [place('room', 'floor', { edge: 32 * FT }), place('w', 'wall', { edge: 11 * FT, corners: 16 * FT })];

  it('nothing on is nothing', () => expect(settingNeeds([floor, walls], places, {}, 'imperial')).toEqual([]));

  it('board: floors and walls apart, screws and tape for both together', () => {
    // 66 ÷ 15 = 4.4; 88 ÷ 15 = 5.87. Screws 4.4 × 54 + 5.87 × 30 = 414. Tape 140 ÷ 15 × 8 × 1.1 = 82 ft.
    expect(need([floor, walls], places, { board: { places: ['room', 'w'], sheet: 'small' } })).toEqual([['board', 'floor', 5], ['board', 'wall', 6], ['screws', '', 3], ['board-tape', '', 2]]);
  });
  it('board: none on a sloped shower floor or a wall that has it, and only where ticked', () => {
    const has = [{ ...places[0], sloped: true }, { ...places[1], boarded: 65 * FT2 }];
    const all = settingNeeds([floor, walls], has, { board: { places: ['room', 'w'], sheet: 'small' } }, 'imperial');
    expect(all[0]).toMatchObject({ item: 'board', on: 'wall', qty: 2, places: ['w'] });
    expect(all[0].boarded! / FT2).toBeCloseTo(65, 6);
    expect(need([floor, walls], [has[0], { ...places[1], boarded: 80 * FT2 }], { board: { places: ['room', 'w'], sheet: 'small' } })).toEqual([]);
    expect(need([floor, walls], places, { board: { places: [], sheet: 'small' } })).toEqual([]);
  });

  it('liquid membrane: 40 ft² a gallon and a coat on the corners, only on the places ticked', () => {
    // 80 ÷ 40 + 27 ÷ 80 = 2.34 gal.
    const [n] = settingNeeds([floor, walls], places, { membrane: { places: ['w'], kind: 'liquid' } }, 'imperial');
    expect(n).toMatchObject({ item: 'membrane', qty: 1, size: 3.5, places: ['w'] });
    expect(n.need).toBeCloseTo(2.3375, 6);
    expect(settingNeeds([floor, walls], places, { membrane: { places: ['w'], kind: 'liquid' } }, 'metric')[0]).toMatchObject({ qty: 1, size: 13.2 });
    expect(need([floor, walls], places, { membrane: { places: [], kind: 'liquid' } })).toEqual([]);
  });
  it('sheet membrane: the lap and cuts, tape on the corners, and its mortar', () => {
    const setting: JobSetting = { membrane: { places: ['w'], kind: 'sheet' } };
    // 80 × 1.0535 × 1.1 = 92.7 ft² of 108; 27 × 1.1 = 29.7 ft of 16.4.
    expect(need([floor, walls], places, setting)).toEqual([['membrane', '', 1], ['corner-tape', '', 2]]);
    const bed = settingBeds([floor, walls], places, setting);
    expect(bed).toHaveLength(1);
    expect(thinsetNeeds(bed, {})[0]).toMatchObject({ large: false, notches: ['v3-16'] });
  });
  it('any part of a wet place is wet; board and clips follow the place’s own kind', () => {
    const parts = [walls, surface('w:bench', 'floor', 10), floor, surface('room:base', 'wall', 5)];
    expect(settingNeeds(parts, places, { membrane: { places: ['w'], kind: 'liquid' } }, 'imperial')[0].need).toBeCloseTo(90 / 40 + 27 / 80, 6);
    expect(need(parts, places, { board: { places: ['room'], sheet: 'small' } }).map((n) => n[1])).toEqual(['floor', '', '']);
  });

  it('primer at the low end; spacers and clips from the tiles laid', () => {
    expect(settingNeeds([floor, walls], places, { primer: { places: ['room'] } }, 'imperial')[0].need).toBeCloseTo(0.4, 6);
    // 30 + 40 tiles × 1.1; ×5 for clips.
    expect(need([floor, walls], null, { spacers: {}, clips: { pack: 96 } })).toEqual([['spacers', '', 1], ['clips', '', 5]]);
    expect(isLargeTile(t(12, 12))).toBe(false);
    const small = { ...walls, tile: t(3, 6) };
    expect(need([small, { ...floor, onSheets: true }], null, { clips: {} })).toEqual([]);
    expect(need([{ ...floor, onSheets: true }], null, { spacers: {} })).toEqual([]);
  });

  it('sealant and trim, with a tenth for waste', () => {
    // 32 + 16 + 11 (an unlinked run away from any shower) = 59 ft → 64.9 ÷ 24.
    expect(need([floor, walls], places, { sealant: { places: ['room', 'w'] } })).toEqual([['sealant', '', 3]]);
    expect(need([{ ...walls, trimMm: 14 * FT }], [{ ...places[1], nicheEdge: 6 * FT }], { trim: { stock: 'short' } })).toEqual([['trim', '', 3]]);
  });

  it('without the geometry, only what the areas and tiles give', () => {
    const on: JobSetting = { board: { places: ['room'], sheet: 'small' }, membrane: { places: ['room'], kind: 'sheet' }, primer: { places: ['room'] }, spacers: {}, clips: {}, sealant: { places: ['room'] }, trim: { stock: 'short' } };
    expect(need([floor], null, on).map((n) => n[0])).toEqual(['primer', 'spacers', 'clips']);
    expect(settingBeds([floor], null, on)).toEqual([]);
  });
});

describe('a joint is counted once', () => {
  const shower = place('room', 'floor', { edge: 16 * FT, sloped: true });
  const run = place('w', 'wall', { edge: 11 * FT, corners: 14 * FT });
  const ft = (p: SettingPlace[], on: string[]) => changesOfPlane(p, on) / FT;
  it('shower walls stand on the shower floor', () => {
    expect(ft([shower, run], ['room', 'w'])).toBeCloseTo(30, 6);
    expect(ft([shower, run], ['w'])).toBeCloseTo(25, 6);
  });
  it('a backsplash beside a floor keeps its own bottom edge', () => expect(ft([{ ...shower, sloped: false }, run], ['room', 'w'])).toBeCloseTo(41, 6));
  it('a linked wall shares its room’s edge while that room is ticked', () => {
    const linked = { ...run, edge: 0, onRooms: [{ id: 'room', mm: 11 * FT }] };
    expect(ft([{ ...shower, sloped: false }, linked], ['room', 'w'])).toBeCloseTo(30, 6);
    expect(ft([shower, linked], ['w'])).toBeCloseTo(25, 6);
  });
});

it('a floor’s edge is 016’s perimeter joint', () => {
  const p = floorPlace('room', { width: 3000, height: 2000 }, null, { width: 300, height: 300, grout: 3, pattern: 'grid' }, 'interior');
  expect([p.edge, p.field, p.sloped]).toEqual([10_000, 0, false]);
});

it('cement board counts on the side the room sees, flipped or not', () => {
  const plan = { nodes: [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 1000, y: 0 } }], walls: [{ id: 'w', a: 'a', b: 'b', assemblyId: 'wet-2x4', locationLine: 'centerline' }], assemblies: [presetAssembly('wet-2x4')!] } as unknown as Plan;
  const rooms = new Map([['up', { labelPoint: { x: 500, y: -500 } }], ['down', { labelPoint: { x: 500, y: 500 } }]]);
  const sees = (flipped: boolean) => ['up', 'down'].map((r) => boardedToward({ ...plan, walls: [{ ...plan.walls[0], flipped }] }, { rooms } as never, 'w', r));
  // The preset's cement board is its left side: up, for a wall drawn left to right.
  expect([sees(false), sees(true)]).toEqual([[true, false], [false, true]]);
  // Sheathing is not board to tile on.
  const outside = { ...plan, assemblies: [{ ...presetAssembly('exterior-2x6')!, id: 'wet-2x4' }] };
  expect(['up', 'down'].map((r) => boardedToward(outside, { rooms } as never, 'w', r))).toEqual([false, false]);
});

// 041 — a tile baseboard is captured as a floor surface, but it stands on the walls.
describe('a tile baseboard in a ticked room', () => {
  const tile = { width: 600, height: 600, grout: 3, pattern: 'grid' as const };
  const floor = { id: 'room', kind: 'floor' as const, name: 'Floor', areaMm2: 10e6, tile, placed: 30, onSheets: false, trimMm: 0 };
  const base = { ...floor, id: 'room:base', name: 'Floor — baseboard', areaMm2: 1.2e6, placed: 20 };
  const places = [{ id: 'room', kind: 'floor' as const, edge: 12_000, onRooms: [], corners: 0, field: 0, sloped: false, boarded: 0, nicheEdge: 0 }];
  const on = { board: { places: ['room'], sheet: 'small' as const }, primer: { places: ['room'] }, clips: {} };

  it('adds no floor board, mortar under it, primer or clips', () => {
    expect(settingNeeds([floor, base], places, on, 'metric')).toEqual(settingNeeds([floor], places, on, 'metric'));
    expect(settingBeds([floor, base], places, on)).toEqual(settingBeds([floor], places, on));
  });
});

// 039 — by hand: a 700 wide, 380 deep, 450 high bench on a 1500 × 2000 wall.
describe('a bench and a curb in the joints and edges', () => {
  const W = { alpha: 1, beta: 0.5 };
  const tile: TileConfig = { width: 300, height: 100, grout: 3, pattern: 'grid' };
  const place = (bench?: Partial<WallBench>) => {
    const run = { id: 'w', name: 'Shower', tileConfig: tile, weights: W, alignment: 'center-grout', panels: [{ id: 'b', width: 1500, height: 2000, features: [], ...(bench ? { bench: { on: true, side: 'left', offset: 0, width: 700, height: 450, depth: 380, ...bench } } : {}) }] } as unknown as WallRun;
    const layout = layoutRun(run, { weights: W } as never);
    return { layout, place: runPlace(run, layout, null, null) };
  };
  const joints = (p: SettingPlace) => changesOfPlane([p], ['w']);

  it('adds nothing without a bench', () => {
    expect(joints(place().place)).toBe(1500);
    expect(place().place.nicheEdge).toBe(0);
  });

  it('counts a bench with both ends showing', () => {
    const { layout, place: p } = place({ offset: 200 });
    expect(layout.benches![0].faces.map((f) => f.id)).toEqual(['top', 'front', 'left', 'right']);
    // Foot 1500 + two ends 380; top to wall 700; two ends up the wall 450.
    expect(joints(p)).toBe(1500 + 760 + 700 + 900);
    expect(p.nicheEdge).toBe(700 + 760 + 900);
    expect(benchEdges(layout)).toBe(p.nicheEdge);
  });

  it('takes a bench in a corner off the foot of the wall beside it', () => {
    const panels = (bench: object, on: number) => ['a', 'b', 'c'].map((id, i) => ({ id, width: 1500, height: 2000, features: [], corner: 'inside', ...(i === on ? { bench: { on: true, side: 'left', offset: 0, height: 450, depth: 380, ...bench } } : {}) }));
    const at = (bench: object, on: number) => {
      const run = { id: 'w', name: 'Shower', tileConfig: tile, weights: W, alignment: 'center-grout', panels: panels(bench, on) } as unknown as WallRun;
      const layout = layoutRun(run, { weights: W } as never);
      expect(layout.benches).toHaveLength(1);
      return runPlace(run, layout, null, null);
    };
    const foot = (p: SettingPlace) => joints(p) - p.corners;
    // Wall to wall on the middle wall: its front is as long as the wall, and stands on 380 of each neighbour's foot.
    expect(foot(at({}, 1))).toBe(4500 - 760);
    // At the left corner only: the end that shows adds its own foot, the other covers 380 of wall a.
    expect(foot(at({ width: 700 }, 1))).toBe(4500 + 380 - 380);
    // Clear of both corners: nothing beside it is covered.
    expect(foot(at({ width: 700, offset: 200 }, 1))).toBe(4500 + 760);
    // On the first wall, its far end meets wall b and its near end has no neighbour.
    expect(foot(at({ side: 'right', width: 700 }, 0))).toBe(4500 + 380 - 380);
  });

  it('changes the foot by the same when the floor is counted with the walls, once', () => {
    // A 1500 × 1500 shower, three of its walls tiled; the floor's edge is 6000.
    const at = (bench: object | null, linked: boolean) => {
      const panels = ['a', 'b', 'c'].map((id, i) => ({ id, width: 1500, height: 2000, features: [], corner: 'inside', ...(linked ? { source: { wallId: id, roomId: 'room' } } : {}), ...(i === 1 && bench ? { bench: { on: true, side: 'left', offset: 0, height: 450, depth: 380, ...bench } } : {}) }));
      const run = { id: 'w', name: 'Shower', tileConfig: tile, weights: W, alignment: 'center-grout', panels } as unknown as WallRun;
      const derived = { rooms: new Map([['room', { status: 'ok' }]]) } as unknown as DerivedFloors;
      return runPlace(run, layoutRun(run, { weights: W } as never), null, linked ? derived : null);
    };
    const floor = { ...place().place, id: 'room', kind: 'floor' as const, edge: 6000, corners: 0, sloped: true };
    for (const linked of [true, false])
      for (const [bench, net] of [[{}, -760], [{ width: 700 }, 0], [{ width: 700, offset: 200 }, 760]] as const) {
        const p = at(bench, linked);
        const plain = at(null, linked);
        const foot = (on: string[], q: SettingPlace, skip?: (k: 'floor' | 'wall') => boolean) => changesOfPlane([floor, q], on, skip) - (on.includes('w') && !skip?.('wall') ? q.corners : 0);
        expect(foot(['room', 'w'], plain)).toBe(6000);
        expect(foot(['room', 'w'], p)).toBe(6000 + net);
        expect(foot(['w'], p)).toBe(4500 + net);
        // The joint between the two is the floor's.
        expect(foot(['room', 'w'], p, (k) => k === 'floor')).toBe(0);
        expect(foot(['room', 'w'], p, (k) => k === 'wall')).toBe(6000 + net);
      }
    // More wall than the shower goes round: the bench still counts once.
    expect(changesOfPlane([{ ...floor, edge: 3000 }, at({}, false)], ['room', 'w']) - at({}, false).corners).toBe(4500 - 760);
  });

  it('counts a tiled curb on its floor, and leaves it out with the floor', () => {
    const room: Room = { width: 1000, height: 1200, shower: { drain: { kind: 'point', x: 500, y: 600, width: 100, length: 100 }, slope: 1 / 48, curb: { wall: 2, height: 100 } } } as unknown as Room;
    const curb = { length: 1000, height: 100, width: 125 };
    const plain = computeLayout(room, tile, 0, 0, W);
    const at = (l: LayoutResult) => floorPlace('w', room, l, tile, 'interior' as never);
    const [without, tiled] = [at(plain), at({ ...plain, curb } as unknown as LayoutResult)];
    // Its outside foot 1000, and at each end up, over and down: 100 + 125 + 100.
    expect(joints(tiled) - joints(without)).toBe(1000 + 2 * 325);
    expect(tiled.nicheEdge).toBe(2000);
    expect(curbEdges(plain)).toBe(0);
    expect(changesOfPlane([tiled], ['w'], (k) => k === 'floor')).toBe(0);
  });
});
