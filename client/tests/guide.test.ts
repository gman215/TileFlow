import { describe, it, expect } from 'vitest';
import { anchorIssue, evaluateSetOut, DEFAULT_OPTIMIZATION_CONFIG, type LayoutQuality, type Room, type TileConfig } from '@tileflow/geometry';
import { stepLine, stepDo, isStepLine, nextLabel, checkRows, checkHeadline, cardVerdict, formatCut, spotText, STEP_IDS } from '../src/utils/guide';
import { readGuide } from '../src/store/guideStore';
import {
  setOutVariants,
  allVariants,
  matchVariant,
  variantRoom,
  chooseFixes,
  turnedTile,
  cardText,
  wallAnchorPoint,
} from '../src/components/Guide/setout';

const IN = 25.4;
const KEYS = /\b(press|[RDCVWEFA]\b|Ctrl|Esc|Enter|Shift)/;

describe('steps and the hint line (023 R1, R2)', () => {
  it('every step line says which step, and the touch lines name no key', () => {
    for (const kind of ['room', 'plan', 'walls', 'stairs'] as const) {
      for (const step of STEP_IDS) {
        const desk = stepLine(step, kind, false);
        const touch = stepLine(step, kind, true);
        expect(desk.startsWith(`Step ${step} of 5 · `)).toBe(true);
        expect(isStepLine(touch)).toBe(true);
        expect(touch).not.toMatch(KEYS);
        expect(stepDo(step, kind, true)).not.toMatch(KEYS);
      }
    }
    expect(stepLine(2, 'room', false)).toBe('Step 2 of 5 · The space — type the room size · D draws a shape · C adds a cut-out');
    expect(isStepLine('Wall: click to start a wall')).toBe(false);
    expect(stepLine(2, 'room', false, true)).toBe('Step 2 of 5 · The space — drag a corner · C adds a cut-out · then Next');
    expect(stepLine(2, 'room', true, true)).not.toMatch(KEYS);
  });

  it('Next names the next step; the last has none', () => {
    expect(nextLabel(2, 'room')).toBe('Next: The tile');
    expect(nextLabel(1, 'walls')).toBe('Next: The walls');
    expect(nextLabel(5, 'room')).toBeNull();
  });

  it('a stored guide keeps only well-formed values', () => {
    expect(readGuide(null)).toEqual({ mode: 'guided', step: 1 });
    expect(readGuide('{"mode":"all","step":4}')).toEqual({ mode: 'all', step: 4 });
    expect(readGuide('{"mode":"x","step":9}')).toEqual({ mode: 'guided', step: 1 });
    expect(readGuide('nope')).toEqual({ mode: 'guided', step: 1 });
  });
});

const q = (over: Partial<LayoutQuality>): LayoutQuality => ({
  wastePct: 6,
  fullCount: 30,
  cutCount: 10,
  smallestCut: { mm: 5.5 * IN, at: { kind: 'wall', index: 3, side: 'left' } },
  thin: { count: 0, smallestMm: 0, at: [] },
  sides: { left: 5.5 * IN, right: 5.5 * IN, top: 3 * IN, bottom: 3 * IN },
  centred: { x: true, y: true },
  ...over,
});

describe('the check in words (023 R4)', () => {
  it('a good layout', () => {
    const rows = checkRows(q({}), 'imperial');
    expect(rows.map((r) => r.tone)).toEqual(['good', 'good', 'good', 'good']);
    expect(rows[1].text).toBe('Smallest cut 5 1/2 in, at the left wall — fine');
    expect(checkHeadline(q({}))).toEqual({ tone: 'good', text: 'Good to go' });
    expect(cardVerdict(q({}), 'imperial').text).toBe('Smallest cut 5 1/2 in — fine');
  });

  it('thin cuts: how many, how small, where — and the headline says so', () => {
    const thin = q({
      smallestCut: { mm: 1.75 * IN, at: { kind: 'wall', index: 3, side: 'left' } },
      thin: { count: 4, smallestMm: 1.75 * IN, at: [{ kind: 'wall', index: 3, side: 'left' }, { kind: 'cutout', index: 1 }] },
    });
    const rows = checkRows(thin, 'imperial', 1);
    expect(rows.find((r) => r.id === 'thin')!.text).toBe('4 thin cuts (under a third of a tile), as small as 1 3/4 in, at the left wall and cut-out 1');
    expect(checkHeadline(thin, 1).text).toBe('Worth a look: thin cuts at the left wall and cut-out 1');
    expect(cardVerdict(thin, 'imperial').text).toBe('Thin cuts (1 3/4 in) at the left wall');
  });

  it('off-centre and high waste', () => {
    const off = q({ sides: { left: 2 * IN, right: 9 * IN, top: null, bottom: null }, centred: { x: false, y: true }, wastePct: 24 });
    const rows = checkRows(off, 'imperial');
    expect(rows.find((r) => r.id === 'centred')!.text).toBe('Left wall 2 in, right wall 9 in — looks off-centre');
    expect(rows.find((r) => r.id === 'waste')!.tone).toBe('bad');
    expect(checkHeadline(off).text).toBe('Worth a look: the cuts don’t match at opposite walls');
  });

  it('metric lengths and spot names', () => {
    expect(formatCut(45, 'metric')).toMatch(/^4\.5 cm$/);
    expect(spotText({ kind: 'wall', index: 4 })).toBe('wall W5');
    expect(spotText({ kind: 'cutout', index: 0 }, 1)).toBe('a free-standing wall');
  });
});

const tile: TileConfig = { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' };
const bath: Room = { width: 120 * IN, height: 144 * IN };
const L: Room = {
  width: 4000,
  height: 3000,
  shape: {
    boundary: { vertices: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 2000, y: 3000 }, { x: 2000, y: 1500 }, { x: 0, y: 1500 }] },
    holes: [
      { vertices: [{ x: 2600, y: 500 }, { x: 3400, y: 500 }, { x: 3400, y: 1300 }, { x: 2600, y: 1300 }] },
      { vertices: [{ x: 300, y: 300 }, { x: 500, y: 300 }, { x: 500, y: 500 }, { x: 300, y: 500 }] },
      { vertices: [{ x: 2500, y: 2000 }, { x: 3500, y: 2000 }, { x: 3500, y: 2800 }, { x: 2500, y: 2800 }] },
    ],
  },
};

describe('set-out cards (023 R3)', () => {
  it('a rectangle: the three centre cards and a card per wall, named by side', () => {
    const v = setOutVariants(bath, tile);
    expect(v.map((x) => x.id)).toEqual(['least', 'centre-tile', 'centre-joint', 'wall-0', 'wall-1', 'wall-2', 'wall-3']);
    expect(v.filter((x) => x.kind === 'wall').map((x) => x.wall!.side)).toEqual(['top', 'right', 'bottom', 'left']);
    expect(cardText(v[3]).label).toBe('Full tiles from the top wall');
  });

  it('wall anchors sit on the floor, half a joint in', () => {
    for (const v of setOutVariants(L, tile).filter((x) => x.kind === 'wall')) {
      const room = variantRoom(L, v.anchor);
      expect(anchorIssue(room.shape!)).toBeNull();
    }
    const p = wallAnchorPoint(L.shape!.boundary, 0, tile.grout)!;
    expect(p.x).toBeCloseTo(2000, 6);
    expect(p.y).toBeCloseTo(tile.grout / 2, 6);
  });

  it('an L: walls square to the axes, and the two biggest cut-outs (not islands)', () => {
    const v = setOutVariants(L, tile);
    expect(v.filter((x) => x.kind === 'wall')).toHaveLength(6);
    expect(v.filter((x) => x.kind === 'cutout').map((x) => x.hole)).toEqual([0, 2]);
    // In a plan the first hole is a free-standing wall: not a feature, and numbering skips it.
    const planCards = setOutVariants(L, tile, 1).filter((x) => x.kind === 'cutout');
    expect(planCards.map((x) => x.hole)).toEqual([1, 2]);
    expect(cardText(planCards[0], { islands: 1 }).label).toBe('Centred on cut-out 1');
  });

  it('a room turned to an angled reference wall offers no wall cards', () => {
    const angled: Room = {
      width: 3000,
      height: 3000,
      shape: { boundary: { vertices: [{ x: 0, y: 0 }, { x: 3000, y: 500 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }] }, holes: [], referenceWall: 0 },
    };
    expect(setOutVariants(angled, tile).some((x) => x.kind === 'wall')).toBe(false);
  });

  it('matching: the current settings mark one card; settings matching none add a "current" variant', () => {
    const v = setOutVariants(bath, tile);
    expect(matchVariant(v, 'center-grout', null)!.id).toBe('centre-joint');
    expect(matchVariant(v, 'center-grout', v[4].anchor)!.id).toBe('wall-1');
    const odd = { kind: 'point' as const, at: { x: 100, y: 100 } };
    expect(matchVariant(v, 'center-tile', odd)).toBeNull();
    const all = allVariants({ ...bath, anchor: odd }, tile, 'center-tile');
    expect(all.find((x) => x.id === 'current')!.anchor).toEqual(odd);
    expect(all.find((x) => x.id === 'turn')!.turned).toBe(true);
    expect(turnedTile({ ...tile, width: 300, height: 300 })).toBeNull();
  });
});

describe('fixes are chosen from engine results (023 R4)', () => {
  const room: Room = { width: 1000, height: 1000 };
  const t: TileConfig = { width: 300, height: 300, grout: 0, pattern: 'grid' };
  const lay = (variants: ReturnType<typeof setOutVariants>) =>
    new Map(variants.map((v) => [v.id, evaluateSetOut(v.id, variantRoom(room, v.anchor), t, DEFAULT_OPTIMIZATION_CONFIG, v.alignment)]));

  it('thin cuts under "Centred on the room" → a card the engine shows has none', () => {
    const variants = allVariants(room, t, 'center-tile');
    const options = lay(variants);
    expect(options.get('centre-tile')!.quality.thin.count).toBeGreaterThan(0);
    const fixes = chooseFixes('centre-tile', variants, options);
    const thin = fixes.find((f) => f.row === 'thin')!;
    expect(thin).toBeDefined();
    expect(thin.option.quality.thin.count).toBe(0);
  });

  it('a thin-cut fix that also saves waste is the only button; else the waste fix prefers no thin cuts', () => {
    const variants = setOutVariants(room, t);
    const mk = (id: string, waste: number, thin: number) => [
      id,
      { id, wastePct: waste, fullCount: 1, cutCount: 1, preview: null, quality: { wastePct: waste, fullCount: 1, cutCount: 1, smallestCut: { mm: 50, at: { kind: 'wall' as const, index: 0 } }, thin: { count: thin, smallestMm: 50, at: [] }, sides: null, centred: null } },
    ] as const;
    const options = new Map([mk('least', 24, 2), mk('centre-tile', 18, 0), mk('centre-joint', 12, 2)].map(([k, v]) => [k, v]));
    const fixes = chooseFixes('least', variants.filter((v) => options.has(v.id)), options);
    expect(fixes.map((f) => [f.row, f.variant.id])).toEqual([['thin', 'centre-tile']]);
    const noThinFix = new Map([mk('least', 24, 2), mk('centre-tile', 18, 1), mk('centre-joint', 12, 2)].map(([k, v]) => [k, v]));
    expect(chooseFixes('least', variants.filter((v) => noThinFix.has(v.id)), noThinFix).map((f) => [f.row, f.variant.id])).toEqual([['waste', 'centre-tile']]);
  });

  it('nothing better → no fix', () => {
    const variants = setOutVariants(room, t).filter((v) => v.id === 'centre-tile' || v.id === 'centre-joint');
    const options = lay(variants);
    // Make the only alternative worse on every count.
    const worse = { ...options.get('centre-joint')!, wastePct: 99, quality: { ...options.get('centre-tile')!.quality, thin: { count: 99, smallestMm: 1, at: [] }, centred: { x: false, y: false } } };
    options.set('centre-joint', worse);
    expect(chooseFixes('centre-tile', variants, options)).toEqual([]);
  });
});
