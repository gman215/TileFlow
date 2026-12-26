import { beforeEach, describe, expect, it } from 'vitest';
import { FT, IN, layAll, reset, s, store } from './helpers037';
import { twoRooms } from './helpers041';
import { jobNow } from '../src/ai/job';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { BriefIn, EstimateIn } from '../../api/_lib/schemas';
import { ProposalSnapshotSchema } from '../../server/src/proposalSchemas';
import { buildBriefRequest, buildEstimateRequest } from '../src/api/ai';
import { buildSnapshot, geometrySig } from '../src/components/Proposal/capture';
import { EMPTY_BUSINESS, EMPTY_DRAFT } from '../src/components/Proposal/types';
import { defaultPlanShower } from '../src/store/planFeatures';
import { floorLeftOut } from '../src/store/floorCount';
import { heatedRooms } from '../src/utils/heat';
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

  it('a heated floor of the size the app opens with is counted beside stairs or walls, unasked, in either order', () => {
    const add = [() => s().addStair(), () => s().addRun('shower')];
    for (const f of add) {
      for (const order of [[f, () => steps[0]()], [() => steps[0](), f]]) {
        reset();
        order.forEach((g) => g());
        layAll();
        expect(floorLeftOut(s(), useOrderStore.getState().floor)).toBe(false);
        expect(captureStateNow().floorOff).toBeFalsy();
        expect(need('Heating cable').qty).toBe(1);
      }
      reset();
      f();
      layAll();
      expect(floorLeftOut(s(), useOrderStore.getState().floor)).toBe(true);
    }
  });

  it('a single room turned into a floor plan keeps all of it, and its amounts', () => {
    single();
    const was = areas().map((x) => x[1]).slice(1);
    const heating = () => mats().filter((m) => /Heating cable|thermostat|Uncoupling/.test(String(m[0]))).map((m) => m.slice(0, 4));
    const before = heating();
    expect(before).toHaveLength(3);
    s().setView('floor');
    s().convertToPlan();
    layAll();
    expect(areas().map((x) => x[1]).slice(1)).toEqual(was);
    expect([s().stairs.length, s().wallRuns[0].panels[0].top?.kind, s().wallRuns[1].panels[0].cap?.on]).toEqual([1, 'slope', true]);
    expect(heating()).toEqual(before);
  });

  it('is a proposal and AI requests that their schemas take', () => {
    single();
    const { surfaces } = captureSurfaces(captureStateNow(), useOrderStore.getState());
    const sig = geometrySig(surfaces);
    const draft = { ...EMPTY_DRAFT, options: [{ id: 'o1', name: 'A', note: '', capturedAt: '', geometrySig: sig, surfaces, pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: null } }] };
    const snap = ProposalSnapshotSchema.safeParse(JSON.parse(JSON.stringify(buildSnapshot(draft, EMPTY_BUSINESS, { projectName: 'P', system: 'imperial', geometry: sig }))));
    expect(snap.success ? null : snap.error.issues).toBeNull();
    const json = (v: unknown) => JSON.parse(JSON.stringify(v));
    const est = EstimateIn.safeParse(json(buildEstimateRequest({ tile: 4, tileUnit: 'tile', adhesive: 0.6, grout: 2, labour: 55 }, '$')));
    expect(est.success ? null : est.error.issues).toBeNull();
    for (const id of [undefined, 'attic', 'half', stairs()]) {
      const r = buildBriefRequest(id);
      const brief = BriefIn.safeParse(json(r));
      expect(brief.success ? null : [id, brief.error.issues]).toBeNull();
    }
  });
});

describe('heating in a floor plan with linked walls', () => {
  // Room 2 is 79 × 115 in, and its floor runs 2.5 in into a doorway 38 in wide (34 in of that is clear of the sides).
  const [DOOR, CLEAR] = [38 * 2.5, 34 * 2.5];
  const room = () => s().plan!.rooms[1];
  const edges = () => [...new Set(s().derived!.rooms.get(room().id)!.edgeWalls)].filter(Boolean) as string[];
  const heat = (id = room().id) => heatedRooms(captureStateNow()).find((r) => r.id === id)!;
  const inches = (mm2: number) => mm2 / IN / IN;
  beforeEach(() => {
    reset();
    s().loadTemplate('two-rooms');
    s().leavePatternGroup(room().id);
    s().setActiveRoom(room().id);
  });

  it('a bench comes off the zone and the membrane; a sloped wall changes neither', () => {
    s().setHeat({ on: true, system: 'cable-warmup' });
    layAll();
    expect(inches(heat().plan.zone.areaMm2)).toBeCloseTo(75 * 111 + CLEAR, 1);
    const w = edges();
    const long = w.find((id) => {
      const x = s().plan!.walls.find((y) => y.id === id)!;
      const at = (n: string) => s().plan!.nodes.find((y) => y.id === n)!.position;
      return Math.abs(at(x.a).x - at(x.b).x) > Math.abs(at(x.a).y - at(x.b).y) && !s().plan!.openings.some((o) => o.wallId === id);
    })!;
    const i = w.indexOf(long);
    expect(s().addRunFromPlan(room().id, [w[i], w[(i + 1) % 4]])).toBe(true);
    const run = s().wallRuns.at(-1)!;
    s().setBench(run.id, run.panels[0].id, { on: true });
    const bench = s().wallRuns.at(-1)!.panels[0].bench!;
    layAll();
    const width = run.panels[0].width / IN, depth = bench.depth / IN;
    expect(width).toBeGreaterThanOrEqual(79); // a wall is 1/4 in longer than the floor at each end
    expect(depth).toBe(15);
    // The floor stops 1/4 in from the walls the bench is on, so it hides 14 3/4 in. 2 in clear all round: 75 × (115 − 14.75 − 4).
    expect(inches(heat().plan.zone.areaMm2)).toBeCloseTo(75 * 96.25 + CLEAR, 1);
    expect(inches(heat().plan.zone.floorMm2)).toBeCloseTo(79 * 100.25 + DOOR, 1);
    const before = JSON.stringify(heat().plan.zone);
    s().updatePanel(run.id, run.panels[1].id, { top: { kind: 'slope', low: 'right', to: 48 * IN } });
    layAll();
    expect(s().wallRuns.at(-1)!.panels[1].top?.kind).toBe('slope');
    expect(JSON.stringify(heat().plan.zone)).toBe(before);
  });

  it('a shower’s floor is left out until it is ticked, with all it would buy; its curb comes off the room beside it', () => {
    const next = s().plan!.rooms[0].id;
    for (const id of [next, room().id]) {
      s().setActiveRoom(id);
      s().setHeat({ on: true, system: 'cable-warmup' });
    }
    layAll();
    const beside = heat(next).plan.zone.areaMm2;
    s().setShower(defaultPlanShower(s().plan!, s().derived!.rooms.get(room().id)!, s().room, s().roomOrigins[room().id], 'imperial'));
    layAll();
    expect(heat().plan.picks).toEqual([]);
    const lines = () => jobNow().materials.filter((m) => m.item === 'heating');
    expect(lines().every((m) => !m.how?.includes(room().name))).toBe(true);
    const off = need('Uncoupling membrane').need;
    s().setCurbTile({ on: true });
    layAll();
    expect(heat(next).plan.zone.areaMm2).toBeLessThan(beside);
    s().setHeat({ shower: true });
    layAll();
    expect(heat().plan.picks.length).toBeGreaterThan(0);
    expect(need('Uncoupling membrane').need).not.toBe(off);
  });
});
