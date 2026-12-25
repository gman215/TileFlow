import { describe, expect, it } from 'vitest';
import {
  baseCuts, baseStrips, carryBaseWalls, computeAlignmentOffset, computeLayout, DEFAULT_OPTIMIZATION_CONFIG as C, deriveFloors, layoutBaseboard, planFromRoom, pointInPolygon, refreshBaseWalls, roomBase, singleRoomScene, toLayoutRoom, withMix,
  type Baseboard, type Polygon, type Room, type TileConfig,
} from '../index';

// 041 — tile baseboards: walls, corners, gaps, set-out, strips, cuts.
const poly = (...p: [number, number][]): Polygon => ({ vertices: p.map(([x, y]) => ({ x, y })) });
const ROOM: Room = { width: 3000, height: 2400 };
const TILE: TileConfig = { width: 600, height: 300, grout: 3, pattern: 'grid' };
const SPEC: Baseboard = { on: true, height: 100, source: 'floor', corner: 'mitre' };
const OWN: Baseboard = { ...SPEC, source: 'own', tile: { width: 300, height: 75 } };
const shaped = (boundary: Polygon, holes: Polygon[] = []): Room => {
  const xs = boundary.vertices.map((v) => v.x), ys = boundary.vertices.map((v) => v.y);
  return { width: Math.max(...xs), height: Math.max(...ys), shape: { boundary, holes } };
};
const L = poly([0, 0], [3600, 0], [3600, 1800], [2000, 1800], [2000, 3000], [0, 3000]);

function lay(room: Room, spec: Baseboard, tile = TILE, at: 'center-tile' | 'center-grout' = 'center-tile') {
  const base = roomBase(room, spec)!;
  const o = computeAlignmentOffset(room, tile, at);
  return withMix(computeLayout(room, tile, o.offsetX, o.offsetY, C.weights), { ...room, base }, tile).base!;
}
const pieces = (b: ReturnType<typeof lay>, wall: number) => b.walls[wall].runs.flatMap((r) => r.pieces.map((p) => p.to - p.from));
const sum = (n: number[]) => n.reduce((a, x) => a + x, 0);

describe('walls and corners', () => {
  it('runs left to right as each wall is faced, whichever way the outline was drawn', () => {
    const back = shaped({ vertices: [...poly([0, 0], [3000, 0], [3000, 2400], [0, 2400]).vertices].reverse() });
    const top = (r: Room) => roomBase(r, SPEC)!.rings[0].edges.find((e) => e.a.y === 0 && e.b.y === 0)!;
    expect([top(ROOM).a.x, top(ROOM).b.x]).toEqual([0, 3000]);
    expect([top(back).a.x, top(back).b.x]).toEqual([0, 3000]);
  });

  it('butts inside corners: one wall full, the next a thickness and a joint short', () => {
    const b = lay(ROOM, SPEC);
    expect(b.thickness).toBe(10);
    for (const w of b.walls) {
      expect(w.runs).toHaveLength(1);
      expect(w.runs[0].from).toBeCloseTo(13, 6);
      expect(w.runs[0].to).toBeCloseTo(w.length, 6);
    }
    expect(b.walls.map((w) => w.length)).toEqual([3000, 2400, 3000, 2400]);
  });

  it('every stretch is filled: pieces and joints add up to it', () => {
    for (const spec of [SPEC, OWN, { ...SPEC, corner: 'butt' as const }]) {
      for (const room of [ROOM, shaped(L)]) {
        for (const r of lay(room, spec).walls.flatMap((w) => w.runs)) {
          const lengths = r.pieces.map((p) => p.to - p.from);
          // The joint may be at the very end of a stretch set out on the floor's joints.
          expect(Math.abs(sum(lengths) + 3 * (lengths.length - 1) - (r.to - r.from))).toBeLessThan(3.01);
          r.pieces.slice(1).forEach((p, i) => expect(p.from - r.pieces[i].to).toBeCloseTo(3, 6));
        }
      }
    }
  });

  it('mitres an outside corner to the long point on both walls, or laps one', () => {
    const at = (b: ReturnType<typeof lay>, i: number) => b.walls[i].runs[0];
    const m = lay(shaped(L), SPEC);
    expect(at(m, 2).to).toBeCloseTo(1600 + 10 - 1.5, 6);
    expect(at(m, 2).pieces[at(m, 2).pieces.length - 1].mitre).toBe('right');
    expect(at(m, 3).from).toBeCloseTo(-10 + 1.5, 6);
    expect(at(m, 3).pieces[0].mitre).toBe('left');
    const butt = lay(shaped(L), { ...SPEC, corner: 'butt' });
    expect(at(butt, 2).to).toBeCloseTo(1610, 6);
    expect(at(butt, 3).from).toBeCloseTo(3, 6);
    expect(butt.walls.flatMap((w) => w.runs.flatMap((r) => r.pieces)).some((p) => p.mitre)).toBe(false);
  });

  it('a corner in a straight wall is not a corner', () => {
    const b = lay(shaped(poly([1000, 0], [3000, 0], [3000, 2400], [0, 2400], [0, 0])), SPEC);
    expect(b.walls).toHaveLength(4);
    expect(b.walls.find((w) => w.walls.length === 2)!.length).toBeCloseTo(3000, 6);
  });
});

describe('walls left out, doors and cut-outs', () => {
  it('a wall left out has none, and its neighbours run to the corner', () => {
    const b = lay(ROOM, { ...SPEC, skip: [0] });
    expect(b.walls[0].runs).toEqual([]);
    expect(b.walls[1].runs[0].from).toBe(0);
  });

  it('a door is a gap: in the middle, or where it is said to be from the left', () => {
    const mid = lay(ROOM, { ...SPEC, openings: [{ wall: 0, width: 800 }] });
    expect(mid.walls[0].runs.map((r) => [Math.round(r.from), Math.round(r.to)])).toEqual([[13, 1100], [1900, 3000]]);
    const left = lay(ROOM, { ...SPEC, openings: [{ wall: 2, width: 800, at: 100 }] });
    expect(left.walls[2].runs[1].from).toBeCloseTo(900, 6);
    // Facing the bottom wall, left is the room's right.
    expect(left.walls[2].a).toEqual({ x: 3000, y: 2400 });
  });

  it('none behind a tub that stands against the walls; round it only when asked', () => {
    const room = shaped(poly([0, 0], [3000, 0], [3000, 2400], [0, 2400]), [poly([0, 0], [1500, 0], [1500, 760], [0, 760])]);
    const b = lay(room, SPEC);
    expect(b.walls).toHaveLength(4);
    expect(b.walls[0].runs[0].from).toBeCloseTo(1500, 6);
    expect(b.walls[3].runs[0].to).toBeCloseTo(2400 - 760, 6);
    const round = lay(room, { ...SPEC, islands: true });
    const front = round.walls.slice(4).filter((w) => w.runs.length);
    expect(front.map((w) => w.length).sort()).toEqual([1500, 760]);
  });

  it('an island’s corners are all outside corners', () => {
    const room = shaped(poly([0, 0], [4000, 0], [4000, 4000], [0, 4000]), [poly([1000, 1000], [2500, 1000], [2500, 1900], [1000, 1900])]);
    const b = lay(room, { ...SPEC, islands: true });
    const isle = b.walls.filter((w) => w.island === 0);
    expect(isle).toHaveLength(4);
    for (const w of isle) {
      expect(w.runs[0].pieces[0].mitre).toMatch(/left|both/);
      expect(w.runs[0].to - w.runs[0].from).toBeCloseTo(w.length + 17, 6);
    }
  });

  it('a shower floor, or one switched off, has none', () => {
    expect(roomBase(ROOM, { ...SPEC, on: false })).toBeNull();
    expect(roomBase({ ...ROOM, shower: { drain: { kind: 'centre', at: { x: 1, y: 1 }, width: 100 } } as never }, SPEC)).toBeNull();
  });
});

describe('set-out', () => {
  const joints = (b: ReturnType<typeof lay>, wall: number) => b.walls[wall].runs.flatMap((r) => r.pieces.slice(1).map((p) => p.from));

  it('lines up with the floor where the piece is as long as the floor’s tiles there', () => {
    const b = lay(ROOM, SPEC);
    // The tile’s long side runs along the top and bottom walls only.
    expect(b.walls.map((w) => w.runs[0].setOut)).toEqual(['floor', 'own', 'floor', 'own']);
    const o = computeAlignmentOffset(ROOM, TILE, 'center-tile');
    const floor = computeLayout(ROOM, TILE, o.offsetX, o.offsetY, C.weights).tiles.filter((t) => !t.isOutside).map((t) => Math.min(...t.original.vertices.map((v) => v.x)));
    for (const x of joints(b, 0)) expect(floor.some((f) => Math.abs(f - x) < 1e-6)).toBe(true);
    for (const x of joints(b, 2)) expect(floor.some((f) => Math.abs(f + 600 - (3000 - x)) < 1e-6)).toBe(true);
  });

  it('reads a running bond along the wall, not a diagonal, herringbone or plank of another length', () => {
    const line = (tile: TileConfig, spec = SPEC) => lay(ROOM, spec, tile).walls.some((w) => w.runs.some((r) => r.setOut === 'floor'));
    expect(line({ ...TILE, pattern: 'offset-1/2' })).toBe(true);
    expect(line({ ...TILE, pattern: 'diagonal-45' })).toBe(false);
    expect(line({ ...TILE, pattern: 'herringbone' })).toBe(false);
    expect(line(TILE, { ...OWN, tile: { width: 450, height: 75 } })).toBe(false);
    expect(line(TILE, { ...OWN, tile: { width: 600, height: 75 } })).toBe(true);
  });

  it('gives up the floor’s joints rather than leave a sliver it can avoid, and says so', () => {
    // 3080 wide with a tile centred: 634 a side past the middle tile, so a 31 mm end.
    const b = lay({ width: 3080, height: 2400 }, SPEC);
    expect(b.walls[0].runs[0]).toMatchObject({ setOut: 'own', sliver: true });
    expect(Math.min(...pieces(b, 0))).toBeGreaterThan(200);
  });

  it('never leaves a cut under a third of a piece on a stretch longer than one', () => {
    for (let w = 700; w < 4000; w += 37) {
      for (const spec of [SPEC, OWN]) {
        const b = lay({ width: w, height: 2400 }, spec);
        for (const r of b.walls.flatMap((x) => x.runs)) if (r.setOut !== 'single') expect(Math.min(...r.pieces.map((p) => p.to - p.from))).toBeGreaterThanOrEqual(b.piece.width / 3 - 1);
      }
    }
  });

  it('puts the full piece at the outside corner or the door, the cut in the inside corner', () => {
    const b = lay({ width: 1300, height: 2400 }, { ...OWN, openings: [{ wall: 0, width: 200, at: 1100 }] });
    const p = pieces(b, 0);
    expect(p[p.length - 1]).toBeCloseTo(300, 6);
    expect(p[0]).toBeLessThan(300);
  });
});

describe('strips and tiles', () => {
  it('takes the two factory edges of a tile, or all that fit when asked', () => {
    expect(baseStrips(TILE, 100)).toEqual({ length: 600, perTile: 2, whole: false });
    expect(baseStrips({ ...TILE, height: 600 }, 100, true)).toMatchObject({ perTile: 5 });
    expect(baseStrips(TILE, 98, true)).toMatchObject({ perTile: 3 });
    // Three 100s and two kerfs are 306.
    expect(baseStrips(TILE, 100, true)).toMatchObject({ perTile: 2 });
    expect(baseStrips(TILE, 150)).toMatchObject({ perTile: 1 });
    expect(baseStrips(TILE, 148.5)).toMatchObject({ perTile: 2 });
    expect(baseStrips(TILE, 300)).toMatchObject({ perTile: 1, whole: true });
  });

  it('refuses a tile that gives none, and lays nothing', () => {
    expect(baseStrips(TILE, 301)).toEqual({ issue: 'height' });
    for (const pattern of ['hexagon', 'chevron', 'windmill', 'versailles'] as const) expect(baseStrips({ ...TILE, pattern }, 50)).toEqual({ issue: 'pattern' });
    const b = lay(ROOM, { ...SPEC, height: 400 });
    expect(b).toMatchObject({ issue: 'height', length: 0 });
    expect(b.result.fullTileCount + b.result.cutTileCount).toBe(0);
    // Its own tile does not mind.
    expect(lay(ROOM, OWN, { ...TILE, width: 200, pattern: 'hexagon' }).result.cutTileCount).toBeGreaterThan(0);
  });

  it('counts tiles bought: strips over strips per tile, or one a piece', () => {
    const b = lay(ROOM, SPEC);
    const n = b.result.tiles.length;
    expect(b.result.cutTileCount).toBe(Math.ceil(n / 2));
    expect(b.result.fullTileCount).toBe(0);
    const own = lay(ROOM, OWN);
    expect(own.result.fullTileCount + own.result.cutTileCount).toBe(own.result.tiles.length);
    expect(own.result.roomArea).toBeCloseTo(own.length * 75, 3);
  });

  it('a checkerboard’s come from the light tile', () => {
    const b = lay(ROOM, SPEC, { width: 300, height: 300, grout: 3, pattern: 'checkerboard' });
    expect(b.result.variantCounts![0].cut).toBe(b.result.cutTileCount);
    expect(b.result.variantCounts![1]).toEqual({ full: 0, cut: 0 });
  });

  it('lists every cut once, with its mitre and its walls', () => {
    const b = lay(shaped(L), OWN);
    const cuts = baseCuts(b, 1);
    expect(sum(cuts.map((c) => c.count))).toBe(b.result.cutTileCount);
    expect(cuts.map((c) => c.label)).toEqual(cuts.map((_, i) => `s${i + 1}`));
    expect(cuts.filter((c) => c.mitre).length).toBeGreaterThan(0);
    for (const c of cuts) for (const w of c.walls) expect(b.walls[w]).toBeDefined();
    // Strips are all cuts, the full-length ones too.
    const strips = lay(ROOM, SPEC);
    expect(sum(baseCuts(strips, 1).map((c) => c.count))).toBe(strips.result.tiles.length);
  });
});

describe('the floor is untouched', () => {
  it('has the same layout with and without', () => {
    const l = computeLayout(ROOM, TILE, 0, 0, C.weights);
    expect(withMix(l, ROOM, TILE)).toBe(l);
    const { base, ...rest } = withMix(l, { ...ROOM, base: roomBase(ROOM, SPEC)! }, TILE);
    expect(base).toBeDefined();
    expect(rest).toEqual(l);
    expect(layoutBaseboard(roomBase(ROOM, SPEC)!, l, TILE)).toEqual(base);
  });
});

describe('a floor plan', () => {
  const settings = { tileConfig: TILE, alignment: 'center-tile' as const, weights: C.weights };
  const plan = () => planFromRoom(ROOM, settings, 'interior-89', 'metric', { ...SPEC, skip: [1], openings: [{ wall: 0, width: 500, at: 0 }] });
  const laid = (p = plan()) => {
    const d = deriveFloors(p).rooms.get(p.rooms[0].id)!;
    const { room } = toLayoutRoom(d, p.rooms[0])!;
    const o = computeAlignmentOffset(room, TILE, 'center-tile');
    return { d, room, base: withMix(computeLayout(room, TILE, o.offsetX, o.offsetY, C.weights), room, TILE).base! };
  };

  it('keeps the single room’s baseboard, piece for piece', () => {
    const single = lay(ROOM, { ...SPEC, skip: [1], openings: [{ wall: 0, width: 500, at: 0 }] });
    const lengths = (b: typeof single) => b.walls.map((w) => w.runs.flatMap((r) => r.pieces.map((p) => Math.round((p.to - p.from) * 100)))).map((x) => x.join()).sort();
    expect(lengths(laid().base)).toEqual(lengths(single));
  });

  it('leaves out doors and cased openings, and a window only when it is lower than the baseboard', () => {
    const p = plan();
    const bottom = p.walls[2].id;
    const door = { id: 'o1', wallId: bottom, kind: 'door' as const, center: 1000, roughWidth: 900, roughHeight: 2100 };
    const window = { id: 'o2', wallId: bottom, kind: 'window' as const, center: 2300, roughWidth: 600, roughHeight: 2100, sillHeight: 900 };
    const runs = (openings: typeof p.openings) => {
      const w = laid({ ...p, openings }).base.walls.find((x) => Math.abs(x.a.y - x.b.y) < 1 && x.a.y > 1000)!;
      return w.runs.map((r) => Math.round(r.to - r.from));
    };
    expect(runs([door, window])).toHaveLength(2);
    expect(sum(runs([door, window]))).toBe(3000 - 900);
    expect(runs([door, { ...window, sillHeight: 50 }])).toHaveLength(3);
    expect(runs([{ ...door, kind: 'cased-opening' }])).toHaveLength(2);
  });

  it('measures finish face to finish face, whatever the expansion gap and the doorways', () => {
    const p = plan();
    const door = { id: 'o1', wallId: p.walls[2].id, kind: 'door' as const, center: 1000, roughWidth: 900, roughHeight: 2100 };
    const { base } = laid({ ...p, rooms: [{ ...p.rooms[0], expansionGap: 6 }], openings: [door] });
    expect(base.walls.map((w) => Math.round(w.length)).sort()).toEqual([2400, 2400, 3000, 3000]);
    // The floor's joints are still found behind the gap.
    expect(base.walls.some((w) => w.runs.some((r) => r.setOut === 'floor'))).toBe(true);
  });

  it('a shower has none, unless it shares a pattern (and so is laid flat)', () => {
    const p = plan();
    const shower = { drain: { kind: 'centre' as const, at: { x: 1500, y: 1200 }, width: 100 } } as never;
    expect(deriveFloors({ ...p, rooms: [{ ...p.rooms[0], shower }] }).rooms.get(p.rooms[0].id)!.base).toBeUndefined();
  });

  it('follows its walls when they move', () => {
    const p = plan();
    const moved = { ...p, nodes: p.nodes.map((n) => (n.position.x === 3000 ? { ...n, position: { x: 3500, y: n.position.y } } : n)) };
    const { base } = laid(moved);
    expect(base.walls.filter((w) => !w.runs.length).map((w) => w.a.x)).toEqual([3500]);
    const fresh = refreshBaseWalls(moved, deriveFloors(moved).rooms);
    expect(fresh.rooms[0].baseboard!.skip![0].near.x).toBeCloseTo(3500, 6);
    expect(refreshBaseWalls(p, deriveFloors(p).rooms)).toBe(p);
  });
});

describe('in 3D', () => {
  it('stands on the floor, a face a piece, facing into the room', () => {
    const room = shaped(L);
    const base = roomBase(room, OWN)!;
    const layout = withMix(computeLayout(room, TILE, 0, 0, C.weights), { ...room, base }, TILE);
    const scene = singleRoomScene(room, layout, TILE, { alignment: 'center-tile', weights: C.weights });
    const { tiles } = scene.rooms.find((r) => r.key === 'room:base')!;
    expect(tiles.tiles.map((t) => t.tileId)).toEqual(layout.base!.result.tiles.map((t) => t.id));
    for (const m of [tiles.faces.full, tiles.faces.cut]) {
      const P = m.positions;
      for (let i = 0; i < m.indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => P[m.indices[i + k] * 3 + d]));
        const n = { x: (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), z: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) };
        const l = Math.hypot(n.x, n.z);
        const mid = { x: (a[0] + b[0] + c[0]) / 3 + (n.x / l) * 5, y: (a[2] + b[2] + c[2]) / 3 + (n.z / l) * 5 };
        expect(pointInPolygon(mid, L)).toBe(true);
      }
      for (let i = 1; i < P.length; i += 3) expect(P[i]).toBeGreaterThanOrEqual(8 - 1e-6);
    }
    const without = singleRoomScene(room, { ...layout, base: undefined }, TILE, { alignment: 'center-tile', weights: C.weights });
    expect(without.presets).toEqual(scene.presets);
  });
});

describe('an outline edited', () => {
  it('keeps left-out walls and gaps on their own walls; one whose wall is gone is counted', () => {
    const spec: Baseboard = { ...SPEC, skip: [0, 3], openings: [{ wall: 5, width: 800 }] };
    // Corner 2 of the L taken away: walls 1 and 2 become one.
    const now = { vertices: L.vertices.filter((_, i) => i !== 2) };
    expect(carryBaseWalls(spec, L, now)).toEqual({ baseboard: { ...SPEC, skip: [0, 2], openings: [{ wall: 4, width: 800 }] }, lost: 0 });
    expect(carryBaseWalls({ ...SPEC, skip: [1] }, L, now)).toEqual({ baseboard: SPEC, lost: 1 });
    expect(carryBaseWalls(spec, L, L).baseboard).toBe(spec);
  });
});
