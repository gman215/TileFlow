import { beforeEach, describe, expect, it } from 'vitest';
import { computeLayout, DEFAULT_OPTIMIZATION_CONFIG as C, movementJoints, toLayoutRoom, withMix } from '@tileflow/geometry';
import { baseNotes, defaultBaseboard } from '../src/store/baseboard';
import { defaultPlanShower } from '../src/store/planFeatures';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';

// Wave 9 — a bench, a curb and a baseboard on one floor plan, against lengths taken by hand.
const s = () => store.getState();
const IN = 25.4;
const room = () => s().plan!.rooms[1];
const walls = () => [...new Set(s().derived!.rooms.get(room().id)!.edgeWalls)].filter(Boolean) as string[];
const lay = () => {
  const { room: r } = toLayoutRoom(s().derived!.rooms.get(room().id)!, room())!;
  const l = withMix(computeLayout(r, s().tileConfig, 0, 0, C.weights), r, s().tileConfig);
  return { l, edge: movementJoints(r, l, s().tileConfig, 'interior' as never).length.perimeter / IN };
};
const bench = (at: number) => {
  const run = s().wallRuns.at(-1)!;
  s().setBench(run.id, run.panels[at].id, { on: true });
};

describe('benches, curbs and baseboards together', () => {
  const initial = s();
  beforeEach(() => {
    store.setState(initial, true);
    s().loadTemplate('two-rooms');
    s().leavePatternGroup(room().id);
    s().setActiveRoom(room().id);
  });

  it('a bench from wall to wall shortens the floor’s edge, not lengthens it; a new curb is as long as the doorway', () => {
    s().setShower(defaultPlanShower(s().plan!, s().derived!.rooms.get(room().id)!, s().room, s().roomOrigins[room().id], 'imperial'));
    // 79 × 115 in.
    expect(lay().edge).toBeCloseTo(2 * (79 + 115), 0);
    const curb = room().shower!.curb!.wall.id, w = walls(), i = w.indexOf(curb);
    expect(s().addRunFromPlan(room().id, [1, 2, 3].map((k) => w[(i + k) % 4]))).toBe(true);
    bench(1);
    // 15 in of it is under the bench.
    expect(lay().edge).toBeCloseTo(2 * (79 + 115 - 15), -0.5);
    expect(lay().edge).toBeLessThan(2 * (79 + 115));
    s().setView('floor');
    s().setActiveRoom(room().id);
    s().setCurbTile({ on: true });
    expect(lay().l.curb!.length).toBeCloseTo(38 * IN, 3);
    s().setCurbTile({ length: undefined });
    expect(lay().l.curb!.length).toBeCloseTo(115 * IN, 3);
  });

  it('a baseboard stops at a bench, and says when its wall is tiled too', () => {
    s().setBaseboard(defaultBaseboard(s().tileConfig, 'imperial'));
    const before = lay().l.base!.length;
    const notes = () => baseNotes(s().plan!, s().derived, room().id, s().wallRuns);
    expect(notes()).toEqual([]);
    const door = s().plan!.openings[0].wallId;
    s().addRunFromPlan(room().id, [walls().find((id) => id !== door)!]);
    expect(notes()).toEqual([expect.stringContaining('both are counted')]);
    expect(lay().l.base!.length).toBeCloseTo(before, 6);
    bench(0);
    const run = s().wallRuns.at(-1)!;
    const width = run.panels[0].width, depth = run.panels[0].bench!.depth;
    // All of its own wall, and its depth of the two beside it (the joints at the corners apart).
    expect(Math.abs(before - lay().l.base!.length - (width + 2 * depth))).toBeLessThan(3 * IN);
  });
});
