import type { AlignmentMode, Baseboard, DoorStrip, OptimizationConfig, Plan, Room, RoomMix, StairFlight, TileConfig, WallRun } from '@tileflow/geometry';
import type { FinishState } from '../utils/finish';
import type { TileFlowState } from './tileFlowStore';

/**
 * 033 — undo and redo. A step is the design as it was before one action of the
 * user. Steps are recorded round the store's actions (`STEPS`), never inside
 * them; the reasons are in the spec's design.md.
 */
export interface Design {
  room: Room;
  plan: Plan | null;
  wallRuns: WallRun[];
  mix: RoomMix | null;
  /** 041 — the single room's tile baseboard (a plan's rooms carry their own) */
  baseboard: Baseboard | null;
  /** 042 — the job's flights of stairs, with a plan or without */
  stairs: StairFlight[];
  /** 045 — the job's doorway strips, with a plan or without */
  strips: DoorStrip[];
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  optimizationConfig: OptimizationConfig;
  finishes: FinishState;
}

/** Undo depth — plenty for a session, cheap to keep: steps share what they do not change. */
export const HISTORY_LIMIT = 50;

export function designOf(s: Design): Design {
  const { room, plan, wallRuns, mix, baseboard, stairs, strips, tileConfig, alignment, optimizationConfig, finishes } = s;
  return { room, plan, wallRuns, mix, baseboard, stairs, strips, tileConfig, alignment, optimizationConfig, finishes };
}

export const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

export function sameFloor(a: Design, b: Design): boolean {
  // In a plan the rest is only a view of its active room.
  if (a.plan || b.plan) return same(a.plan, b.plan);
  return same(a.room, b.room) && same(a.mix, b.mix) && same(a.baseboard, b.baseboard) && same(a.tileConfig, b.tileConfig) && a.alignment === b.alignment && same(a.optimizationConfig, b.optimizationConfig);
}

export const sameDesign = (a: Design, b: Design): boolean => sameFloor(a, b) && same(a.wallRuns, b.wallRuns) && same(a.stairs, b.stairs) && same(a.strips, b.strips) && same(a.finishes, b.finishes) && same(a.mix, b.mix) && same(a.baseboard, b.baseboard);

// ─── What is one action ──────────────────────────────────────────────────────

/** Goes up whenever the pointer or the focus moves on; 0 where there is no browser. */
let gesture = 0;
export const nextGesture = (): void => {
  gesture++;
};
if (typeof window !== 'undefined') {
  // `click` too: Safari does not focus a button that is pressed, so a field left
  // by pressing one commits after the pointerdown and before the button acts.
  for (const type of ['pointerdown', 'click', 'focusin']) window.addEventListener(type, nextGesture, true);
}

type Actions = { [K in keyof TileFlowState as TileFlowState[K] extends (...args: never[]) => unknown ? K : never]: TileFlowState[K] };
type Key<A> = A extends (...args: infer P) => unknown ? (...args: P) => string : never;

const fields = (patch: object | null): string => Object.keys(patch ?? {}).sort().join();

/**
 * Every action that edits the design. `true`: each call is a step of its own.
 * A key: calls with the same key are one step while the user stays in the same
 * field, slider or drag. An edit that is not listed here cannot be undone.
 */
export const STEPS: { [K in keyof Actions]?: true | Key<Actions[K]> } = {
  // The floor
  setRoomWidthMM: () => 'room-width',
  setRoomHeightMM: () => 'room-height',
  resizeRoomRect: true,
  setRoomShape: true,
  applyShapeProposal: true,
  commitDraft: true,
  moveShapeVertex: (ring, index) => `corner:${ring}:${index}`,
  setShapeWallLength: (wall) => `wall-length:${wall}`,
  deleteShapeVertex: true,
  deleteHole: true,
  setReferenceWall: true,
  resetToRect: true,
  setLayoutAnchor: true,
  setFullTilesFromEdge: true,
  setShower: (shower) => `shower:${shower ? 'edit' : 'remove'}`,
  setCurbTile: (patch) => `curb:${fields(patch)}`,
  setHeat: (patch) => `heat:${fields(patch)}`,
  moveDrain: () => 'drain',
  makeShowerFloor: true,
  setMix: () => 'mix',
  setBaseboard: () => 'baseboard',
  // The tile: the floor's, the active room's or the open run's
  setTileSizeMM: () => 'tile-size',
  setGroutMM: () => 'joint',
  setPattern: true,
  setPatternOption: true,
  setTileOrientation: true,
  setAlignment: true,
  setAlpha: () => 'alpha',
  setBeta: () => 'beta',
  setFinish: (product, patch) => `finish:${product}:${fields(patch)}`,
  undoAiChange: true,
  // The floor plan
  convertToPlan: true,
  addWalls: true,
  addRoomRect: true,
  placeRoom: true,
  movePlanNode: (id) => `node:${id}`,
  moveWall: (id) => `wall:${id}`,
  deletePlanWall: true,
  setWallAssembly: true,
  setWallLocationLine: true,
  flipPlanWall: true,
  setPlanWallLengthMM: (id, _mm, ref) => `plan-wall:${id}:${ref}`,
  updateAssembly: (a) => `assembly:${a.id}`,
  saveAssemblyAs: true,
  renameRoom: true,
  deletePlanRoom: true,
  setRoomExpansionGap: (id) => `gap:${id}`,
  setRoomReferenceWall: true,
  continuePattern: true,
  leavePatternGroup: true,
  addOpening: true,
  updateOpening: (id, patch) => `opening:${id}:${fields(patch)}`,
  deleteOpening: true,
  setWallFraming: (id, patch) => `framing:${id}:${fields(patch)}`,
  setFramingDefaults: (patch) => `framing:${fields(patch)}`,
  setJunction: true,
  // Wall runs
  addRun: true,
  addRunFromPlan: true,
  deleteRun: true,
  renameRun: true,
  addPanel: true,
  removePanel: true,
  movePanel: true,
  updatePanel: (_run, id, patch) => `panel:${id}:${fields(patch)}`,
  addFeature: true,
  updateFeature: (_run, id, patch) => `feature:${id}:${fields(patch)}`,
  deleteFeature: true,
  setBand: (id, patch) => `band:${id}:${fields(patch)}`,
  setBench: (id, panel, patch) => `bench:${id}:${panel}:${fields(patch)}`,
  setStartHeight: (id) => `ledger:${id}`,
  setRunAnchor: true,
  applyRunChange: true,
  // Stairs
  addStair: true,
  setStair: (id, patch) => `stair:${id}:${fields(patch)}`,
  deleteStair: true,
  // Doorway strips
  addStrip: true,
  setStrip: (id, patch) => `strip:${id}:${fields(patch)}`,
  deleteStrip: true,
};

const drawing = (s: TileFlowState): boolean => (s.draft?.points.length ?? 0) > 0;
/** For every Undo and Redo button. While drawing, undo takes back corners and there is nothing to redo. */
export const canUndo = (s: TileFlowState): boolean => drawing(s) || s.shapePast.length > 0;
export const canRedo = (s: TileFlowState): boolean => !drawing(s) && s.shapeFuture.length > 0;

// ─── Recording ───────────────────────────────────────────────────────────────

type Get = () => TileFlowState;
type Set = (patch: Partial<TileFlowState>) => void;

export function createHistory(get: Get, set: Set) {
  let depth = 0;
  /** The step that calls with the same key may still join. */
  let open: { key: string; step: Design } | null = null;
  let dragFrom: Design | null = null;

  const record = (before: Design, key?: string): void => {
    const now = designOf(get());
    if (sameDesign(before, now)) return;
    const { shapePast, shapeFuture } = get();
    const top = shapePast[shapePast.length - 1];
    if (key && open?.key === key && open.step === top && shapeFuture.length === 0) {
      // Back where it started: nothing is left to undo.
      if (sameDesign(top, now)) set({ shapePast: shapePast.slice(0, -1) });
      return;
    }
    open = key ? { key, step: before } : null;
    set({ shapePast: [...shapePast.slice(-(HISTORY_LIMIT - 1)), before], shapeFuture: [] });
  };

  /** Everything `fn` changes is one step. With a key, so are later calls with it. */
  const asOneStep = <T,>(fn: () => T, key?: string): T => {
    // Inside another action, or a drag: that one records it.
    if (depth > 0 || get().interacting) return fn();
    const before = designOf(get());
    depth++;
    try {
      return fn();
    } finally {
      depth--;
      record(before, key);
    }
  };

  /** The store's actions, with every one in `STEPS` recorded. */
  const withHistory = <S extends object>(actions: S): S => {
    const out = { ...actions } as Record<string, unknown>;
    for (const [name, step] of Object.entries(STEPS)) {
      const fn = out[name] as (...args: unknown[]) => unknown;
      const keyOf = step === true ? null : (step as (...args: unknown[]) => string);
      out[name] = (...args: unknown[]) => asOneStep(() => fn(...args), keyOf && gesture > 0 ? `${gesture}|${keyOf(...args)}` : undefined);
    }
    return out as S;
  };

  return {
    asOneStep,
    withHistory,
    beginDrag: () => {
      dragFrom = designOf(get());
      set({ interacting: true });
    },
    endDrag: () => {
      // Not when a project was opened meanwhile: that ends the drag.
      const from = get().interacting ? dragFrom : null;
      set({ interacting: false });
      if (from) record(from);
      dragFrom = null;
    },
  };
}
