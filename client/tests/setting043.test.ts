import { describe, expect, it } from 'vitest';
import { layoutRun, mirrorTop, runPlace, DEFAULT_OPTIMIZATION_CONFIG as C, groutNeeds, thinsetNeeds, type MaterialSurface, type WallPanel, type WallRun, type WallTop } from '@tileflow/geometry';
import { runEdges } from '../src/components/Proposal/capture';
import { captureOf } from './helpers038';
import { needsOf } from './helpers043';

// 043 — each row of the design's setting-materials table, for walls with a sloped top. By hand, in feet.
const IN = 25.4;
const FT = 12 * IN;
const FT2 = FT * FT;
const down: WallTop = { kind: 'slope', low: 'right', to: 4 * FT };
const wall = (id: string, width: number, height: number, top?: WallTop, more: Partial<WallPanel> = {}): WallPanel => ({ id, width: width * FT, height: height * FT, features: [], ...(top ? { top } : {}), ...more });
const run = (panels: WallPanel[], edit: Partial<WallRun> = {}): WallRun => ({ id: 'r', name: 'Attic', panels, tileConfig: { width: 24 * IN, height: 12 * IN, grout: IN / 8, pattern: 'grid' }, alignment: 'center-tile', weights: { alpha: 0.7, beta: 0.3 }, ...edit });
/** 10 ft wide, 8 ft down to 4 ft: 60 sq ft */
const lean = run([wall('a', 10, 8, down)]);
/** Then a level wall 6 ft wide and 8 ft high, round an inside corner: 48 sq ft */
const pair = (corner: 'inside' | 'outside' = 'inside') => run([wall('a', 10, 8, down, { corner }), wall('b', 6, 8)]);
const need = (r: WallRun, item: string, more = {}) => needsOf(r, 'imperial', more).find((n) => n.item === item);
const feet = (mm: number) => mm / FT;
const slant = Math.sqrt(10 ** 2 + 4 ** 2);

describe('setting materials under a sloped top', () => {
  it('board and its screws: the true area', () => {
    expect(need(lean, 'board')!.need / FT2).toBeCloseTo(60 * 1.1, 4);
    expect(need(pair(), 'board')!.need / FT2).toBeCloseTo(108 * 1.1, 4);
  });
  it('membrane, sheet and liquid: the true area, and corners at the height both walls have', () => {
    const sheet = need(pair(), 'membrane')!.need / need(lean, 'membrane')!.need;
    expect(sheet).toBeCloseTo(108 / 60, 6);
    // The corner is 4 ft, not 8; the feet are 16 ft.
    expect(feet(need(pair(), 'corner-tape')!.length!)).toBeCloseTo(4 + 16, 6);
    const liquid = need(pair(), 'membrane', { membrane: { places: ['r'], kind: 'liquid' } })!;
    expect(liquid.need).toBeCloseTo(108 / 40 + 20 / 80, 6);
  });
  it('primer: the true area', () => {
    expect(need(lean, 'primer')!.need).toBeCloseTo(60 / 150, 6);
  });
  it('spacers and clips: the tiles laid', () => {
    const t = layoutRun(lean, C).total;
    expect(need(lean, 'spacers')!.need).toBeCloseTo((t.fullTileCount + t.cutTileCount) * 1.1, 4);
    expect(need(lean, 'clips')!.need).toBeLessThan(need(run([wall('a', 10, 8)]), 'clips')!.need);
  });
  it('sealant: the corner at the height both walls have there; none at an outside corner', () => {
    expect(feet(need(pair(), 'sealant')!.length!)).toBeCloseTo(4 + 16, 6);
    expect(feet(need(pair('outside'), 'sealant')!.length!)).toBeCloseTo(16, 6);
    expect(runPlace(run([wall('a', 10, 8, mirrorTop(down, 0), { corner: 'inside' }), wall('b', 6, 7)]), layoutRun(pair(), C), null, null).corners / FT).toBeCloseTo(7, 6);
  });
  it('trim: the slant, the step at the shared edge, and an outside corner to the lower height there', () => {
    expect(feet(runEdges(lean).trimMm)).toBeCloseTo(slant, 2);
    // The level wall stands 4 ft over the low end.
    expect(feet(runEdges(pair()).trimMm)).toBeCloseTo(slant + 6 + 4, 2);
    expect(feet(runEdges(pair('outside')).trimMm)).toBeCloseTo(slant + 6 + 4 + 4, 2);
    // High end to the level wall: no step, and 8 ft of corner.
    expect(feet(runEdges(run([wall('b', 6, 8, undefined, { corner: 'outside' }), wall('a', 10, 8, down)])).trimMm)).toBeCloseTo(slant + 6 + 8, 2);
    // A gable: both slopes.
    expect(feet(runEdges(run([wall('g', 12, 9, { kind: 'peak', left: 5 * FT, right: 7 * FT, at: 4 * FT })])).trimMm)).toBeCloseTo(Math.hypot(4, 4) + Math.hypot(8, 2), 2);
    expect(feet(need(pair(), 'trim')!.length!)).toBeCloseTo(slant + 10, 2);
  });
  it('thinset and grout: the true area', () => {
    const surface = (r: WallRun): MaterialSurface => {
      const s = captureOf(r, layoutRun(r, C))[0];
      return { name: s.name, areaMm2: s.areaMm2, tile: s.tile as MaterialSurface['tile'], product: '', groutColour: '' };
    };
    const [a, b] = [surface(lean), surface(run([wall('a', 10, 8)]))];
    expect(a.areaMm2 / FT2).toBeCloseTo(60, 4);
    expect(b.areaMm2 / FT2).toBeCloseTo(80, 4);
    const bags = (x: MaterialSurface) => thinsetNeeds([x], {})[0].bags;
    const kg = (x: MaterialSurface) => groutNeeds([x], {})[0].kg;
    expect(bags(a) / bags(b)).toBeCloseTo(60 / 80, 6);
    expect(kg(a) / kg(b)).toBeCloseTo(60 / 80, 6);
  });
});
