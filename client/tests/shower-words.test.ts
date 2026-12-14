import { expect, it } from 'vitest';
import { movementJoints, showerSlope, tileSuitability, DEFAULT_SHOWER_SLOPE, type Room } from '@tileflow/geometry';
import { followSize, flagText, jointsNote, lengthText, mortarText, riseText, showerCheckRows, showerOrderText, slopeText, suitabilityText, wallName } from '../src/utils/shower';

// 016 — the shower's figures in words; every number from the engine.
const IN = 25.4;
const room: Room = {
  width: 60 * IN,
  height: 36 * IN,
  shower: { drain: { kind: 'centre', at: { x: 30 * IN, y: 18 * IN }, size: 4 * IN }, slope: DEFAULT_SHOWER_SLOPE, curb: { wall: 2, height: 4 * IN } },
};
const slope = showerSlope(room)!;

it('heights, lengths and slopes read as an installer says them', () => {
  expect(riseText(slope.rise, 'imperial')).toBe('5/8 in');
  expect(riseText(slope.rise, 'metric')).toBe('16 mm');
  expect(slopeText(DEFAULT_SHOWER_SLOPE, 'imperial')).toBe('1/4 in per ft');
  expect(slopeText(DEFAULT_SHOWER_SLOPE, 'metric')).toBe('2.1 %');
  expect(lengthText(30 * 12 * IN + 6 * IN, 'imperial')).toBe('30 ft 6 in');
  expect(lengthText(12 * 12 * IN, 'imperial')).toBe('12 ft');
  expect(wallName(2, true)).toBe('the bottom wall');
  expect(wallName(4, false)).toBe('wall W5');
});

it('the tile: a mosaic follows, 12 × 24 is large format', () => {
  const two = suitabilityText(tileSuitability(slope, { width: 2 * IN, height: 2 * IN, pattern: 'grid' }), 'imperial');
  expect(two.tone).toBe('good');
  expect(two.text).toMatch(/no cuts on the slope lines/);
  const big = suitabilityText(tileSuitability(slope, { width: 12 * IN, height: 24 * IN, pattern: 'grid' }), 'imperial');
  expect(big.tone).toBe('bad');
  expect(big.text).toMatch(/Large-format/);
  expect(big.text).toMatch(/a 2 × 2 in mosaic \(or smaller\) follows this slope uncut/);
  // At ½ in/ft a 2 × 2 is cut: the advice names the size that follows there, from the engine.
  const steep = showerSlope({ ...room, shower: { ...room.shower!, slope: 0.5 / 12 } })!;
  const at12 = tileSuitability(steep, { width: 12 * IN, height: 24 * IN, pattern: 'grid' });
  expect(followSize(at12.maxFollowing, 'imperial')).toBe('1 × 1 in');
  expect(tileSuitability(steep, { width: 1 * IN, height: 1 * IN, pattern: 'grid' }).fit).toBe('mosaic');
  expect(tileSuitability(steep, { width: 1.5 * IN, height: 1.5 * IN, pattern: 'grid' }).fit).toBe('cut');
});

it('flags and check rows', () => {
  expect(flagText({ kind: 'curb-low', aboveDrain: 1.5 * IN, min: 2 * IN }, 'imperial', true)).toEqual({
    tone: 'bad',
    text: 'The curb top is only 1 1/2 in above the drain; codes want at least 2 in. Raise the curb.',
  });
  const rows = showerCheckRows(slope, tileSuitability(slope, { width: 4 * IN, height: 4 * IN, pattern: 'grid' }), { foldTiles: 30, drainTiles: 4 }, 'imperial', true);
  expect(rows.map((r) => r.id)).toEqual(['rise', 'curb', 'tile', 'cuts']);
  expect(rows[0].text).toBe('Floor rises 5/8 in from the drain to the walls, at 1/4 in per ft to 7/16 in per ft');
  expect(rows[1].text).toBe('Curb top 4 5/8 in above the drain');
  expect(rows[3].text).toBe('Shower cuts: 30 cut along the slope lines, 4 round the drain — lettered in the cut list');
});

it('mortar in bags, and the joints note', () => {
  const m = mortarText(slope.volume, 'imperial');
  expect(m.bags).toBe(Math.ceil(slope.volume / (0.5 * 304.8 ** 3)));
  expect(m.text).toMatch(/ft³ of deck mud — about \d+ × 60 lb bags?/);
  const big: Room = { width: 30 * 304.8, height: 12 * 304.8 };
  const note = jointsNote(movementJoints(big, null, { width: 304.8, height: 304.8, grout: 3, pattern: 'grid' }, 'interior'), 'imperial');
  expect(note).toMatch(/^Interior: EJ171 field joints every 20–25 ft each way — here 2 × 1 bays, about 15 ft × 12 ft/);
  const none = jointsNote(movementJoints(room, null, { width: 304.8, height: 304.8, grout: 3, pattern: 'grid' }, 'wet'), 'imperial');
  expect(none).toMatch(/none are needed/);
});

it('what a shower adds to the order', () => {
  const t = showerOrderText(slope, null, 'imperial');
  expect(t).toMatch(/^1 centre drain · \d+ × 60 lb deck mud$/);
});
