import { beforeEach, describe, expect, it } from 'vitest';
import { MM_PER_INCH as IN } from '@tileflow/geometry';
import { canRedo, canUndo, designOf, HISTORY_LIMIT, nextGesture, STEPS } from '../src/store/history';
import { useTileFlowStore as store, type TileFlowState } from '../src/store/tileFlowStore';
import { applyVariant } from '../src/components/Guide/SetOutStep';

const initial = store.getState();
const s = () => store.getState();
/** The design. In a plan the floor's own fields only mirror the active room, which is a view. */
const copy = () => {
  const { room, tileConfig, alignment, optimizationConfig, ...rest } = structuredClone(designOf(s()));
  return rest.plan ? rest : { ...rest, room, tileConfig, alignment, optimizationConfig };
};
beforeEach(() => store.setState(initial, true));

const rect = (x: number, y: number, w: number, h: number) => ({ vertices: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] });
const outline = () => s().setRoomShape({ boundary: rect(0, 0, 4000, 3000), holes: [rect(1000, 1000, 500, 500)] });
const plan = () => s().convertToPlan();
const twoRooms = () => {
  s().loadTemplate('two-rooms');
  s().leavePatternGroup(s().activeRoomId!);
};
const run = () => s().addRun('shower');
const run0 = () => s().wallRuns[0];
const panel = (i = 0) => run0().panels[i];
const wall = (i = 0) => s().plan!.walls[i].id;
const niche = () => {
  run();
  s().addFeature(run0().id, panel(1).id, 'niche');
};
const door = () => {
  plan();
  s().addOpening(wall(0), 'door');
};

/** Every action in STEPS, once: a set-up, then the action as the panels call it. */
const cases: Record<keyof typeof STEPS & string, [() => void, () => void] | null> = {
  setRoomWidthMM: [() => {}, () => s().setRoomWidthMM(3333)],
  setRoomHeightMM: [() => {}, () => s().setRoomHeightMM(3333)],
  resizeRoomRect: [() => {}, () => s().resizeRoomRect(3000, 2000)],
  setRoomShape: [() => {}, outline],
  applyShapeProposal: [() => s().setShapeProposal({ shape: { boundary: rect(0, 0, 2000, 2500), holes: [] }, confidence: 1, notes: '' }), () => s().applyShapeProposal()],
  commitDraft: [
    () => {
      s().startDraw('boundary');
      for (const v of rect(0, 0, 2000, 2000).vertices) s().addDraftPoint(v);
    },
    () => s().commitDraft(),
  ],
  moveShapeVertex: [outline, () => s().moveShapeVertex(0, 2, { x: 4200, y: 3300 })],
  setShapeWallLength: [outline, () => s().setShapeWallLength(0, 4400)],
  deleteShapeVertex: [outline, () => s().deleteShapeVertex(0, 2)],
  deleteHole: [outline, () => s().deleteHole(0)],
  setReferenceWall: [outline, () => s().setReferenceWall(1)],
  resetToRect: [outline, () => s().resetToRect()],
  // Also switches the alignment: one step for both.
  setLayoutAnchor: [outline, () => s().setLayoutAnchor({ kind: 'hole-edge', hole: 0, edge: 0 } as never)],
  setFullTilesFromEdge: [
    () => {
      outline();
      s().setLayoutAnchor({ kind: 'hole-edge', hole: 0, edge: 0 } as never);
    },
    () => s().setFullTilesFromEdge(true),
  ],
  setShower: [() => s().makeShowerFloor(), () => s().setShower(null)],
  setCurbTile: [() => s().makeShowerFloor(), () => s().setCurbTile({ on: true })],
  setHeat: [() => {}, () => s().setHeat({ keepOuts: [{ kind: 'tub', x: 0, y: 0, width: 1500, height: 760 }] })],
  moveDrain: [() => s().makeShowerFloor(), () => s().moveDrain({ x: 500, y: 400 })],
  makeShowerFloor: [() => {}, () => s().makeShowerFloor()],
  setBaseboard: [() => {}, () => s().setBaseboard({ on: true, height: 100, source: 'floor', corner: 'mitre' })],
  setMix: [() => {}, () => s().setMix({ border: { width: 150, height: 75, rows: 1, corners: 'mitre', inset: 0 } })],
  setTileSizeMM: [() => {}, () => s().setTileSizeMM(300, 600)],
  setGroutMM: [() => {}, () => s().setGroutMM(5)],
  setPattern: [() => s().setTileSizeMM(200, 300), () => s().setPattern('hexagon')],
  setPatternOption: [() => {}, () => s().setPatternOption({ seed: 7 })],
  setTileOrientation: [() => s().setTileSizeMM(300, 600), () => s().setTileOrientation('horizontal')],
  setAlignment: [() => {}, () => s().setAlignment('center-tile')],
  setAlpha: [() => {}, () => s().setAlpha(0.15)],
  setBeta: [() => {}, () => s().setBeta(0.15)],
  setFinish: [() => {}, () => s().setFinish('304.8x304.8', { color: '#123456', texture: 'data:image/jpeg;base64,AAAA' })],
  undoAiChange: [
    () => {
      s().captureAiSnapshot();
      s().setTileSizeMM(300, 600);
    },
    () => s().undoAiChange(),
  ],
  convertToPlan: [() => s().setTileSizeMM(300, 600), plan],
  addWalls: [plan, () => s().addWalls([{ x: 9000, y: 0 }, { x: 11000, y: 0 }], false, 10)],
  addRoomRect: [plan, () => s().addRoomRect({ x: 9000, y: 0 }, { x: 12000, y: 3000 }, 10)],
  placeRoom: [
    () => {
      plan();
      s().deletePlanRoom(s().plan!.rooms[0].id);
    },
    () => s().placeRoom({ x: 1000, y: 1000 }),
  ],
  movePlanNode: [plan, () => s().movePlanNode(s().plan!.nodes[0].id, { x: -400, y: -300 })],
  moveWall: [plan, () => s().moveWall(wall(1), { x: 200, y: 0 })],
  deletePlanWall: [plan, () => s().deletePlanWall(wall(1))],
  setWallAssembly: [plan, () => s().setWallAssembly(wall(1), 'exterior-2x6')],
  setWallLocationLine: [plan, () => s().setWallLocationLine(wall(1), s().plan!.walls[1].locationLine === 'centerline' ? 'finish-left' as never : 'centerline')],
  flipPlanWall: [
    () => {
      plan();
      s().setWallAssembly(wall(1), 'exterior-2x6');
    },
    () => s().flipPlanWall(wall(1)),
  ],
  setPlanWallLengthMM: [plan, () => s().setPlanWallLengthMM(wall(0), 4321, 'location')],
  updateAssembly: [
    plan,
    () => {
      const a = s().plan!.assemblies[0];
      s().updateAssembly({ ...a, layers: a.layers.map((l) => ({ ...l, thickness: l.thickness + 1 })) });
    },
  ],
  saveAssemblyAs: [plan, () => s().saveAssemblyAs(wall(0), 'Mine')],
  renameRoom: [plan, () => s().renameRoom(s().plan!.rooms[0].id, 'Hall')],
  deletePlanRoom: [plan, () => s().deletePlanRoom(s().plan!.rooms[0].id)],
  setRoomExpansionGap: [plan, () => s().setRoomExpansionGap(s().plan!.rooms[0].id, 7)],
  setRoomReferenceWall: [plan, () => s().setRoomReferenceWall(s().plan!.rooms[0].id, wall(1))],
  continuePattern: [twoRooms, () => s().continuePattern(s().plan!.rooms.find((r) => r.id !== s().activeRoomId)!.id)],
  leavePatternGroup: [
    () => {
      twoRooms();
      s().continuePattern(s().plan!.rooms.find((r) => r.id !== s().activeRoomId)!.id);
    },
    () => s().leavePatternGroup(s().activeRoomId!),
  ],
  addOpening: [plan, () => s().addOpening(wall(0), 'door')],
  updateOpening: [door, () => s().updateOpening(s().plan!.openings[0].id, { roughWidth: 800 })],
  deleteOpening: [door, () => s().deleteOpening(s().plan!.openings[0].id)],
  setWallFraming: [plan, () => s().setWallFraming(wall(0), { topPlates: 1 })],
  setFramingDefaults: [plan, () => s().setFramingDefaults({ topPlates: 1 })],
  setJunction: [plan, () => s().setJunction(s().plan!.nodes[0].id, { studs: 3 } as never)],
  addRun: [() => {}, run],
  addRunFromPlan: [plan, () => s().addRunFromPlan(s().plan!.rooms[0].id, [wall(0)])],
  deleteRun: [run, () => s().deleteRun(run0().id)],
  renameRun: [run, () => s().renameRun(run0().id, 'Guest shower')],
  addPanel: [run, () => s().addPanel(run0().id)],
  removePanel: [run, () => s().removePanel(run0().id, panel(0).id)],
  movePanel: [run, () => s().movePanel(run0().id, panel(0).id, 1)],
  updatePanel: [run, () => s().updatePanel(run0().id, panel(0).id, { height: 2000 })],
  addFeature: [run, () => s().addFeature(run0().id, panel(1).id, 'niche')],
  updateFeature: [niche, () => s().updateFeature(run0().id, panel(1).features[0].id, { width: 400 })],
  deleteFeature: [niche, () => s().deleteFeature(run0().id, panel(1).features[0].id)],
  setBand: [run, () => s().setBand(run0().id, { on: true })],
  setBench: [run, () => s().setBench(run0().id, panel(1).id, { on: true })],
  setStartHeight: [run, () => s().setStartHeight(run0().id, 450)],
  setRunAnchor: [run, () => s().setRunAnchor(run0().id, { kind: 'panel-centre', panelId: panel(1).id } as never)],
  applyRunChange: [run, () => s().applyRunChange(run0().id, { alignment: run0().alignment === 'center-tile' ? 'center-grout' : 'center-tile' } as never)],
  addStair: [() => {}, () => s().addStair()],
  setStair: [() => s().addStair(), () => s().setStair(s().stairs[0].id, { width: 1200 })],
  addStrip: [() => {}, () => s().addStrip({ length: 800 })],
  setStrip: [() => s().addStrip({ length: 800 }), () => s().setStrip(s().strips[0].id, { kind: 'stone' })],
  deleteStrip: [() => s().addStrip({ length: 800 }), () => s().deleteStrip(s().strips[0].id)],
  deleteStair: [() => s().addStair(), () => s().deleteStair(s().stairs[0].id)],
};

it('has a case for every step', () => expect(Object.keys(cases).sort()).toEqual(Object.keys(STEPS).sort()));

it('every action of the store is a step, or known not to be one', () => {
  const notSteps = [
    // History itself, and what a gesture is made of
    'asOneStep', 'undoShape', 'redoShape', 'beginVertexDrag', 'endVertexDrag', 'captureAiSnapshot',
    'startDraw', 'addDraftPoint', 'removeLastDraftPoint', 'cancelDraft', 'setShapeProposal',
    // Another project
    'loadPlan', 'loadWallRuns', 'loadTemplate', 'startEmptyPlan', 'setProjectId', 'setProjectName',
    // Views, tools and selections
    'setSystem', 'setView', 'setActiveRun', 'setActiveStair', 'setStairPart', 'setStairView', 'setActiveRoom', 'setWallView', 'setWall3d', 'setFloorView', 'setFloor3d', 'setLook', 'setShowCutLabels', 'setSidebarWidth', 'toggleSidebar', 'setHelpOpen',
    'setPlanTool', 'setWallStyle', 'setDimensionMode', 'selectWall', 'selectNode', 'setSelectedWall', 'setElevationWall', 'setAnchorPicking', 'setAnchorNotice', 'clearPlanNotice', 'toggleEditMode',
    // Buying and prices; hand nudges; what the worker and the brief write
    'setBoxSize', 'setEstimatePrice', 'setEstimateTileUnit', 'setEstimateCurrency', 'setManualOffset', 'clearManualOffsets', 'setLayout', 'setRoomLayouts', 'setRunLayout', 'setIsComputing', 'setLastBrief',
  ];
  const actions = Object.entries(initial).filter(([, v]) => typeof v === 'function').map(([k]) => k);
  // A new action that edits the design goes in STEPS: without it, undoing an earlier step takes it back unseen.
  expect(actions.filter((a) => !(a in STEPS) && !notSteps.includes(a))).toEqual([]);
});

describe.each(Object.keys(cases))('%s', (name) => {
  it('is one step; undo restores exactly the design before, redo the one after', () => {
    const [setUp, act] = cases[name as keyof typeof cases]!;
    setUp();
    const past = s().shapePast.length;
    const before = copy();
    act();
    const after = copy();
    expect(after).not.toEqual(before);
    expect(s().shapePast.length).toBe(past + 1);
    s().undoShape();
    expect(copy()).toEqual(before);
    expect(s().shapePast.length).toBe(past);
    s().redoShape();
    expect(copy()).toEqual(after);
  });
});

/** The tile, on each surface it is set on. */
describe.each<[string, () => void]>([['room', () => {}], ['plan room', plan], ['wall run', run]])('tile settings of a %s', (_name, setUp) => {
  it('undo one by one, and in the right order with other edits', () => {
    setUp();
    const seen = [copy()];
    for (const act of [
      () => s().setTileSizeMM(300, 600),
      () => s().setGroutMM(5),
      () => s().setPattern('offset-1/2'),
      () => s().setAlignment('center-grout'),
      () => s().setAlpha(0.2),
    ]) {
      act();
      seen.push(copy());
    }
    for (let i = seen.length - 2; i >= 0; i--) {
      s().undoShape();
      expect(copy()).toEqual(seen[i]);
    }
    for (let i = 1; i < seen.length; i++) {
      s().redoShape();
      expect(copy()).toEqual(seen[i]);
    }
  });
});

it('undoing an earlier plan edit is never reached past a later tile change', () => {
  plan();
  s().moveWall(wall(1), { x: 200, y: 0 });
  s().setTileSizeMM(300, 600);
  s().undoShape();
  expect(s().tileConfig.width).not.toBe(300);
  const moved = copy();
  s().redoShape();
  expect(s().tileConfig.width).toBe(300);
  s().undoShape();
  expect(copy()).toEqual(moved);
});

describe('what makes no step', () => {
  it('the same value again keeps what can be redone', () => {
    s().setTileSizeMM(300, 600);
    s().setGroutMM(5);
    s().undoShape();
    s().setTileSizeMM(300, 600);
    s().setAlignment(s().alignment);
    s().setRoomWidthMM(s().room.width);
    s().setMix(null);
    expect(s().shapePast).toHaveLength(1);
    expect(s().shapeFuture).toHaveLength(1);
  });

  it('a refused edit', () => {
    door();
    const past = s().shapePast.length;
    expect(s().updateOpening(s().plan!.openings[0].id, { roughWidth: 90_000 })).toBe(false);
    expect(s().shapePast).toHaveLength(past);
  });

  it('views, units, box sizes and prices', () => {
    run();
    const past = s().shapePast;
    s().setView('floor');
    s().setWallView('3d');
    s().setSystem('metric');
    s().setLook('finish');
    s().setProjectName('X');
    s().setBoxSize('300x600', 8);
    s().setEstimatePrice('tile', 3);
    s().setManualOffset(1, 5, 5);
    expect(s().shapePast).toBe(past);
  });
});

describe('one press, one drag, one field', () => {
  it('a drag is one step, and none when it ends where it began', () => {
    niche();
    const f = () => panel(1).features[0];
    const at = f().x;
    const past = s().shapePast.length;
    s().beginVertexDrag();
    for (let i = 1; i <= 20; i++) s().updateFeature(run0().id, f().id, { x: at + i });
    s().undoShape(); // not in the middle of it
    expect(f().x).toBe(at + 20);
    s().endVertexDrag();
    expect(s().shapePast.length).toBe(past + 1);
    s().undoShape();
    expect(f().x).toBe(at);
    s().beginVertexDrag();
    s().updateFeature(run0().id, f().id, { x: at + 5 });
    s().updateFeature(run0().id, f().id, { x: at });
    s().endVertexDrag();
    expect(s().shapePast.length).toBe(past);
    expect(s().shapeFuture.length).toBe(1);
  });

  it('a slide is one step; the next slide is another', () => {
    const slide = (to: number) => {
      nextGesture();
      for (let i = 1; i <= 10; i++) s().setAlpha(to * (i / 10));
    };
    const first = s().optimizationConfig.weights.alpha;
    slide(0.5);
    slide(1);
    expect(s().shapePast).toHaveLength(2);
    s().undoShape();
    expect(s().optimizationConfig.weights.alpha).toBe(0.5);
    s().undoShape();
    expect(s().optimizationConfig.weights.alpha).toBe(first);
  });

  it('a slide back to where it started leaves nothing to undo', () => {
    nextGesture();
    const a = s().optimizationConfig.weights.alpha;
    for (const v of [0.9, 0.95, a]) s().setAlpha(v);
    expect(s().shapePast).toHaveLength(0);
  });

  it('never merges into a step from before an undo, or two different fields', () => {
    nextGesture();
    s().setGroutMM(4);
    s().setTileSizeMM(300, 600);
    s().setTileSizeMM(300, 610);
    expect(s().shapePast).toHaveLength(2);
    s().undoShape();
    s().setTileSizeMM(200, 200);
    expect(s().shapePast).toHaveLength(2);
    expect(s().shapeFuture).toHaveLength(0);
    s().undoShape();
    expect(s().tileConfig).toMatchObject({ width: 12 * IN, grout: 4 });
  });

  it('a set-out card changes alignment and anchor in one step', () => {
    const before = copy();
    applyVariant({ alignment: 'center-grout', anchor: { kind: 'point', at: { x: 900, y: 800 } } } as Parameters<typeof applyVariant>[0]);
    expect(s().room.anchor).toBeDefined();
    expect(s().alignment).toBe('center-grout');
    expect(s().shapePast).toHaveLength(1);
    s().undoShape();
    expect(copy()).toEqual(before);
  });

  it('an assistant message is one step over its round trips; the user’s own edit in between is not swallowed', () => {
    const call = (fn: () => void) => s().asOneStep(fn, 'ai:1');
    call(() => s().setTileSizeMM(300, 600));
    call(() => s().setGroutMM(5));
    expect(s().shapePast).toHaveLength(1);
    s().setPattern('checkerboard');
    call(() => s().setGroutMM(6));
    expect(s().shapePast).toHaveLength(3);
  });

  it('an action that throws still leaves history working', () => {
    expect(() => s().asOneStep(() => { s().setGroutMM(5); throw new Error('x'); })).toThrow('x');
    s().setGroutMM(6);
    expect(s().shapePast).toHaveLength(2);
  });
});

it('keeps at most the limit', () => {
  for (let i = 1; i <= HISTORY_LIMIT + 10; i++) {
    nextGesture();
    s().setGroutMM(i / 2);
  }
  expect(s().shapePast).toHaveLength(HISTORY_LIMIT);
});

describe('undo shows what it did (AC-1.4)', () => {
  it('goes to the walls for a wall edit and to the floor for a floor edit', () => {
    s().setGroutMM(5);
    run();
    s().renameRun(run0().id, 'A');
    s().setView('floor');
    s().undoShape();
    expect(s().view).toBe('walls');
    s().undoShape(); // the run goes: the floor is what is left
    expect(s().view).toBe('floor');
    s().redoShape();
    expect(s().view).toBe('walls');
    s().setView('floor');
    s().setGroutMM(7);
    s().setView('walls');
    s().undoShape();
    expect(s().view).toBe('floor');
  });

  it('opens the run that changed', () => {
    run();
    s().addRun('backsplash');
    const [a, b] = s().wallRuns.map((r) => r.id);
    s().renameRun(a, 'A');
    s().setActiveRun(b);
    s().undoShape();
    expect(s().activeRunId).toBe(a);
  });

  it('stays where it is when the change is on screen', () => {
    run();
    s().setGroutMM(9);
    s().undoShape();
    expect(s().view).toBe('walls');
  });

  it('turns the Finish look on for a colour', () => {
    s().setFinish('304.8x304.8', { color: '#123456' });
    s().setLook('cuts');
    s().undoShape();
    expect(s().finishes.tiles).toEqual({});
    expect(s().look).toBe('finish');
  });
});

it('while drawing, undo takes back the last corner, not an earlier step', () => {
  s().setGroutMM(5);
  s().startDraw('boundary');
  s().addDraftPoint({ x: 0, y: 0 });
  s().addDraftPoint({ x: 100, y: 0 });
  s().undoShape();
  expect(s().draft!.points).toHaveLength(1);
  s().undoShape();
  expect(s().tileConfig.grout).toBe(5);
  s().undoShape();
  expect(s().tileConfig.grout).not.toBe(5);
});

it('while drawing: undo works with no history, redo waits and keeps the drawing', () => {
  s().startDraw('boundary');
  expect(canUndo(s())).toBe(false);
  s().addDraftPoint({ x: 0, y: 0 });
  expect(canUndo(s())).toBe(true);
  s().cancelDraft();
  s().setGroutMM(5);
  s().undoShape();
  s().startDraw('boundary');
  s().addDraftPoint({ x: 0, y: 0 });
  s().addDraftPoint({ x: 100, y: 0 });
  s().undoShape();
  expect(canRedo(s())).toBe(false);
  s().redoShape();
  expect(s().draft!.points).toHaveLength(1);
  expect(s().shapeFuture).toHaveLength(1);
  s().setFloorView('3d'); // nothing half drawn where it cannot be seen
  expect(s().draft).toBeNull();
  expect(canRedo(s())).toBe(true);
});

it('the Wall tool stays ready after undo', () => {
  plan();
  s().setPlanTool('wall');
  s().addWalls([{ x: 9000, y: 0 }, { x: 11000, y: 0 }], false, 10);
  s().undoShape();
  expect(s()).toMatchObject({ planTool: 'wall', draft: { kind: 'walls', points: [] } } as Partial<TileFlowState>);
});
