import { describe, it, expect } from 'vitest';
import { deriveFloors } from '../plan/derive';
import { planFace, planFeatures, panelsFromPlan, resolveRun } from '../walls/plan';
import { runSurfaces } from '../walls/surface';
import { layoutRun } from '../walls/layout';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { Plan, WallRun } from '../types';
import { rect12x10, emptyPlan, addLoop, room, IN, FT } from './plan-fixtures';

// 014 T7 — wall runs from the floor plan.

/** The rectangle's walls in loop order: top (y = 0), right, bottom, left. */
const walls = (plan: Plan) => plan.walls.map((w) => w.id);
let ids = 0;
const nid = () => `p${++ids}`;
const runOf = (plan: Plan, wallIds: string[], height = 96 * IN): WallRun => ({
  id: 'run',
  name: 'Bath',
  panels: panelsFromPlan(deriveFloors(plan), 'r1', wallIds, height, nid)!,
  tileConfig: { width: 12 * IN, height: 24 * IN, grout: 3, pattern: 'offset-1/3' },
  alignment: 'center-tile',
  weights: DEFAULT_OPTIMIZATION_CONFIG.weights,
});

describe('planFace', () => {
  it('is the clear room side of the wall, left to right as you face it', () => {
    const plan = rect12x10();
    const [top, right] = walls(plan);
    const d = deriveFloors(plan);
    // Centreline 12 ft, 2×4 + ½″ drywall each side: 4½″ thick, so 139½″ clear.
    const f = planFace(d, top, 'r1')!;
    expect(f.length / IN).toBeCloseTo(139.5, 6);
    // Facing the top wall from inside (looking up the plan), left is −x.
    expect(f.start.x / IN).toBeCloseTo(2.25, 6);
    expect(f.along.x).toBeCloseTo(1, 9);
    // Facing the right wall, left is the top: x runs down the plan.
    const g = planFace(d, right, 'r1')!;
    expect(g.length / IN).toBeCloseTo(115.5, 6);
    expect(g.along.y).toBeCloseTo(1, 9);
    expect(f.split).toBe(false);
  });

  it('is null for a wall that does not bound the room', () => {
    expect(planFace(deriveFloors(rect12x10()), 'nope', 'r1')).toBeNull();
  });
});

describe('panelsFromPlan', () => {
  it('orders a shower’s three walls left to right with inside corners, whatever order they are picked in', () => {
    const plan = rect12x10();
    const [top, right, , left] = walls(plan);
    const panels = panelsFromPlan(deriveFloors(plan), 'r1', [right, left, top], 96 * IN, nid)!;
    expect(panels.map((p) => p.source!.wallId)).toEqual([left, top, right]);
    expect(panels.map((p) => p.width / IN)).toEqual([expect.closeTo(115.5, 6), expect.closeTo(139.5, 6), expect.closeTo(115.5, 6)]);
    expect(panels.map((p) => p.corner)).toEqual(['inside', 'inside', undefined]);
  });

  it('refuses walls that are not one stretch', () => {
    const plan = rect12x10();
    const [top, , bottom] = walls(plan);
    expect(panelsFromPlan(deriveFloors(plan), 'r1', [top, bottom], 96 * IN, nid)).toBeNull();
  });

  it('marks an outside corner at a room’s reflex corner', () => {
    // An L: the notch's two walls meet at an outside corner seen from the room.
    const plan = emptyPlan();
    addLoop(plan, [
      { x: 0, y: 0 },
      { x: 12 * FT, y: 0 },
      { x: 12 * FT, y: 6 * FT },
      { x: 6 * FT, y: 6 * FT },
      { x: 6 * FT, y: 10 * FT },
      { x: 0, y: 10 * FT },
    ]);
    plan.rooms.push(room('r1', { x: 3 * FT, y: 3 * FT }));
    const [, , notchA, notchB] = walls(plan);
    const panels = panelsFromPlan(deriveFloors(plan), 'r1', [notchA, notchB], 96 * IN, nid)!;
    expect(panels).toHaveLength(2);
    expect(panels[0].corner).toBe('outside');
  });
});

describe('plan openings on a panel', () => {
  const withWindow = (sill = 36 * IN) => {
    const plan = rect12x10();
    const top = walls(plan)[0];
    plan.openings.push({ id: 'o1', wallId: top, kind: 'window', center: 6 * FT, roughWidth: 36 * IN, roughHeight: 84 * IN, sillHeight: sill });
    return { plan, top };
  };

  it('a window is a feature at its rough opening, measured from the panel’s left', () => {
    const { plan, top } = withWindow();
    const face = planFace(deriveFloors(plan), top, 'r1')!;
    const [f] = planFeatures(plan, face, top, 96 * IN);
    expect(f.id).toBe('plan:o1');
    expect(f.kind).toBe('window');
    // Centre 72″ from the wall's end, face starts 2¼″ in: 69¾″, less half of 36″.
    expect(f.x / IN).toBeCloseTo(51.75, 6);
    expect(f.y / IN).toBeCloseTo(36, 6);
    expect(f.width / IN).toBeCloseTo(36, 6);
    expect(f.height / IN).toBeCloseTo(48, 6);
  });

  it('is cut at the top of a short panel, and left off one it is above', () => {
    const { plan, top } = withWindow();
    const face = planFace(deriveFloors(plan), top, 'r1')!;
    expect(planFeatures(plan, face, top, 60 * IN)[0].height / IN).toBeCloseTo(24, 6);
    expect(planFeatures(plan, face, top, 18 * IN)).toEqual([]);
  });

  it('a door is a cut-out from the floor', () => {
    const plan = rect12x10();
    const top = walls(plan)[0];
    plan.openings.push({ id: 'd1', wallId: top, kind: 'door', center: 3 * FT, roughWidth: 38 * IN, roughHeight: 82.5 * IN });
    const face = planFace(deriveFloors(plan), top, 'r1');
    // The door adds a doorway strip to the floor, so the wall shows two faces; the longer is the panel.
    expect(face).not.toBeNull();
    const fs = planFeatures(plan, face!, top, 96 * IN);
    for (const f of fs) {
      expect(f.kind).toBe('cut-out');
      expect(f.y).toBe(0);
    }
  });
});

describe('resolveRun', () => {
  it('follows the plan: a window moved in the plan moves on the panel, a longer wall widens it', () => {
    const plan = rect12x10();
    const [top, right, , left] = walls(plan);
    plan.openings.push({ id: 'o1', wallId: top, kind: 'window', center: 6 * FT, roughWidth: 36 * IN, roughHeight: 84 * IN, sillHeight: 36 * IN });
    const run = runOf(plan, [left, top, right]);
    const r1 = resolveRun(run, plan, deriveFloors(plan)).run;
    const w1 = r1.panels[1].features.find((f) => f.id === 'plan:o1')!;

    const moved: Plan = { ...plan, openings: [{ ...plan.openings[0], center: 4 * FT }] };
    const w2 = resolveRun(run, moved, deriveFloors(moved)).run.panels[1].features.find((f) => f.id === 'plan:o1')!;
    expect((w1.x - w2.x) / IN).toBeCloseTo(24, 6);

    // Push the right wall out 2 ft: the top and bottom walls get longer.
    const nodes = plan.nodes.map((n) => (n.position.x > 6 * FT ? { ...n, position: { ...n.position, x: n.position.x + 2 * FT } } : n));
    const wider: Plan = { ...plan, nodes };
    const r3 = resolveRun(run, wider, deriveFloors(wider)).run;
    expect((r3.panels[1].width - r1.panels[1].width) / IN).toBeCloseTo(24, 6);
    // And it lays: the window is a hole in the back wall.
    const l = layoutRun(r3, DEFAULT_OPTIMIZATION_CONFIG);
    expect(l.issues).toEqual([]);
    expect(runSurfaces(r3).panels[1].features.map((f) => f.id)).toEqual(['plan:o1']);
  });

  it('a deleted wall: panels keep their stored widths and are reported lost', () => {
    const plan = rect12x10();
    const [top, right, , left] = walls(plan);
    const run = runOf(plan, [left, top, right]);
    // Deleting a wall of a four-wall room opens the room, so no wall bounds it any more.
    const gone: Plan = { ...plan, walls: plan.walls.filter((w) => w.id !== right) };
    const r = resolveRun(run, gone, deriveFloors(gone));
    expect(r.lost).toEqual(run.panels.map((p) => p.id));
    r.run.panels.forEach((p, i) => expect(p.width).toBe(run.panels[i].width));
  });

  it('leaves an unlinked run untouched', () => {
    const plan = rect12x10();
    const run = runOf(plan, [walls(plan)[0]]);
    const plain: WallRun = { ...run, panels: run.panels.map(({ source: _s, ...p }) => p) };
    expect(resolveRun(plain, null, null).run).toBe(plain);
  });
});
