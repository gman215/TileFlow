import { describe, expect, it } from 'vitest';
import { computeLayout, computeAlignmentOffset, withMix, type LayoutResult, type Room, type TileConfig } from '@tileflow/geometry';
import { colourOrders, layoutOrder, lineNames, orderFaceArea, orderQuantity, productLines, regionBuffer } from '../src/utils/order';
import { captureSurfaces, geometrySig, type CaptureState } from '../src/components/Proposal/capture';
import { ordersArea } from '../src/utils/boxes';
import { tileLine } from '../src/components/Proposal/math';
import { SurfaceSchema } from '../src/components/Proposal/types';
import { EMPTY_ORDER } from '../src/store/orderStore';
import { EMPTY_FINISHES } from '../src/utils/finish';

// 017 R4 — several products in a room, through one resolver (AC-4.1 – 4.4).

const IN = 25.4;
const FT = 304.8;
const W = { alpha: 0.7, beta: 0.3 };

function lay(room: Room, tile: TileConfig): LayoutResult {
  const o = computeAlignmentOffset('center-tile', room.width, room.height, tile);
  return withMix(computeLayout(room, tile, o.x, o.y, W), room, tile);
}

// The report's example: an 8 × 10 ft bathroom, 12 × 24 herringbone, a 3 in border of 3 × 6.
const field: TileConfig = { width: 24 * IN, height: 12 * IN, grout: 3.175, pattern: 'herringbone' };
const bathroom: Room = {
  width: 8 * FT,
  height: 10 * FT,
  mix: { border: { width: 6 * IN, height: 3 * IN, rows: 1, inset: 0, corners: 'mitre' } },
};

describe('productLines', () => {
  const layout = lay(bathroom, field);
  const lines = productLines(layout, field, 15);

  it('lists the field and then the border, each its own product at its own overage', () => {
    expect(lines.map((l) => l.id)).toEqual(['field', 'border']);
    expect(lines[0].key).toBe('304.8x609.6');
    expect(lines[1].key).toBe('76.2x152.4');
    expect(lines[0].pct).toBe(15);
    expect(lines[1].pct).toBe(15); // mitred
    expect(regionBuffer({ id: 'border', corners: 'butt', tileConfig: lines[1].tile })).toBe(10);
    for (const l of lines) expect(l.order).toBe(orderQuantity(l.placed.reduce((a, n) => a + n, 0), l.pct));
  });

  it('counts each tile once: the order is the sum of the lines', () => {
    expect(layoutOrder(layout, 15)).toBe(lines.reduce((a, l) => a + l.order, 0));
    expect(lines[1].placed[0]).toBe(layout.regions![0].result.fullTileCount + layout.regions![0].result.cutTileCount);
  });

  it('the estimate prices each ordered piece at its own face (border 3 × 6, not 12 × 24)', () => {
    const face = orderFaceArea(layout, field, 15);
    const want = (lines[0].order * 24 * IN * 12 * IN + lines[1].order * 6 * IN * 3 * IN) / (lines[0].order + lines[1].order);
    expect(face).toBeCloseTo(want, 3);
    const plain = lay({ width: 8 * FT, height: 10 * FT }, field);
    expect(orderFaceArea(plain, field, 15)).toBeCloseTo(24 * IN * 12 * IN, 3);
  });

  it("the products' areas add up to the floor's", () => {
    const sum = lines.reduce((a, l) => a + l.areaMm2, 0);
    expect(sum).toBeCloseTo(8 * FT * 10 * FT, -2);
  });

  it('a rug takes its pattern overage; no regions is one line, as before', () => {
    const rugRoom: Room = {
      width: 8 * FT,
      height: 10 * FT,
      mix: { inlay: { x: 2 * FT, y: 3 * FT, width: 4 * FT, height: 4 * FT, tile: { width: 4 * IN, height: 4 * IN, pattern: 'hexagon' }, alignment: 'center-tile' } },
    };
    const l = productLines(lay(rugRoom, field), field, 15);
    expect(l.map((x) => [x.id, x.pct])).toEqual([
      ['field', 15],
      ['inlay', 15],
    ]);
    const plain = lay({ width: 8 * FT, height: 10 * FT }, field);
    const one = productLines(plain, field, 15);
    expect(one).toHaveLength(1);
    expect(one[0].areaMm2).toBe(plain.roomArea);
    expect(one[0].order).toBe(layoutOrder(plain, 15));
  });
});

describe('lineNames and multi-size orders', () => {
  it('names hands, sizes and colours', () => {
    expect(lineNames({ width: 600, height: 150, pattern: 'chevron' })).toEqual(['Left', 'Right']);
    expect(lineNames({ width: 200, height: 200, pattern: 'checkerboard' })).toEqual(['Light', 'Dark']);
    expect(lineNames({ width: 200, height: 200, pattern: 'versailles' })).toHaveLength(4);
    expect(lineNames({ width: 300, height: 600, pattern: 'grid' })).toEqual([]);
  });

  it('a chevron floor orders each hand on its own', () => {
    const t: TileConfig = { width: 24 * IN, height: 6 * IN, grout: 3, pattern: 'chevron', angle: 45 };
    const l = lay({ width: 8 * FT, height: 10 * FT }, t);
    const orders = colourOrders(l, 15);
    expect(orders).toHaveLength(2);
    expect(orders[0] + orders[1]).toBeGreaterThanOrEqual(orderQuantity(l.fullTileCount + l.cutTileCount, 15));
  });

  it('a Versailles order is priced by the area of each size', () => {
    const t: TileConfig = { width: 200, height: 200, grout: 0, pattern: 'versailles' };
    // 1 small (200), 1 small × 2 (400 × 200)…: sizes kU − g by lU − g
    const area = ordersArea(t, [2, 2, 1, 1]);
    expect(area).toBe(2 * 200 * 200 + 2 * 400 * 200 + 400 * 400 + 400 * 600);
    const line = tileLine({ id: 's', tile: t, product: '200x200', orders: [2, 2, 1, 1], boxes: null, perBox: null }, { tile: { '200x200': { amount: 1000, per: 'area' } } } as never, 'm2');
    expect(line.qty).toBeCloseTo(area / 1e6, 2);
  });
});

describe('proposal capture (AC-4.4)', () => {
  const layout = lay(bathroom, field);
  const state: CaptureState = {
    plan: null,
    derived: null,
    layout,
    tileConfig: field,
    roomLayouts: {},
    wallRuns: [],
    runLayouts: {},
    boxSizes: {},
    finishes: EMPTY_FINISHES,
  };

  it('one surface per product, areas adding up to the floor', () => {
    const { surfaces } = captureSurfaces(state, EMPTY_ORDER);
    expect(surfaces.map((s) => s.id)).toEqual(['room', 'room:border']);
    for (const s of surfaces) expect(SurfaceSchema.safeParse(s).success).toBe(true);
    const sum = surfaces.reduce((a, s) => a + s.areaMm2, 0);
    expect(Math.abs(sum - 8 * FT * 10 * FT)).toBeLessThan(2);
    expect(surfaces.reduce((a, s) => a + s.orders.reduce((b, n) => b + n, 0), 0)).toBe(layoutOrder(layout, 15));
  });

  it('adding a border does not read as a moved wall', () => {
    const plain = { ...state, layout: lay({ width: 8 * FT, height: 10 * FT }, field) };
    const a = geometrySig(captureSurfaces(plain, EMPTY_ORDER).surfaces);
    const b = geometrySig(captureSurfaces(state, EMPTY_ORDER).surfaces);
    expect(b).toBe(a);
  });
});

// 017 AC-6.1 — saved with the project; an old project opens unchanged.
import { mixPayload, parseMix } from '../src/utils/mix';

describe('mix payload', () => {
  const border = { width: 152.4, height: 76.2, rows: 1, corners: 'mitre' as const, inset: 0 };
  const inlay = {
    x: 600,
    y: 900,
    width: 1200,
    height: 1200,
    tile: { width: 100, height: 100, pattern: 'hexagon' as const },
    alignment: 'center-tile' as const,
    frame: { width: 150, height: 50, rows: 2, corners: 'butt' as const },
  };

  it('round-trips the border, rug, angle and shuffle', () => {
    const p = mixPayload({ angle: 30, seed: 7 }, { border, inlay });
    expect(parseMix(JSON.parse(JSON.stringify(p)))).toEqual({ angle: 30, seed: 7, border, inlay });
  });

  it('is null for a room with none of them, and an old project has none', () => {
    expect(mixPayload({}, null)).toBeNull();
    expect(parseMix(undefined)).toBeNull();
    expect(parseMix(null)).toBeNull();
  });

  it('drops what does not check out', () => {
    expect(parseMix({ border: { ...border, rows: 9 } })).toBeNull();
    expect(parseMix({ inlay: { ...inlay, tile: { width: 100, height: 100, pattern: 'zigzag' } } })).toBeNull();
    expect(parseMix({ angle: 5, border })).toEqual({ border });
    expect(parseMix({ inlay: { ...inlay, frame: { width: -1 } } })?.inlay?.frame).toBeUndefined();
  });
});
