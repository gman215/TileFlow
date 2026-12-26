import { beforeEach, describe, expect, it } from 'vitest';
import { runToolCall } from '../src/ai/tools';
import { selectSurface } from '../src/store/tileTarget';
import { stairLayout } from '../src/store/stairs';
import { jobSections } from '../src/components/Job/useJobData';
import { stairJob } from '../src/components/Stairs/stairJob';
import { stairHeadline, stairRows, stairWaste, topText } from '../src/utils/stairText';
import { offcutText } from '../src/components/Stairs/stairOrders';
import { IN, reset, s } from './helpers041';

beforeEach(reset);
const mosaic = { width: 2 * IN, height: 2 * IN, grout: IN / 8, pattern: 'grid' as const };
const make = (patch = {}) => {
  s().addStair();
  s().setStair(s().stairs[0].id, { thickness: 10, ...patch });
  return s().stairs[0];
};
const job = (boxes: Record<string, number> = {}) => stairJob(s().stairs[0], stairLayout(s().stairs[0]), 'imperial', boxes, 10);

describe('Job mode', () => {
  it('two cuts: 24 tread pieces and 26 riser pieces, one step drawn', () => {
    make();
    const j = job({ '304.8x609.6': 8 });
    expect(j.rows.map((r) => [r.id, r.count, r.steps, r.pieces.length, r.walls])).toEqual([
      ['A', 24, 12, 2, 'Tread, 2 on each of 12'],
      ['B', 26, 13, 2, 'Riser, 2 on each of 13'],
    ]);
    expect([j.order.order, j.order.placed.all, j.order.box?.boxes, j.regions.length]).toEqual([55, 50, 7, 0]);
    expect(jobSections(j).map((x) => x.name)).toEqual(['']);
  });
  it('a riser tile of its own is ticked apart', () => {
    make({ riserTile: mosaic });
    const j = job();
    expect(jobSections(j).map((x) => [x.name, x.rows.map((r) => r.walls!.split(',')[0])])).toEqual([['Treads', ['Tread']], ['Risers', j.regions[0].rows.map(() => 'Riser')]]);
    // 27 of the tread tile, and 884 mosaics + 10 % = 973.
    expect([j.order.order, j.order.regions[0].order, j.order.box]).toEqual([1000, 973, null]);
  });
});

describe('in words', () => {
  const rows = () => stairRows(s().stairs[0], stairLayout(s().stairs[0]), 'imperial');
  it('the check: good as made; thin sides and an uneven step are said', () => {
    make();
    // 50 tiles of 2 ft² = 100; 33 ft² less joints and 23.1 of risers are laid: 44 % is offcut.
    expect(stairWaste(s().stairs[0], stairLayout(s().stairs[0]))).toBeGreaterThan(40);
    expect(rows().find((r) => r.id === 'side')).toMatchObject({ tone: 'good', text: 'Side cuts 17 15/16 in' });
    expect(rows().find((r) => r.id === 'line')!.tone).toBe('good');
    expect(stairHeadline(rows()).text).toBe('Good to go');
    make({});
    s().setStair(s().stairs[0].id, { align: 'tile', firstRise: 8.5 * IN });
    expect(rows().find((r) => r.id === 'side')!.text).toMatch(/^Thin side cuts, 5 7\/8 in/);
    expect(rows().find((r) => r.id === 'note')!.text).toMatch(/1 in higher/);
    expect(rows().map((r) => r.text).join(' ')).not.toMatch(/code|allowed|compl/i);
  });
  it('risers and treads are told apart', () => {
    const f = make();
    expect(topText(f, stairLayout(f))).toMatch(/one tread fewer than risers: 13 risers, 12 treads/);
    s().setStair(f.id, { top: 'tread' });
    expect(topText(s().stairs[0], stairLayout(s().stairs[0]))).toMatch(/13 of each/);
  });
  it('offcuts are explained only where they are used', () => {
    make();
    expect(offcutText(stairLayout(s().stairs[0]))).toBeNull();
    s().setTileSizeMM(12 * IN, 24 * IN);
    expect(offcutText(stairLayout(s().stairs[0]))).toMatch(/36 cut pieces on the treads come out of 18 tiles/);
  });
});

it('no control of the floor is reached with a flight open, the assistant’s either', () => {
  make();
  const was = { room: s().room, tile: s().tileConfig };
  expect(runToolCall({ id: 'c1', name: 'set_tile_size', arguments: { width_mm: 300, height_mm: 300 } } as never).result).toEqual({ ok: false, reason: 'stairs_open' });
  expect({ room: s().room, tile: s().tileConfig }).toEqual(was);
  expect(selectSurface(s())).toBe('floor');
  s().setStair(s().stairs[0].id, { riserTile: mosaic });
  s().setStairPart('riser');
  expect(selectSurface(s())).toBe('wall');
});
