import { beforeEach, describe, expect, it } from 'vitest';
import { FT, IN, layAll, reset, s, store } from './helpers037';
import { twoRooms } from './helpers041';
import { jobNow } from '../src/ai/job';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { parseFile, toFile } from '../src/offline/projectFile';
import { nextGesture } from '../src/store/history';
import { useOrderStore } from '../src/store/orderStore';

// Wave 10 — stairs, a sloped wall, a capped half wall and a heated floor in one job, against sums taken by hand.
const tile = { width: 24 * IN, height: 12 * IN, grout: IN / 8, pattern: 'grid' as const };
const box = (kind: 'tub' | 'vanity', x: number, y: number, width: number, height: number) => ({ kind, x: x * IN, y: y * IN, width: width * IN, height: height * IN });
const run = { alignment: 'center-tile' as const, weights: { alpha: 0.7, beta: 0.3 }, tileConfig: tile };
const stairs = () => s().stairs[0].id;

/** A bathroom 8 × 10 ft, heated; walls 10 ft (8 ft down to 4) and 6 × 8 ft; a half wall 5 × 3.5 ft with a 5 in cap; 13 risers 3 ft wide. */
const steps = [
  () => s().setHeat({ on: true, system: 'cable-warmup', keepOuts: [box('tub', 0, 0, 60, 30), box('vanity', 48, 99, 48, 21)] }),
  () => {
    s().addStair();
    s().setStair(stairs(), { thickness: 10 });
  },
];
const walls = () =>
  store.setState({
    wallRuns: [
      { id: 'attic', name: 'Attic', ...run, panels: [{ id: 'a', width: 10 * FT, height: 8 * FT, features: [], corner: 'inside', top: { kind: 'slope', low: 'right', to: 4 * FT } }, { id: 'b', width: 6 * FT, height: 8 * FT, features: [] }] },
      { id: 'half', name: 'Half wall', ...run, panels: [{ id: 'c', width: 5 * FT, height: 3.5 * FT, features: [], cap: { on: true, depth: 5 * IN, against: { left: true } } }] },
    ],
  });
const all = () => {
  walls();
  steps.forEach((f) => f());
  useOrderStore.getState().setFloor(true);
  layAll();
};
const tick = (rooms: string[]) => {
  const places = [...rooms, 'attic', 'half', stairs()];
  const set = useOrderStore.getState().setSetting;
  set('board', { places, sheet: 'small' });
  set('membrane', { places, kind: 'sheet' });
  set('primer', { places });
  set('spacers', {});
  set('clips', {});
  set('sealant', { places });
  set('trim', { stock: 'short' });
};
const mats = () => jobNow().materials.map((m) => [m.name, m.qty, m.unit, m.need, m.how]);
const need = (name: string) => jobNow().materials.find((m) => m.name.startsWith(name))!;
const areas = () => captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces.map((x) => [x.kind, Number((x.areaMm2 / FT / FT).toFixed(1))]);
const single = () => {
  store.setState({ room: { width: 8 * FT, height: 10 * FT }, alignment: 'center-tile', tileConfig: tile });
  all();
  tick(['room']);
};

describe('stairs, a sloped wall, a cap and a heated floor in one job', () => {
  beforeEach(reset);

  it('comes to what a hand sum does, each once', () => {
    single();
    // 80; 60 + 48; 17.5 + 2.1; 33; 23.1 sq ft.
    expect(areas()).toEqual([['floor', 80], ['wall', 108], ['wall', 19.6], ['floor', 33], ['wall', 23.1]]);
    // Boards of 15 sq ft: (80 + 33) and (108 + 19.6 + 23.1), 10 % more.
    expect([need('Backer board — floors').qty, need('Backer board — walls').qty]).toEqual([9, 12]);
    // 263.7 sq ft, 10 % and the laps.
    expect(need('Waterproofing — sheet').need).toBe('305.6 ft²');
    // Floor 36; attic 4 + 16; half wall 5 and the cap's end 0.4; stairs 13 × 3 at the feet, 12 × 11 in and 13 × 7.1 in on both sides.
    expect(need('Sealant').need).toBe('137.8 ft of joint');
    // Attic √116 + 6 + a 4 ft step; half wall 5; its cap 5 and an end; 13 step fronts.
    expect(need('Edge trim').need).toBe('70.2 ft');
    // 54.6 sq ft can be heated; the membrane is the floor's 80 and 10 %, not the stairs'.
    expect([need('Heating cable').need, need('Uncoupling membrane').need]).toEqual(['50.0 ft² of heated floor', '88.0 ft² in all']);
  });

  it.each(['a single room', 'a floor plan'])('%s: through a file and back, the same', async (kind) => {
    if (kind === 'a single room') single();
    else {
      twoRooms();
      all();
      tick(s().plan!.rooms.map((r) => r.id));
    }
    const payload = structuredClone(projectPayload());
    const was = [mats(), areas()];
    expect(was[0].some((m) => String(m[0]).startsWith('Heating cable'))).toBe(true);
    const file = await parseFile(toFile(projectPayload()));
    expect(file.ok).toBe(true);
    reset();
    expect(applyProject((file as unknown as { payload: never }).payload)).toEqual({ ok: true });
    layAll();
    expect(JSON.parse(JSON.stringify(projectPayload()))).toEqual(JSON.parse(JSON.stringify(payload)));
    expect([mats(), areas()]).toEqual(was);
  });

  it('undo takes the stairs off, then the heating, and redo puts them back', () => {
    store.setState({ room: { width: 8 * FT, height: 10 * FT }, tileConfig: tile });
    nextGesture();
    steps[0]();
    nextGesture();
    s().addStair();
    const state = () => [Boolean(s().room.heat?.on), s().stairs.length];
    expect(state()).toEqual([true, 1]);
    s().undoShape();
    expect(state()).toEqual([true, 0]);
    s().undoShape();
    expect(state()).toEqual([false, 0]);
    s().redoShape();
    s().redoShape();
    expect(state()).toEqual([true, 1]);
  });
});
