import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { curbBehindBenches, curbLine, shapeArea, type Polygon } from '@tileflow/geometry';
import { importFile, toFile } from '../src/offline/projectFile';
import { projectPayload } from '../src/hooks/useProjectActions';
import { setOutVariants } from '../src/components/Guide/setout';
import { benchWalls, defaultPlanShower } from '../src/store/planFeatures';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { IN } from './helpers038';
import { layFloor } from './helpers039';

// 039 — the floor under a bench: off where the wall is linked to the plan, and nowhere else.

const initial = store.getState();
beforeEach(() => store.setState(initial, true));
afterEach(() => store.setState(initial, true));
const s = () => store.getState();
const area = () => shapeArea(layoutRoom(s()).shape!);
const run = () => s().wallRuns[0];
const benches = (i = 0): Polygon[] => s().derived!.rooms.get(s().plan!.rooms[i].id)!.benches ?? [];
const file = (text: string) => ({ size: text.length, text: async () => text }) as File;
const D = 15 * IN;

/** Two rooms; the first one's walls as a linked run. */
function linked() {
  s().setRoomWidthMM(1500);
  s().setRoomHeightMM(900);
  s().convertToPlan();
  s().addRoomRect({ x: 5000, y: 0 }, { x: 7000, y: 2000 });
  s().setActiveRoom(s().plan!.rooms[0].id);
  const { plan, derived } = s();
  const walls = [...new Set(derived!.rooms.get(plan!.rooms[0].id)!.edgeWalls)] as string[];
  // Any three that follow on.
  expect(walls).toHaveLength(4);
  const ok = walls.some((_, i) => s().addRunFromPlan(plan!.rooms[0].id, [0, 1, 2].map((k) => walls[(i + k) % 4])));
  expect(ok).toBe(true);
  s().setView('floor');
}
/** Panel index of the first wall as wide as asked. */
const panel = (w: number) => run().panels.find((p) => Math.abs(p.width - w) < 1)!.id;

describe('linked walls', () => {
  it('a full-width bench takes its footprint off that room, once, and off no other', () => {
    linked();
    const before = area();
    const other = JSON.stringify(s().derived!.rooms.get(s().plan!.rooms[1].id));
    const origin = JSON.stringify(s().roomOrigins);
    s().setBench(run().id, panel(1500), { on: true, depth: D });
    expect(before - area()).toBeCloseTo(1500 * D, 0);
    expect(benches()).toHaveLength(1);
    expect(JSON.stringify(s().derived!.rooms.get(s().plan!.rooms[1].id))).toBe(other);
    expect(JSON.stringify(s().roomOrigins)).toBe(origin);
    const l = layFloor();
    expect(l.roomArea).toBeCloseTo(before - 1500 * D, 0);
    // Nothing of the floor is laid under it.
    const b = s().room.shape!.holes[0].vertices;
    const [x0, x1, y0, y1] = [Math.min(...b.map((v) => v.x)), Math.max(...b.map((v) => v.x)), Math.min(...b.map((v) => v.y)), Math.max(...b.map((v) => v.y))];
    for (const t of l.tiles) for (const p of t.pieces) {
      const c = p.vertices.reduce((a, v) => ({ x: a.x + v.x / p.vertices.length, y: a.y + v.y / p.vertices.length }), { x: 0, y: 0 });
      expect(c.x > x0 && c.x < x1 && c.y > y0 && c.y < y1).toBe(false);
    }
  });

  it('follows every edit, undo and redo, the wall, and goes with the bench, the run and the plan', () => {
    linked();
    const before = area();
    const id = run().id;
    const p = panel(1500);
    s().setBench(id, p, { on: true, depth: D });
    s().setBench(id, p, { width: 600, side: 'right' });
    expect(before - area()).toBeCloseTo(600 * D, 0);
    s().undoShape();
    expect(before - area()).toBeCloseTo(1500 * D, 0);
    s().redoShape();
    expect(before - area()).toBeCloseTo(600 * D, 0);
    s().setBench(id, p, { on: false });
    expect(area()).toBeCloseTo(before, 6);
    expect('benches' in s().derived!.rooms.get(s().plan!.rooms[0].id)!).toBe(false);
    s().undoShape();
    // The plan edited: still there, on the floor as it is now.
    s().setRoomExpansionGap(s().activeRoomId!, 6);
    expect(benches()).toHaveLength(1);
    s().deleteRun(id);
    expect(benches()).toEqual([]);
    s().undoShape();
    expect(benches()).toHaveLength(1);
  });

  it('clear of a cut-out it runs into, whose number and anchor stay its own', () => {
    linked();
    s().setBench(run().id, panel(1500), { on: true, depth: D });
    const b = benches()[0].vertices;
    const at = { x: Math.min(...b.map((v) => v.x)), y: Math.min(...b.map((v) => v.y)) };
    const o = s().roomOrigins[s().activeRoomId!];
    const square = (x: number, y: number, n: number): Polygon => ({ vertices: [{ x, y }, { x: x + n, y }, { x: x + n, y: y + n }, { x, y: y + n }] });
    // Wholly inside the footprint: cut round, not counted twice.
    const plan = s().plan!;
    const total = (holes: Polygon[]) => {
      store.setState({ plan: { ...plan, rooms: plan.rooms.map((r, i) => (i ? r : { ...r, holes })) } });
      s().setRoomExpansionGap(s().activeRoomId!, 0);
      return area();
    };
    const with0 = total([]);
    expect(total([square(at.x + 500, at.y + 100, 100)])).toBeCloseTo(with0, 0);
    expect(benches().length).toBeGreaterThan(1);
    expect(s().room.shape!.holes).toHaveLength(1 + benches().length);
    s().setLayoutAnchor({ kind: 'hole-centre', hole: 0 });
    expect(s().plan!.rooms[0].anchor).toMatchObject({ kind: 'hole-centre', hole: 0 });
    // A bench is no cut-out: it cannot be anchored on, and has no card.
    s().setLayoutAnchor({ kind: 'hole-centre', hole: 1 });
    expect(s().plan!.rooms[0].anchor).toMatchObject({ hole: 0 });
    expect(s().anchorNotice).toMatch(/bench/);
    expect(setOutVariants(s().room, s().tileConfig, 0, 1).filter((v) => v.kind === 'cutout')).toHaveLength(1);
    expect(o).toEqual(s().roomOrigins[s().activeRoomId!]);
  });

  it('is there again when the project is opened, and is not saved in the plan', async () => {
    linked();
    s().setBench(run().id, panel(1500), { on: true, depth: D });
    const was = area();
    const payload = JSON.parse(JSON.stringify(projectPayload()));
    expect(JSON.stringify(payload.plan)).not.toContain('bench');
    store.setState(initial, true);
    expect(await importFile(file(toFile(payload)))).toBe(true);
    expect(benches()).toHaveLength(1);
    expect(area()).toBeCloseTo(was, 6);
  });

  it('a floor that would be all bench is left whole', () => {
    linked();
    const before = area();
    s().setBench(run().id, panel(1500), { on: true, depth: 900 });
    expect(area()).toBeCloseTo(before, 6);
  });
});

describe('a curb and a bench in one room', () => {
  const fresh = (skip = true) => {
    const { plan, derived, activeRoomId, room, roomOrigins, wallRuns } = s();
    return defaultPlanShower(plan!, derived!.rooms.get(activeRoomId!)!, room, roomOrigins[activeRoomId!], 'metric', skip ? benchWalls(wallRuns, activeRoomId!) : undefined);
  };
  const against = () => {
    const l = layFloor();
    const o = s().roomOrigins[s().activeRoomId!];
    const { at } = l.curb!;
    return curbBehindBenches({ ...l.curb!, at: { ...at, a: { x: at.a.x + o.x, y: at.a.y + o.y } } }, benches());
  };

  it('a new curb does not go on the wall a bench stands against, and is where it was without one', () => {
    linked();
    const was = fresh().curb!.wall;
    expect(was).toBe(fresh(false).curb!.wall);
    // The bench on that very wall, where the run has it.
    const id = s().derived!.rooms.get(s().activeRoomId!)!.edgeWalls[was];
    const p = run().panels.find((x) => x.source?.wallId === id);
    expect(p).toBeDefined();
    s().setBench(run().id, p!.id, { on: true, depth: D });
    const now = fresh().curb!.wall;
    expect(s().derived!.rooms.get(s().activeRoomId!)!.edgeWalls[now]).not.toBe(id);
    s().setBench(run().id, p!.id, { on: false });
    expect(fresh().curb!.wall).toBe(was);
  });

  it('says how much of the inside face is behind a bench: all of it, its end, or none', () => {
    linked();
    const p = panel(1500);
    const source = run().panels.find((x) => x.id === p)!.source!;
    s().setBench(run().id, p, { on: true, depth: D });
    s().setShower(fresh());
    s().setCurbTile({ on: true });
    const walls = s().derived!.rooms.get(s().activeRoomId!)!.edgeWalls;
    walls.forEach((id, wall) => {
      s().setShower({ ...s().room.shower!, curb: { wall, height: 100 } });
      const length = curbLine(s().room, wall)!.length;
      expect(against()).toBeCloseTo(id === source.wallId ? 1500 : length > 1400 ? 0 : D, 0);
    });
  });
});

describe('walls with no link', () => {
  it('take nothing off any floor', () => {
    s().convertToPlan();
    const before = JSON.stringify(s().room);
    s().addRun('shower');
    s().setBench(run().id, run().panels[1].id, { on: true });
    expect(run().panels[1].bench!.on).toBe(true);
    expect(JSON.stringify(s().room)).toBe(before);
  });
});
