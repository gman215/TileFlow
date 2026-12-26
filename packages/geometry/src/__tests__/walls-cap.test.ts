import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG as C, foldRun, layoutRun, runCutList, runMeshData, runPlace, runProducts, runSurfaces, settingNeeds, upperWall, CAP_MESH, type JobSetting, type PatternType, type WallCap, type WallPanel, type WallRun } from '../index';

// 043 — the tiled top of a half wall.
const IN = 25.4;
const cap = (depth: number, more: Partial<WallCap> = {}): WallCap => ({ on: true, depth: depth * IN, ...more });
const wall = (id: string, width: number, height: number, c?: WallCap, more: Partial<WallPanel> = {}): WallPanel => ({ id, width: width * IN, height: height * IN, features: [], ...(c ? { cap: c } : {}), ...more });
const run = (panels: WallPanel[], edit: Partial<WallRun> = {}): WallRun => ({ id: 'r', name: 'Half wall', panels, tileConfig: { width: 12 * IN, height: 12 * IN, grout: 0, pattern: 'grid' }, alignment: 'center-tile', weights: { alpha: 0.7, beta: 0.3 }, ...edit });
const caps = (r: WallRun) => layoutRun(r, C).caps!;
const inches = (mm: number) => +(mm / IN).toFixed(3);
const mosaic = { width: 2 * IN, height: 2 * IN, grout: 0, pattern: 'grid' as const };

describe('a half wall’s cap', () => {
  it('60 × 5 in from 12 in tiles: five pieces out of three tiles, whole edge at the front', () => {
    const [c] = caps(run([wall('a', 60, 42, cap(5))]));
    expect([inches(c.x), inches(c.width), c.pieces, c.total.fullTileCount, c.total.cutTileCount]).toEqual([0, 60, 5, 0, 3]);
    expect(c.total.roomArea / IN / IN).toBeCloseTo(300, 4);
    // Every tile's own edge is on the front, and what is cut off is behind.
    for (const t of c.result.tiles) expect(inches(Math.max(...t.original.vertices.map((v) => v.y)))).toBe(5);
    // Its back and both free ends; its front is the wall's own top edge.
    expect([inches(c.trim), c.joints]).toEqual([60 + 5 + 5, 0]);
  });

  it('its joints carry on from the wall', () => {
    const l = layoutRun(run([wall('a', 66, 42, cap(5))]), C);
    const lefts = (ts: { original: { vertices: { x: number }[] } }[]) => [...new Set(ts.map((t) => +Math.min(...t.original.vertices.map((v) => v.x)).toFixed(3)))].sort((a, b) => a - b);
    expect(lefts(l.caps![0].result.tiles)).toEqual(lefts(l.panels[0].result.tiles));
  });

  it('an end against a wall is sealed, not trimmed; the back can need none', () => {
    const [c] = caps(run([wall('a', 60, 42, cap(5, { against: { left: true }, plainBack: true }))]));
    expect([inches(c.trim), inches(c.joints)]).toEqual([5, 5]);
    // Beside a higher wall it meets it; beside a lower one its end is free.
    const [d] = caps(run([wall('a', 60, 42, cap(5)), wall('b', 40, 96)]));
    expect([inches(d.trim), inches(d.joints)]).toEqual([65, 5]);
    expect(caps(run([wall('a', 60, 42, cap(5)), wall('b', 40, 30)]))[0].joints).toBe(0);
  });

  it('lays a corner once: L shapes 60 × 40 in, 6 in deep', () => {
    // Outside: 60 × 6 + 34 × 6. Back 54 + 34, two free ends.
    const out = caps(run([wall('a', 60, 42, cap(6), { corner: 'outside' }), wall('b', 40, 42, cap(6))]));
    expect(out.map((c) => [inches(c.x), inches(c.width)])).toEqual([[0, 60], [6, 34]]);
    expect(inches(out.reduce((a, c) => a + c.trim, 0))).toBe(54 + 34 + 12);
    // Inside: 66 × 6 + 40 × 6. Back 66 + 46, two free ends.
    const inn = caps(run([wall('a', 60, 42, cap(6), { corner: 'inside' }), wall('b', 40, 42, cap(6))]));
    expect(inn.map((c) => [inches(c.x), inches(c.width)])).toEqual([[0, 66], [0, 40]]);
    expect(inches(inn.reduce((a, c) => a + c.trim, 0))).toBe(66 + 46 + 12);
  });

  it('is not laid when off, on a sloped top, or with nothing left of it; the walls are the same with it', () => {
    const plain = layoutRun(run([wall('a', 60, 42)]), C);
    expect('caps' in plain).toBe(false);
    expect(layoutRun(run([wall('a', 60, 42, { on: false, depth: 100 })]), C)).toEqual(plain);
    expect(layoutRun(run([wall('a', 60, 42, cap(5), { top: { kind: 'slope', low: 'left', to: 500 } })]), C).caps).toBeUndefined();
    const { caps: _c, ...rest } = layoutRun(run([wall('a', 60, 42, cap(5))]), C);
    expect(rest).toEqual(plain);
    expect(caps(run([wall('a', 60, 42, cap(6), { corner: 'outside' }), wall('e', 6, 42, cap(6))])).map((c) => c.panelId)).toEqual(['a']);
  });

  it('is in the walls’ product, or its own, once', () => {
    const r = run([wall('a', 60, 42, cap(5))]);
    const l = layoutRun(r, C);
    const [p, ...others] = runProducts(r, l);
    expect(others).toEqual([]);
    expect(p.result.cutTileCount).toBe(l.total.cutTileCount + 3);
    const own = run([wall('a', 60, 42, cap(4, { tile: mosaic }))]);
    const list = runProducts(own, layoutRun(own, C));
    expect(list.map((x) => x.kind)).toEqual(['wall', 'cap']);
    expect([list[1].result.fullTileCount, list[1].result.cutTileCount]).toEqual([60, 0]);
    // In the band's tile it is more of that product.
    const band = run([wall('a', 60, 42, cap(4, { tile: mosaic }))], { band: { on: true, bottom: 24 * IN, rows: 1, tile: mosaic } });
    expect(runProducts(band, layoutRun(band, C)).map((x) => [x.kind, x.result.fullTileCount])).toEqual([['wall', expect.any(Number)], ['band', 90]]);
  });

  it('every pattern covers it', () => {
    for (const pattern of ['grid', 'offset-1/2', 'offset-1/3', 'diagonal', 'herringbone', 'hexagon', 'checkerboard'] as PatternType[]) {
      const [c] = caps(run([wall('a', 61, 42, cap(5))], { tileConfig: { width: 6 * IN, height: pattern === 'herringbone' ? 3 * IN : 6 * IN, grout: 0, pattern } }));
      expect(c.result.totalTileArea / (305 * IN * IN), pattern).toBeGreaterThan(0.985);
      expect(c.result.totalTileArea / (305 * IN * IN), pattern).toBeLessThan(1.0001);
    }
  });

  it('its cuts are lettered t1 … and drawn on the wall’s top, with no paint over it', () => {
    const r = run([wall('a', 66, 42, cap(5))]);
    const l = layoutRun(r, C);
    const list = runCutList(l, r.tileConfig, IN / 16).caps!;
    expect(list[0].groups.map((g) => g.label)).toEqual(list[0].groups.map((_, i) => `t${i + 1}`));
    expect(list[0].groups.reduce((a, g) => a + g.count, 0)).toBe(l.caps![0].pieces);
    const s = runSurfaces(r);
    const frames = foldRun(r, s);
    const mesh = runMeshData(r, l, s, frames);
    const mine = mesh.tiles.filter((t) => t.interior?.featureId === CAP_MESH);
    expect(mine.length).toBe(l.caps![0].result.tiles.length);
    // Flat, 42 in up, from the wall's face back 5 in.
    const at = Object.values(mesh.faces).flatMap((b) => Array.from({ length: b.positions.length / 3 }, (_, i) => [b.positions[3 * i + 1], b.positions[3 * i + 2]]));
    const top = at.filter(([y]) => Math.abs(y - 42 * IN) < 0.01).map(([, z]) => z);
    expect((Math.max(...top) - Math.min(...top)) / IN).toBeCloseTo(5, 3);
    expect(Math.max(...top)).toBeCloseTo(Math.max(...at.map(([, z]) => z)), 3);
    expect(upperWall(frames).positions.length).toBe(0);
    expect(upperWall(foldRun(run([wall('a', 66, 42)]), s)).positions.length).toBeGreaterThan(0);
  });
});

describe('setting materials for a cap', () => {
  const setting: JobSetting = { board: { places: ['r'], sheet: 'small' }, membrane: { places: ['r'], kind: 'sheet' }, primer: { places: ['r'] }, spacers: {}, clips: {}, sealant: { places: ['r'] }, trim: { stock: 'short' } };
  const needs = (r: WallRun) => {
    const l = layoutRun(r, C);
    const [p] = runProducts(r, l);
    const surface = { id: 'r', kind: 'wall' as const, name: 'Walls', areaMm2: p.result.roomArea, tile: r.tileConfig, placed: p.result.fullTileCount + p.result.cutTileCount, onSheets: false, trimMm: 0 };
    return { list: settingNeeds([surface], [runPlace(r, l, null, null)], setting, 'imperial'), place: runPlace(r, l, null, null) };
  };
  const plain = needs(run([wall('a', 60, 42)]));
  const with5 = needs(run([wall('a', 60, 42, cap(5, { against: { left: true } }))]));
  const of = (n: typeof plain, item: string) => n.list.filter((x) => x.item === item).reduce((a, x) => a + x.need, 0);

  it('its ends at a wall are corners, its back and free end are edges', () => {
    expect(inches(with5.place.corners - plain.place.corners)).toBe(5);
    expect(inches(with5.place.nicheEdge - plain.place.nicheEdge)).toBe(65);
    expect(with5.place.edge).toBe(plain.place.edge);
  });

  it('every item it adds to is more, by what the cap is', () => {
    const items = [...new Set(plain.list.map((x) => x.item))];
    // 300 in² more on 2520 in².
    for (const i of ['board', 'primer'] as const) expect(of(with5, i) / of(plain, i), i).toBeCloseTo(2820 / 2520, 3);
  });
});
