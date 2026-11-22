import { describe, it, expect } from 'vitest';
import { runSurfaces, toElevation, featureOutline, ROUND_SEGMENTS } from '../walls/surface';
import { computeLayout } from '../optimization';
import { prepareClipShape } from '../clipping';
import { DEFAULT_OPTIMIZATION_CONFIG, MM_PER_INCH } from '../types';
import type { Vec2, WallFeature, WallPanel, WallRun } from '../types';
import { polygonArea } from '../utils/math';

// 014 T1 — wall runs as engine input: panels unfolded side by side.

const IN = MM_PER_INCH;
const panel = (id: string, width: number, height: number, features: WallFeature[] = []): WallPanel => ({
  id,
  width,
  height,
  features,
  corner: 'inside',
});
const run = (panels: WallPanel[]): WallRun => ({
  id: 'run1',
  name: 'Shower',
  panels,
  tileConfig: { width: 12 * IN, height: 24 * IN, grout: 3, pattern: 'offset-1/3' },
  alignment: 'center-tile',
  weights: DEFAULT_OPTIMIZATION_CONFIG.weights,
});
const valve = (id: string, cx: number, cy: number, d = 7 * IN): WallFeature => ({
  id,
  kind: 'valve',
  x: cx - d / 2,
  y: cy - d / 2,
  width: d,
  height: d,
  round: true,
});
const rect = (id: string, kind: WallFeature['kind'], x: number, y: number, width: number, height: number): WallFeature => ({
  id,
  kind,
  x,
  y,
  width,
  height,
});

describe('runSurfaces', () => {
  const shower = run([panel('L', 60 * IN, 96 * IN), panel('B', 36 * IN, 96 * IN), panel('R', 60 * IN, 96 * IN)]);

  it('lays a 3-panel shower side by side at x0 = 0, 60, 96 in', () => {
    const s = runSurfaces(shower);
    [0, 60, 96].forEach((x, i) => expect(s.panels[i].x0 / IN).toBeCloseTo(x, 9));
    expect(s.width).toBeCloseTo(156 * IN, 9);
    expect(s.height).toBeCloseTo(96 * IN, 9);
    expect(s.issues).toEqual([]);
    for (const p of s.panels) {
      // A featureless panel is a plain rectangle room at the origin.
      expect(p.room).toEqual({ width: p.width, height: 96 * IN });
      expect(p.origin).toEqual({ x: p.x0, y: 0 });
    }
  });

  it('puts a shorter panel at the bottom of the run, so floors line up', () => {
    // A backsplash return under a cabinet: 18 in against a 96 in wall.
    const s = runSurfaces(run([panel('A', 48 * IN, 96 * IN), panel('B', 24 * IN, 18 * IN)]));
    expect(s.panels[1].origin.y).toBeCloseTo((96 - 18) * IN, 9);
    // The panel's bottom (elevation y = 0) is the run's bottom in engine space.
    expect(toElevation({ x: 0, y: s.panels[1].origin.y + 18 * IN }, s.height).y).toBeCloseTo(0, 9);
  });

  it('makes a valve a 32-sided hole, cut from the panel', () => {
    const s = runSurfaces(run([panel('B', 36 * IN, 96 * IN, [valve('v', 18 * IN, 48 * IN)])]));
    const p = s.panels[0];
    expect(s.issues).toEqual([]);
    expect(p.room.shape!.holes).toHaveLength(1);
    expect(p.room.shape!.holes[0].vertices).toHaveLength(ROUND_SEGMENTS);
    expect(p.features.map((f) => f.id)).toEqual(['v']);
    // Its centre, flipped into the room's y-down frame: 96 − 48 = 48 in from the top.
    const vs = p.room.shape!.holes[0].vertices;
    const cy = vs.reduce((t, v) => t + v.y, 0) / vs.length;
    expect(cy).toBeCloseTo(48 * IN, 6);
    // Area within 0.5 % of the true circle.
    const circle = Math.PI * (3.5 * IN) ** 2;
    expect(Math.abs(polygonArea(p.room.shape!.holes[0]) - circle) / circle).toBeLessThan(0.007);
  });

  it('places a rectangle the right way up', () => {
    // Niche 12 × 24 in, 4 ft up, 6 in from the left.
    const s = runSurfaces(run([panel('B', 36 * IN, 96 * IN, [rect('n', 'niche', 6 * IN, 48 * IN, 12 * IN, 24 * IN)])]));
    const vs = s.panels[0].room.shape!.holes[0].vertices;
    const ys = vs.map((v) => v.y / IN);
    const xs = vs.map((v) => v.x / IN);
    // Top of the niche (72 in up) is 24 in below the panel top.
    expect(Math.min(...ys)).toBeCloseTo(24, 6);
    expect(Math.max(...ys)).toBeCloseTo(48, 6);
    expect(Math.min(...xs)).toBeCloseTo(6, 6);
    expect(Math.max(...xs)).toBeCloseTo(18, 6);
  });

  it('flags an out-of-panel feature and does not lay it', () => {
    const s = runSurfaces(
      run([panel('B', 36 * IN, 96 * IN, [rect('w', 'window', 30 * IN, 50 * IN, 12 * IN, 24 * IN), valve('v', 18 * IN, 48 * IN)])])
    );
    expect(s.issues).toEqual([{ panelId: 'B', featureId: 'w', message: 'Window crosses the panel edge' }]);
    expect(s.panels[0].features.map((f) => f.id)).toEqual(['v']);
    expect(s.panels[0].room.shape!.holes).toHaveLength(1);
  });

  it('flags the later of two overlapping features and lays the first', () => {
    const s = runSurfaces(
      run([
        panel('B', 36 * IN, 96 * IN, [
          rect('n', 'niche', 6 * IN, 40 * IN, 12 * IN, 24 * IN),
          valve('v', 16 * IN, 42 * IN), // centre inside the niche
        ]),
      ])
    );
    expect(s.issues).toEqual([{ panelId: 'B', featureId: 'v', message: 'Valve overlaps another feature' }]);
    expect(s.panels[0].features.map((f) => f.id)).toEqual(['n']);
  });

  it('lets two features touch without calling it an overlap', () => {
    const s = runSurfaces(
      run([
        panel('B', 36 * IN, 96 * IN, [
          rect('a', 'outlet', 10 * IN, 40 * IN, 2 * IN, 4 * IN),
          rect('b', 'outlet', 12 * IN, 40 * IN, 2 * IN, 4 * IN),
        ]),
      ])
    );
    expect(s.issues).toEqual([]);
    expect(s.panels[0].features).toHaveLength(2);
  });

  it('notches the outline for a feature on the edge, rather than a hole on the boundary', () => {
    // A door cut-out from the floor up, at the left of the panel.
    const s = runSurfaces(run([panel('A', 60 * IN, 96 * IN, [rect('d', 'cut-out', 0, 0, 30 * IN, 80 * IN)])]));
    const shape = s.panels[0].room.shape!;
    expect(s.issues).toEqual([]);
    expect(shape.holes).toEqual([]);
    expect(polygonArea(shape.boundary)).toBeCloseTo(60 * 96 * IN * IN - 30 * 80 * IN * IN, 0);
  });

  it('refuses a feature as wide as the panel, or one that splits it', () => {
    const s = runSurfaces(
      run([
        panel('A', 36 * IN, 96 * IN, [rect('full', 'cut-out', 0, 10 * IN, 36 * IN, 4 * IN)]),
        panel('B', 36 * IN, 96 * IN, [
          rect('left', 'cut-out', 0, 10 * IN, 20 * IN, 4 * IN),
          rect('right', 'cut-out', 20 * IN, 10 * IN, 16 * IN, 4 * IN),
        ]),
      ])
    );
    expect(s.issues.map((i) => i.featureId)).toEqual(['full', 'right']);
    expect(s.issues[0].message).toMatch(/as wide as the panel/);
    expect(s.issues[1].message).toBe('Cut-out splits the panel in two');
    expect(s.panels[1].features.map((f) => f.id)).toEqual(['left']);
  });

  it('feeds the engine: tiled area is the panel minus its features', () => {
    const s = runSurfaces(
      run([
        panel('B', 36 * IN, 96 * IN, [
          rect('n', 'niche', 12 * IN, 48 * IN, 12 * IN, 24 * IN),
          rect('d', 'cut-out', 0, 0, 10 * IN, 30 * IN),
        ]),
      ])
    );
    const p = s.panels[0];
    const cs = prepareClipShape(p.room);
    expect(cs.area).toBeCloseTo((36 * 96 - 12 * 24 - 10 * 30) * IN * IN, 0);
    const r = computeLayout(p.room, { width: 12 * IN, height: 12 * IN, grout: 0, pattern: 'grid' }, 0, 0, DEFAULT_OPTIMIZATION_CONFIG.weights);
    const laid = r.tiles.reduce((t, tile) => t + tile.clippedArea, 0);
    expect(laid).toBeCloseTo(cs.area, 0);
  });
});

describe('toElevation', () => {
  // Exact to 1e-9 mm: H − (H − y) can differ from y in the last binary digit.
  it('flips y and back', () => {
    const H = 96 * IN;
    for (const p of [{ x: 0, y: 0 }, { x: 12.3, y: H }, { x: 1000, y: 457.2 }]) {
      const e = toElevation(p, H);
      expect(e.x).toBe(p.x);
      const back = toElevation(e, H);
      expect(back.x).toBe(p.x);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it('keeps a round feature inside its box', () => {
    const o = featureOutline(valve('v', 100, 200, 180));
    for (const v of o.vertices) {
      expect(Math.hypot(v.x - 100, v.y - 200)).toBeCloseTo(90, 9);
    }
  });
});

// ─── T2: layout, start height, wrap / restart ────────────────────────────────

import { layoutRun, coursesOf, bottomCourse } from '../walls/layout';
import type { PatternType, Polygon, RunLayout, TileConfig } from '../types';

const MM = DEFAULT_OPTIMIZATION_CONFIG;
const tileOf = (pattern: PatternType, w = 300, h = 600, grout = 3): TileConfig => ({ width: w, height: h, grout, pattern });
const mmRun = (panels: WallPanel[], tile: TileConfig, extra: Partial<WallRun> = {}): WallRun => ({
  ...run(panels),
  tileConfig: tile,
  ...extra,
});
/** Every laid tile's ORIGINAL outline in run elevation space (x along the run, y up). */
function originals(r: WallRun, l: RunLayout): { panelId: string; poly: Polygon; full: boolean; area: number }[] {
  const s = runSurfaces(r);
  return l.panels.flatMap((p) => {
    const sp = s.panels.find((q) => q.panelId === p.panelId)!;
    return p.result.tiles.map((t) => ({
      panelId: p.panelId,
      poly: { vertices: t.original.vertices.map((v) => toElevation({ x: v.x + sp.origin.x, y: v.y + sp.origin.y }, s.height)) },
      full: t.isFull,
      area: t.clippedArea,
    }));
  });
}
const ys = (p: Polygon) => p.vertices.map((v) => v.y);
const xs = (p: Polygon) => p.vertices.map((v) => v.x);
const straddles = (p: Polygon, y: number) => Math.min(...ys(p)) < y - 0.01 && Math.max(...ys(p)) > y + 0.01;
const straddlesX = (p: Polygon, x: number) => Math.min(...xs(p)) < x - 0.01 && Math.max(...xs(p)) > x + 0.01;

describe('layoutRun — start height', () => {
  const COURSED: [PatternType, number, number][] = [
    ['grid', 300, 600],
    ['offset-1/2', 600, 300],
    ['offset-1/3', 600, 300],
    ['offset-1/4', 600, 300],
    ['checkerboard', 300, 300],
    ['basketweave', 600, 298.5],
  ];
  const s = 1000;
  // Panels of different heights: courses must still agree.
  const panels = () => [panel('A', 1500, 2400), panel('B', 900, 2400), panel('C', 1200, 1800)];

  for (const [pattern, w, h] of COURSED) {
    for (const alignment of ['center-tile', 'center-grout', 'optimize'] as const) {
      it(`${pattern}, ${alignment}: a course sits on the ledger on every panel`, () => {
        const r = mmRun(panels(), tileOf(pattern, w, h), { startHeight: s, alignment });
        const l = layoutRun(r, MM);
        expect(l.issues).toEqual([]);
        const all = originals(r, l);
        for (const id of ['A', 'B', 'C']) {
          const mine = all.filter((t) => t.panelId === id);
          // Some tile's bottom edge is exactly on the ledger…
          expect(mine.some((t) => Math.abs(Math.min(...ys(t.poly)) - s) < 1e-6)).toBe(true);
          // …and no tile crosses it.
          expect(mine.filter((t) => straddles(t.poly, s))).toEqual([]);
        }
      });
    }
  }

  it('the optimiser never moves the ledger', () => {
    const r = mmRun(panels(), tileOf('offset-1/3', 600, 300), { startHeight: s, alignment: 'optimize' });
    const l = layoutRun(r, MM);
    const r2 = { ...r, startHeight: s + 50 };
    const l2 = layoutRun(r2, MM);
    // Moving the ledger 50 mm moves the courses 50 mm, whatever x the search picks.
    const bottoms = (rr: WallRun, ll: RunLayout) => new Set(originals(rr, ll).map((t) => Math.round(Math.min(...ys(t.poly)) * 1000)));
    const b1 = [...bottoms(r, l)].map((v) => v + 50_000).sort();
    const b2 = [...bottoms(r2, l2)].sort();
    expect(b2.filter((v) => b1.includes(v)).length).toBeGreaterThan(b2.length - 2);
  });

  for (const pattern of ['herringbone', 'diagonal-45', 'hexagon'] as PatternType[]) {
    it(`${pattern} refuses a start height with the reason`, () => {
      const r = mmRun(panels(), tileOf(pattern, 200, pattern === 'hexagon' ? 200 : 100), { startHeight: s });
      const l = layoutRun(r, MM);
      expect(l.issues).toHaveLength(1);
      expect(l.issues[0].message).toMatch(/no level joint/);
      expect(l.ledger).toBeUndefined();
      expect(l.total.fullTileCount + l.total.cutTileCount).toBeGreaterThan(0);
    });
  }

  it('reports the bottom course under the ledger', () => {
    // 600 + 3 courses; ledger at 1000 → tops at 997, 394 → bottom piece 394.
    expect(bottomCourse(1000, 603, 600)).toBeCloseTo(394, 9);
    // Ledger exactly two courses up → the bottom course is a full tile.
    expect(bottomCourse(2 * 603, 603, 600)).toBe(600);
    // Ledger on the floor → no course below.
    expect(bottomCourse(0, 603, 600)).toBe(0);
    const l = layoutRun(mmRun(panels(), tileOf('grid', 300, 600), { startHeight: 1000 }), MM);
    expect(l.ledger).toEqual({ height: 1000, bottomCourse: expect.closeTo(394, 6) });
    expect(coursesOf(tileOf('basketweave', 600, 298.5))).toEqual({ pitch: 603, bottom: 600 });
  });
});

describe('layoutRun — wrap and restart', () => {
  it('wrap: one lattice, the tiled area is covered exactly, a corner tile is a piece on each panel', () => {
    const r = mmRun([panel('A', 1000, 1200), panel('B', 800, 1200)], tileOf('grid', 300, 300, 0), { alignment: 'center-tile' });
    const l = layoutRun(r, MM);
    const s = runSurfaces(r);
    const tiled = s.panels.reduce((t, p) => t + prepareClipShape(p.room).area, 0);
    expect(l.total.totalTileArea).toBeCloseTo(tiled, 3);
    expect(l.total.roomArea).toBeCloseTo(tiled, 3);
    // Run centre is x = 900; a tile centred there spans 750–1050 and crosses the corner at 1000.
    const all = originals(r, l);
    const key = (p: Polygon) => xs(p).map((v) => Math.round(v)).join(',') + '|' + ys(p).map((v) => Math.round(v)).join(',');
    const crossing = all.filter((t) => straddlesX(t.poly, 1000));
    expect(crossing.length).toBeGreaterThan(0);
    for (const t of crossing) {
      const twin = all.filter((u) => key(u.poly) === key(t.poly));
      expect(new Set(twin.map((u) => u.panelId))).toEqual(new Set(['A', 'B']));
    }
    // Every vertical joint carries on: lattice x positions agree on both panels.
    const colX = (id: string) => new Set(all.filter((t) => t.panelId === id).map((t) => Math.round(((Math.min(...xs(t.poly)) % 300) + 300) % 300)));
    expect(colX('A')).toEqual(colX('B'));
  });

  it('restart re-centres the next panel only, courses still level', () => {
    const base = mmRun([panel('A', 1000, 1200), panel('B', 800, 1200)], tileOf('grid', 300, 300, 3), { alignment: 'center-tile', startHeight: 400 });
    const restarted: WallRun = { ...base, panels: [{ ...base.panels[0], continuity: 'restart' }, base.panels[1]] };
    const lw = layoutRun(base, MM);
    const lr = layoutRun(restarted, MM);
    // Panel A unchanged…
    expect(originals(restarted, lr).filter((t) => t.panelId === 'A')).toEqual(originals(base, lw).filter((t) => t.panelId === 'A'));
    // …panel B has a tile centred on its own centre, x = 1000 + 400.
    const b = originals(restarted, lr).filter((t) => t.panelId === 'B');
    expect(b.some((t) => Math.abs((Math.min(...xs(t.poly)) + Math.max(...xs(t.poly))) / 2 - 1400) < 1e-6)).toBe(true);
    // Courses identical on both panels.
    const bottoms = (id: string) => new Set(originals(restarted, lr).filter((t) => t.panelId === id).map((t) => Math.round(Math.min(...ys(t.poly)) * 1000)));
    expect(bottoms('A')).toEqual(bottoms('B'));
  });
});

describe('layoutRun — anchors', () => {
  const tile = tileOf('grid', 300, 300, 3);
  const niche = rect('n', 'niche', 300, 1000, 300, 600);
  const panels = () => [panel('A', 1000, 2400, [niche]), panel('B', 800, 2400)];
  const centreOf = (p: Polygon) => ({ x: (Math.min(...xs(p)) + Math.max(...xs(p))) / 2, y: (Math.min(...ys(p)) + Math.max(...ys(p))) / 2 });
  // On the lattice, not "is there such a tile": the tile centred on a niche is
  // inside the niche and never laid. Grid pitch 303 both ways.
  const onPitch = (d: number) => Math.abs(d - 303 * Math.round(d / 303)) < 1e-6;
  /** Every laid tile's centre is a whole number of pitches from `pt` (centre a tile). */
  const tileCentredAt = (all: ReturnType<typeof originals>, pt: Vec2) =>
    all.length > 0 && all.every((t) => onPitch(centreOf(t.poly).x - pt.x) && onPitch(centreOf(t.poly).y - pt.y));
  /** Every tile's lower-left corner is g/2 up and right of a joint crossing on `pt`'s lattice. */
  const jointAt = (all: ReturnType<typeof originals>, pt: Vec2) =>
    all.length > 0 && all.every((t) => onPitch(Math.min(...xs(t.poly)) - (pt.x + 1.5)) && onPitch(Math.min(...ys(t.poly)) - (pt.y + 1.5)));

  const cases: [string, WallRun['anchor'], Vec2][] = [
    ['run centre', undefined, { x: 900, y: 1200 }],
    ['panel centre', { kind: 'panel-centre', panelId: 'B' }, { x: 1400, y: 1200 }],
    ['feature centre', { kind: 'feature-centre', featureId: 'n' }, { x: 450, y: 1300 }],
    ['point', { kind: 'point', at: { x: 1234, y: 567 } }, { x: 1234, y: 567 }],
  ];
  for (const [name, anchor, pt] of cases) {
    it(`centre a tile and a joint about the ${name}`, () => {
      const rt = mmRun(panels(), tile, { alignment: 'center-tile', anchor });
      const rg = mmRun(panels(), tile, { alignment: 'center-grout', anchor });
      const at = originals(rt, layoutRun(rt, MM));
      const ag = originals(rg, layoutRun(rg, MM));
      expect(tileCentredAt(at, pt)).toBe(true);
      expect(jointAt(ag, pt)).toBe(true);
    });
  }

  it('full tiles from a niche edge: a joint on the niche bottom, symmetric about its centreline', () => {
    const r = mmRun(panels(), tile, {
      alignment: 'center-tile',
      anchor: { kind: 'feature-edge', featureId: 'n', edge: 'bottom', fullTilesFromEdge: true },
    });
    const all = originals(r, layoutRun(r, MM));
    // Courses start g/2 above the niche bottom (y = 1000); columns are centred on its centreline, x = 450.
    expect(all.every((t) => onPitch(Math.min(...ys(t.poly)) - 1001.5) && onPitch(centreOf(t.poly).x - 450))).toBe(true);
  });

  it('an anchor on a missing feature says so and sets out from the run centre', () => {
    const r = mmRun(panels(), tile, { alignment: 'center-tile', anchor: { kind: 'feature-centre', featureId: 'gone' } });
    const l = layoutRun(r, MM);
    expect(l.issues.map((i) => i.message)).toEqual(['The set-out point no longer exists — set out from the run centre.']);
    expect(tileCentredAt(originals(r, l), { x: 900, y: 1200 })).toBe(true);
  });
});

// ─── T3: drilled holes, niche on the joints, bottom course ───────────────────

import { nicheSnap, runWarnings } from '../walls/warnings';

describe('drilled holes', () => {
  const t1224 = tileOf('grid', 12 * IN, 24 * IN, 3);
  const withValve = (alignment: 'center-tile' | 'center-grout') =>
    mmRun([panel('B', 60 * IN, 96 * IN, [valve('v', 30 * IN, 48 * IN)])], t1224, {
      alignment,
      anchor: { kind: 'feature-centre', featureId: 'v' },
    });

  it('a 7 in valve inside a 12 × 24 tile is a hole; the tile stays full', () => {
    const r = withValve('center-tile');
    const l = layoutRun(r, MM);
    expect(l.holes).toHaveLength(1);
    const h = l.holes[0];
    expect(h).toMatchObject({ panelId: 'B', featureId: 'v', round: true });
    expect(h.width).toBeCloseTo(7 * IN, 0);
    // Centred on the tile: 6 in from its left, 12 in from its bottom.
    expect(h.fromLeft).toBeCloseTo(6 * IN, 6);
    expect(h.fromBottom).toBeCloseTo(12 * IN, 6);
    const tile = l.panels[0].result.tiles.find((t) => t.id === h.tileId)!;
    expect(tile.isFull).toBe(true);
    // Same counts as a wall with no valve at all.
    const bare = layoutRun({ ...r, panels: [{ ...r.panels[0], features: [] }], anchor: { kind: 'point', at: { x: 30 * IN, y: 48 * IN } } }, MM);
    expect(l.total.fullTileCount).toBe(bare.total.fullTileCount);
    expect(l.total.cutTileCount).toBe(bare.total.cutTileCount);
  });

  it('a hole off-centre is measured from the tile edges', () => {
    // Tile centred on (30, 48) in; valve moved 2 in right and 5 in up inside it.
    const r = mmRun([panel('B', 60 * IN, 96 * IN, [valve('v', 32 * IN, 53 * IN, 4 * IN)])], t1224, {
      alignment: 'center-tile',
      anchor: { kind: 'point', at: { x: 30 * IN, y: 48 * IN } },
    });
    const h = layoutRun(r, MM).holes[0];
    expect(h.fromLeft).toBeCloseTo(8 * IN, 6);
    expect(h.fromBottom).toBeCloseTo(17 * IN, 6);
  });

  it('a valve on a joint is an edge cut, not a hole', () => {
    const l = layoutRun(withValve('center-grout'), MM);
    expect(l.holes).toEqual([]);
    const bare = layoutRun({ ...withValve('center-grout'), panels: [panel('B', 60 * IN, 96 * IN)], anchor: { kind: 'point', at: { x: 30 * IN, y: 48 * IN } } }, MM);
    // The four tiles round the crossing are cut.
    expect(l.total.cutTileCount).toBe(bare.total.cutTileCount + 4);
  });
});

describe('niche on the joints', () => {
  const t = tileOf('grid', 12 * IN, 12 * IN, 3);
  const pitch = 12 * IN + 3;
  // Run centre is a tile centre (centre a tile), so joints sit 6 in + g/2 either side of x = 30 in, y = 48 in.
  const jointX = 30 * IN - pitch / 2;
  const jointY = 48 * IN - pitch / 2;
  const at = (x: number, y: number, w = pitch * 1, h = 24 * IN) =>
    mmRun([panel('B', 60 * IN, 96 * IN, [rect('n', 'niche', x, y, w, h)])], t, { alignment: 'center-tile' });

  it('snaps a niche 1 in off a joint onto it', () => {
    const r = at(jointX + 1 * IN, jointY - pitch + 1 * IN);
    const l = layoutRun(r, MM);
    const w = nicheSnap(r, l, 'n')!;
    expect(w).not.toBeNull();
    expect(w.to.x).toBeCloseTo(jointX, 6);
    expect(w.to.y).toBeCloseTo(jointY - pitch, 6);
    expect(w.widthChanged).toBeUndefined();
    // Moved there, it is on the joints and the warning goes.
    const moved: WallRun = { ...r, panels: [{ ...r.panels[0], features: [{ ...r.panels[0].features[0], ...w.to }] }] };
    expect(nicheSnap(moved, layoutRun(moved, MM), 'n')).toBeNull();
    expect(runWarnings(moved, layoutRun(moved, MM))).toEqual([]);
  });

  it('reports a width change when the right side would miss', () => {
    // 1.5 tiles wide: with the left on a joint the right is half a tile off.
    const r = at(jointX + 1 * IN, jointY, 1.5 * pitch);
    const w = nicheSnap(r, layoutRun(r, MM), 'n')!;
    expect(w.widthChanged!.from).toBeCloseTo(1.5 * pitch, 6);
    expect([pitch, 2 * pitch].some((v) => Math.abs(w.widthChanged!.to - v) < 1e-6)).toBe(true);
    expect(w.to.width).toBe(w.widthChanged!.to);
  });

  it('says nothing for a niche well away from any joint, or for an offset bond side', () => {
    const r = at(jointX + pitch / 2, jointY + pitch / 2);
    expect(nicheSnap(r, layoutRun(r, MM), 'n')).toBeNull();
    // Offset bond: sides are not offered; a bottom on the joint → nothing.
    const bond: WallRun = { ...at(jointX + 1 * IN, jointY), tileConfig: tileOf('offset-1/2', 12 * IN, 12 * IN, 3) };
    expect(nicheSnap(bond, layoutRun(bond, MM), 'n')).toBeNull();
  });
});

describe('bottom course under the ledger', () => {
  const t = tileOf('offset-1/3', 24 * IN, 12 * IN, 3);
  const pitch = 12 * IN + 3;
  it('warns about a 2 in sliver and suggests a height that gives half a tile or more', () => {
    // Ledger so the bottom course is 2 in: s − g = 2 in + one course.
    const s = 2 * IN + 3 + pitch;
    const r = mmRun([panel('A', 60 * IN, 96 * IN), panel('B', 36 * IN, 96 * IN)], t, { startHeight: s });
    const l = layoutRun(r, MM);
    expect(l.ledger!.bottomCourse).toBeCloseTo(2 * IN, 6);
    const w = runWarnings(r, l).filter((x) => x.kind === 'bottom-sliver');
    expect(w).toHaveLength(1);
    const fixed = layoutRun({ ...r, startHeight: (w[0] as { suggested: number }).suggested }, MM);
    const bc = fixed.ledger!.bottomCourse;
    expect(bc === 0 || bc >= (12 * IN) / 2 - 1e-6).toBe(true);
    expect(runWarnings({ ...r, startHeight: (w[0] as { suggested: number }).suggested }, fixed)).toEqual([]);
  });

  it('is quiet for a half tile or more', () => {
    const r = mmRun([panel('A', 60 * IN, 96 * IN)], t, { startHeight: 6 * IN + 3 + pitch });
    expect(runWarnings(r, layoutRun(r, MM))).toEqual([]);
  });
});

// ─── T4: cuts and set-out for runs ───────────────────────────────────────────

import { runCutList, runSetOut } from '../walls/cuts';

describe('run cut list', () => {
  const t = tileOf('grid', 300, 300, 3);
  const shower = () =>
    mmRun(
      [
        panel('L', 1000, 2000, [valve('v1', 500, 1000, 100)]),
        panel('B', 800, 2000, [rect('n', 'niche', 200, 1000, 300, 600)]),
        panel('R', 1000, 2000, [valve('v2', 500, 1000, 100)]),
      ],
      t,
      { alignment: 'center-tile', startHeight: 400 }
    );

  it('reconciles with each panel and the run; tags every piece with its panel', () => {
    const r = shower();
    const l = layoutRun(r, MM);
    const list = runCutList(l, t, 1);
    for (const p of l.panels) {
      const mine = list.pieces.filter((q) => q.panelId === p.panelId);
      expect(new Set(mine.map((q) => q.tileId)).size).toBe(p.result.cutTileCount);
    }
    const distinct = new Set(list.pieces.map((q) => `${q.panelId}:${q.tileId}`)).size;
    expect(distinct).toBe(l.total.cutTileCount);
    expect(list.groups.reduce((s, g) => s + g.count, 0)).toBe(list.pieces.length);
  });

  it('groups the same size on two panels as one cut', () => {
    // L and R are mirror images about the run centre (1400): their cuts match.
    const l = layoutRun(shower(), MM);
    const list = runCutList(l, t, 1);
    const shared = list.groups.filter((g) => {
      const ids = new Set(g.pieces.map((p) => p.panelId));
      return ids.has('L') && ids.has('R');
    });
    expect(shared.length).toBeGreaterThan(0);
  });

  it('lists drilled holes apart, labelled in panel order', () => {
    // Valves 100 mm, centred on a tile by anchoring on the first; no ledger,
    // which would put a joint through it at 1003–1006 mm.
    const r = { ...shower(), startHeight: undefined, anchor: { kind: 'feature-centre' as const, featureId: 'v1' } };
    const l = layoutRun(r, MM);
    const list = runCutList(l, t, 1);
    expect(list.holes.map((h) => [h.label, h.featureId])).toEqual([['Hole 1', 'v1'], ...(l.holes.length > 1 ? [['Hole 2', 'v2']] : [])]);
    expect(list.pieces.some((p) => p.tileId === l.holes[0].tileId && p.panelId === 'L')).toBe(false);
  });
});

describe('run set-out', () => {
  it('one plumb line per panel on an unbroken vertical joint, and the ledger', () => {
    const t = tileOf('grid', 300, 300, 3);
    const r = mmRun([panel('L', 1000, 2000), panel('B', 800, 2000), panel('R', 1000, 2000)], t, { alignment: 'center-tile', startHeight: 400 });
    const l = layoutRun(r, MM);
    const so = runSetOut(r, l);
    expect(so.ledger).toBe(400);
    expect(so.plumbs.map((p) => p.panelId)).toEqual(['L', 'B', 'R']);
    const all = originals(r, l);
    for (const p of so.plumbs) {
      expect(p.onJoint).toBe(true);
      expect(p.fromLeft + p.fromRight).toBeCloseTo(r.panels.find((q) => q.id === p.panelId)!.width, 6);
      // No tile crosses it.
      expect(all.filter((tt) => tt.panelId === p.panelId && straddlesX(tt.poly, p.x))).toEqual([]);
      // Within half a pitch of the panel centre.
      const s = runSurfaces(r).panels.find((q) => q.panelId === p.panelId)!;
      expect(Math.abs(p.fromLeft - s.width / 2)).toBeLessThanOrEqual(303 / 2 + 1e-6);
    }
  });

  it('an offset bond still gets a plumb line on a joint; hexagon a point line', () => {
    const bond = mmRun([panel('A', 1200, 2000)], tileOf('offset-1/2', 600, 300, 3), { alignment: 'center-tile' });
    expect(runSetOut(bond, layoutRun(bond, MM)).plumbs[0].onJoint).toBe(true);
    const hex = mmRun([panel('A', 1200, 2000)], tileOf('hexagon', 200, 200, 3), { alignment: 'center-tile' });
    const so = runSetOut(hex, layoutRun(hex, MM));
    expect(so.plumbs[0].onJoint).toBe(false);
    expect(so.ledger).toBeUndefined();
  });
});

describe('run set-out — narrow walls', () => {
  it('a ⅓ bond on 36 in walls keeps every plumb line on its own wall, near its middle', () => {
    // The shower from the Start card: 36 / 60 / 36 in, 24 × 12 in tile, ⅓ offset, set out on the back wall.
    const r = mmRun([panel('L', 36 * IN, 96 * IN), panel('B', 60 * IN, 96 * IN), panel('R', 36 * IN, 96 * IN)], tileOf('offset-1/3', 24 * IN, 12 * IN, 1.5875), {
      alignment: 'center-tile',
      startHeight: 600,
    });
    const so = runSetOut(r, layoutRun(r, MM));
    for (const p of so.plumbs) {
      const w = r.panels.find((q) => q.id === p.panelId)!.width;
      expect(p.fromLeft).toBeGreaterThan(0);
      expect(p.fromRight).toBeGreaterThan(0);
      expect(p.onJoint).toBe(true);
      // Within one tile length of the middle.
      expect(Math.abs(p.fromLeft - w / 2)).toBeLessThanOrEqual(24 * IN + 1e-6);
    }
  });
});
