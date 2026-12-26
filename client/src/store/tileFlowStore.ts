import { DEFAULT_ROOM, DEFAULT_TILE } from './defaults';
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type {
  Room,
  RoomShape,
  TileConfig,
  PatternType,
  OptimizationConfig,
  LayoutResult,
  AlignmentMode,
  Polygon,
  Vec2,
  Plan,
  DerivedFloors,
  LocationLine,
  WallAssembly,
  Opening,
  OpeningKind,
  WallFraming,
  JunctionChoice,
  LayoutAnchor,
  WallRun,
  WallPanel,
  WallFeature,
  CurbTile,
  WallBand,
  WallBench,
  WallFeatureKind,
  RunAnchor,
  RunLayout,
  RunChange,
  ShowerFloor,
  RoomMix,
  Baseboard,
  WallRef,
  HeatSpec,
  DoorStrip,
  StripKind,
} from '@tileflow/geometry';
import {
  DEFAULT_OPTIMIZATION_CONFIG,
  normalizeShape,
  rectShape,
  setWallLength,
  moveVertex,
  deleteVertex,
  deriveFloors,
  toLayoutRoom,
  withBenches,
  planFromRoom,
  regionAt,
  addWallChain,
  moveNode,
  moveWallParallel,
  deleteWall,
  setAssembly,
  setLocationLine,
  flipWall,
  setPlanWallLength,
  setClearLength,
  validatePlan,
  newId,
  presetAssembly,
  cloneAssembly,
  isValidAssembly,
  pointInPolygon,
  upgradePlan,
  openingProblem,
  enclosedRegions,
  emptyPlan,
  wallLength,
  MM_PER_INCH,
  moveMix,
  moveHeat,
  refreshShowerWalls,
  refreshBaseWalls,
  carryBaseWalls,
  roomBase,
  anchorAfterHoleDeleted,
  anchorAfterHoleVertexDeleted,
  resolveRun,
  panelsFromPlan,
  applyRunChange as changeRun,
  endHeights,
  polygonArea,
} from '@tileflow/geometry';
import { newHeat, unheated, withHeat } from './heat';
import { MAX_STRIPS, withStrip } from './strips';
import type { AnyBaseboard } from './baseboard';
import type { MeasurementSystem } from '../utils/measurements';
import { EMPTY_FINISHES, finishKey, setFinishIn, type FinishPatch, type FinishState } from '../utils/finish';
import { setRunBase } from '../utils/prefs3d';
import { buildTemplate, type TemplateId } from './templates';
import { useOrderStore } from './orderStore';
import { useProposalStore } from './proposalStore';
import {
  roomById,
  settingsOf,
  patchSettings,
  joinGroup as joinGroupIn,
  leaveGroup as leaveGroupIn,
  deleteRoom as deleteRoomIn,
  nextRoomName,
  openEnds,
  type SettingsPatch,
} from './planHelpers';
import {
  buildRun,
  BAND_COLOUR,
  newBand,
  newBench,
  withBand,
  withBench,
  nextRunName,
  defaultFeature,
  mapRun,
  mapPanel,
  panelOfFeature,
  pruneAnchor,
  tidyCorners,
  RUN_PRESETS,
  MAX_RUNS,
  MAX_PANELS,
  type RunPresetId,
} from './wallRuns';
import { panelProblem, patchPanel } from './wallTop';
import { MAX_FLIGHTS, type StairFlight } from '@tileflow/geometry';
import { activeStair, ALIGN, newFlight, nextFlightName, onRiserTile, stairTile, withStair } from './stairs';
import { applyShower, curbDoorway, defaultShower, effectiveSetOut, newCurbTile, showerSize, withCurbTile } from './shower';
import { canRedo, createHistory, designOf, HISTORY_LIMIT, same, sameFloor, type Design } from './history';
import { SHOWER_IN_GROUP, cleanFeatures, newlyLost, planRoomWithShower } from './planFeatures';

// ─── State Shape ──────────────────────────────────────────────────────────────

/**
 * An outline being drawn: `kind` says whether it becomes the room, a cut-out,
 * or (in a floor plan) a chain of walls.
 */
export interface ShapeDraft {
  kind: 'boundary' | 'hole' | 'walls';
  points: Vec2[];
}

/**
 * What `undoAiChange` puts back: the state before the assistant's latest turn,
 * whatever the user did since (003 AC-5.2).
 *
 * `plan` is carried because in plan mode the tile setters write into the plan
 * (`patchActive`), and the top-level fields are only a view of its active room:
 * restoring the view alone would be overwritten by the next plan commit.
 */
// ─── Sidebar (011) ────────────────────────────────────────────────────────────

export const SIDEBAR_DEFAULT_WIDTH = 312;
export const SIDEBAR_MIN_WIDTH = 260;
export const SIDEBAR_MAX_WIDTH = 560;
/** The canvas never gets narrower than this, whatever the sidebar asks for. */
export const CANVAS_MIN_WIDTH = 480;
const RESIZER_WIDTH = 6;
const SIDEBAR_WIDTH_KEY = 'tileflow.sidebarWidth';
const SIDEBAR_HIDDEN_KEY = 'tileflow.sidebarHidden';
const CUT_LABELS_KEY = 'tileflow.cutLabels';
const LOOK_KEY = 'tileflow.look';
const WALL_VIEW_KEY = 'tileflow.wallView';
const FLOOR_VIEW_KEY = 'tileflow.floorView';

/** 020 — the wall view a visitor last used; Flat for a new one (AC-1.1). */
function readWallView(): 'flat' | '3d' {
  try {
    return localStorage.getItem(WALL_VIEW_KEY) === '3d' ? '3d' : 'flat';
  } catch {
    return 'flat';
  }
}

/** 024 — the floor view a visitor last used; Flat for a new one (AC-4.6). */
function readFloorView(): 'flat' | '3d' {
  try {
    return localStorage.getItem(FLOOR_VIEW_KEY) === '3d' ? '3d' : 'flat';
  } catch {
    return 'flat';
  }
}

/** 260–560 px, and never so wide the canvas drops below 480 px (011 AC-1.1). */
export function clampSidebarWidth(px: number): number {
  const viewport = typeof window === 'undefined' ? Infinity : window.innerWidth;
  // The resizer handle takes a few pixels of its own; leave them out of the canvas's share.
  const max = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, viewport - CANVAS_MIN_WIDTH - RESIZER_WIDTH));
  return Math.round(Math.min(max, Math.max(SIDEBAR_MIN_WIDTH, Number.isFinite(px) ? px : SIDEBAR_DEFAULT_WIDTH)));
}

/** A per-browser number. Storage can be unavailable (private mode), so never required. */
function readPref(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : fallback;
  } catch {
    return fallback;
  }
}
function writePref(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* preference only */
  }
}

/** The prices the estimator lets the user set (005). */
export type EstimatePriceKey = 'tile' | 'adhesive' | 'grout' | 'labour';

export interface AiSnapshot {
  room: Room;
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  optimizationConfig: OptimizationConfig;
  plan: Plan | null;
}

export type PlanTool = 'select' | 'wall' | 'room';

/**
 * An outline read from an image and offered for review (002-photo-to-room).
 *
 * It is deliberately NOT the room: it lives beside `room` until the user
 * accepts it, so a bad reading changes nothing and needs no undo.
 */
export interface ShapeProposal {
  shape: RoomShape;
  /** 0..1, as the model reported it. Below 0.4 the panel warns about scale. */
  confidence: number;
  /** The model's account of what it read and how it scaled it. */
  notes: string;
  /** True when this is canned demo content rather than a reading. */
  demoMode?: boolean;
}

/** Ring 0 is the room outline; 1.. are the cut-outs, in order. */
export type RingIndex = number;

type SavedPlanProject = Pick<TileFlowState, 'projectId' | 'projectName' | 'boxSizes' | 'wallRuns' | 'system'> & Partial<Pick<TileFlowState, 'finishes' | 'stairs' | 'strips'>>;

export interface TileFlowState {
  // Room — all dimensions stored and set in mm
  room: Room;
  /** Display measurement system (metric / imperial) shared across the app */
  system: MeasurementSystem;
  setSystem: (s: MeasurementSystem) => void;
  setRoomWidthMM: (wMM: number) => void;
  setRoomHeightMM: (hMM: number) => void;
  /** 011 — what a fixed layout is set out from, when it is a feature (see LayoutAnchor) */
  setLayoutAnchor: (anchor: LayoutAnchor | null) => void;
  /** 011 — with an edge anchor: a joint along the edge so full tiles start there */
  setFullTilesFromEdge: (on: boolean) => void;
  /** 011 — said once when an edit clears the anchor ("…removed with cut-out 2") */
  anchorNotice: string | null;
  setAnchorNotice: (text: string | null) => void;
  /** 011 — the Anchor tool is waiting for a click on the canvas */
  anchorPicking: boolean;
  setAnchorPicking: (on: boolean) => void;
  /** 011 — resize a plain rectangle as one undoable step (the inline wall field) */
  resizeRoomRect: (wMM: number, hMM: number) => void;

  // ── Drawn room outline ────────────────────────────────────────────────
  /** In-progress outline, or null when not drawing */
  draft: ShapeDraft | null;
  /** Wall the layout is squared to, and the one highlighted in the table */
  selectedWall: number | null;
  /**
   * True while a corner is actively being dragged. The layout worker uses it
   * to skip the offset search and just re-clip, so reshaping stays live.
   */
  interacting: boolean;
  /** Start a corner drag: one undo entry for the whole gesture */
  beginVertexDrag: () => void;
  endVertexDrag: () => void;
  startDraw: (kind: ShapeDraft['kind']) => void;
  addDraftPoint: (pt: Vec2) => void;
  removeLastDraftPoint: () => void;
  cancelDraft: () => void;
  /** Close the outline and adopt it; returns false when it is not usable */
  commitDraft: () => boolean;
  setRoomShape: (shape: RoomShape | undefined) => void;
  /** An outline proposed from an image, pending the user's decision */
  shapeProposal: ShapeProposal | null;
  setShapeProposal: (proposal: ShapeProposal | null) => void;
  /** Adopt the proposal through the normal outline path, then clear it */
  applyShapeProposal: () => void;
  moveShapeVertex: (ring: RingIndex, index: number, to: Vec2) => void;
  setShapeWallLength: (wallIndex: number, lengthMM: number) => void;
  deleteShapeVertex: (ring: RingIndex, index: number) => void;
  deleteHole: (holeIndex: number) => void;
  setSelectedWall: (index: number | null) => void;
  setReferenceWall: (index: number | null) => void;
  /** Drop the outline and go back to a plain W × H rectangle */
  resetToRect: () => void;
  /** Undo stacks (033, `history.ts`) — kept in state so the buttons can reflect them */
  shapePast: Design[];
  shapeFuture: Design[];
  /** 033 — everything `fn` changes is one undo step; with a key, so are later calls with it */
  asOneStep: <T>(fn: () => T, key?: string) => T;
  undoShape: () => void;
  redoShape: () => void;

  // Tile config — all dimensions stored and set in mm
  tileConfig: TileConfig;
  /** Set both tile dimensions at once (presets, swap) */
  setTileSizeMM: (wMM: number, hMM: number) => void;
  setGroutMM: (gMM: number) => void;
  setPattern: (p: PatternType) => void;
  /** Lay tiles landscape (long side horizontal) or portrait (long side vertical) */
  setTileOrientation: (orientation: 'horizontal' | 'vertical') => void;
  /** 017 — chevron angle, random plank seed */
  setPatternOption: (patch: Pick<TileConfig, 'angle' | 'seed'>) => void;
  /** 017 — the single room's border and rug (null: none). Ignored in a plan. */
  mix: RoomMix | null;
  setMix: (mix: RoomMix | null) => void;
  /** 041 — the single room's tile baseboard; a plan's rooms carry their own (`activeBaseboard`) */
  baseboard: Baseboard | null;
  /** Set the active floor's, its walls named as that floor names them; null takes it away */
  setBaseboard: (baseboard: AnyBaseboard | null) => void;
  /** Said once, when an outline edit took a left-out wall away */
  baseNotice: string | null;

  // Grid alignment within the room
  alignment: AlignmentMode;
  setAlignment: (a: AlignmentMode) => void;

  // Optimization
  optimizationConfig: OptimizationConfig;
  setAlpha: (a: number) => void;
  setBeta: (b: number) => void;

  /**
   * 003 — the state before the layout assistant's latest change, or null.
   * One level only: enough for "put that back", which is what the panel offers.
   */
  aiSnapshot: AiSnapshot | null;

  /**
   * 005 — the user's unit prices for the cost estimator, kept per measurement
   * system so a price typed per ft² is never silently read as per m².
   * Session-only: deliberately absent from the project payload built in
   * `useProjectActions.ts`, so prices never reach the database (AC-3.4).
   * `undefined` means "not typed" — the placeholder default applies.
   */
  estimatePrices: Record<MeasurementSystem, Partial<Record<EstimatePriceKey, number>>>;
  /** Whether the tile price is per tile or per unit of floor area (AC-3.1). */
  estimateTileUnit: 'tile' | 'area';
  /** A display symbol only — nothing is ever converted (AC-2.4, AC-3.5). */
  estimateCurrency: string;
  /** Set one price for the current system; null clears it back to the placeholder. */
  setEstimatePrice: (key: EstimatePriceKey, value: number | null) => void;
  setEstimateTileUnit: (unit: 'tile' | 'area') => void;
  setEstimateCurrency: (symbol: string) => void;
  /**
   * 012 — pieces per box, keyed by `productKey(tile)`. A product fact, not an
   * edit, so outline undo/redo leaves it alone (AC-3.4); saved with the project.
   */
  boxSizes: Record<string, number>;
  setBoxSize: (key: string, pieces: number | null) => void;
  /** 011 — sidebar width in px (clamped; persisted per browser) and whether it is hidden */
  sidebarWidth: number;
  sidebarHidden: boolean;
  setSidebarWidth: (px: number) => void;
  toggleSidebar: () => void;
  /** 012 AC-1.6 — each cut piece's letter on the canvas (per browser; off by default) */
  showCutLabels: boolean;
  setShowCutLabels: (on: boolean) => void;
  /**
   * 019 — every drawing in the installer's Cuts colours or the client's Finish
   * look (canvas, elevation, 3D). Per browser; Cuts for a new visitor.
   */
  look: 'cuts' | 'finish';
  setLook: (look: 'cuts' | 'finish') => void;
  /**
   * 019 — tile colours, photos and grout colours by product and surface
   * (`finishKey`). A product fact like `boxSizes`: saved with the project,
   * never undone, never in `tileConfig` (so never in a layout or AI request).
   */
  finishes: FinishState;
  /** Patch one key's look; null resets it to the defaults */
  setFinish: (key: string, patch: FinishPatch | null) => void;
  /**
   * 012 AC-2.5 — the last brief that finished, and the layout object it was
   * written for. The sheet prints it only while `layout` is still that object.
   */
  lastBrief: { text: string; layout: LayoutResult } | null;
  setLastBrief: (brief: { text: string; layout: LayoutResult } | null) => void;
  /** Record the current state; called before the assistant applies a turn's calls */
  captureAiSnapshot: () => void;
  /** Restore the recorded state and clear it */
  undoAiChange: () => void;

  // Layout result (from worker)
  layout: LayoutResult | null;
  isComputing: boolean;
  computeTimeMs: number;
  setLayout: (layout: LayoutResult, timeMs: number) => void;
  setIsComputing: (v: boolean) => void;

  // Manual tile editing (drag-and-drop)
  editMode: boolean;
  toggleEditMode: () => void;
  manualOffsets: Record<number, { dx: number; dy: number }>;
  setManualOffset: (tileId: number, dx: number, dy: number) => void;
  clearManualOffsets: () => void;

  // ── Floor plan (008) ──────────────────────────────────────────────────
  /** null = the single-room app, exactly as before plan mode existed */
  plan: Plan | null;
  /** Rooms, wall mass and seeds derived from `plan`; never persisted */
  derived: DerivedFloors | null;
  activeRoomId: string | null;
  planTool: PlanTool;
  selectedWallId: string | null;
  /** Assembly and location line new walls are drawn with */
  wallStyle: { assemblyId: string; locationLine: LocationLine };
  dimensionMode: 'clear' | 'centerline';
  /** One line shown over the canvas when an edit is refused or needs saying */
  planNotice: string | null;
  /** Open wall ends to highlight after a room could not be placed */
  openEndHighlights: Vec2[];
  /** Last layout per room id */
  roomLayouts: Record<string, LayoutResult>;
  // ── Framing (009) ──
  selectedNodeId: string | null;
  selectNode: (id: string | null) => void;
  /** Wall shown in the framing elevation, or null when it is closed */
  elevationWallId: string | null;
  setElevationWall: (id: string | null) => void;
  /** Add a door or window centred on a wall, at standard rough-opening sizes */
  addOpening: (wallId: string, kind: OpeningKind) => boolean;
  /** Change an opening; refused (with a notice) if it would not fit */
  updateOpening: (id: string, patch: Partial<Opening>, opts?: { quiet?: boolean }) => boolean;
  deleteOpening: (id: string) => void;
  /** Override framing on one wall; `undefined` fields go back to the defaults */
  setWallFraming: (wallId: string, patch: Partial<WallFraming>) => void;
  setFramingDefaults: (patch: Partial<WallFraming>) => void;
  setJunction: (nodeId: string, patch: Partial<Omit<JunctionChoice, 'nodeId'>>) => void;
  /** Plan-space shift of each room's layout coordinates */
  roomOrigins: Record<string, Vec2>;

  convertToPlan: () => void;
  /** Adopt the project and its plan together once the plan can be opened. */
  loadPlan: (plan: Plan, project: SavedPlanProject) => boolean;
  setPlanTool: (tool: PlanTool) => void;
  setActiveRoom: (id: string | null) => void;
  selectWall: (id: string | null) => void;
  setWallStyle: (style: Partial<TileFlowState['wallStyle']>) => void;
  setDimensionMode: (m: 'clear' | 'centerline') => void;
  clearPlanNotice: () => void;
  /** Commit a chain of walls drawn on the canvas; newly closed spaces get rooms */
  addWalls: (points: Vec2[], closed: boolean, toleranceMM: number) => boolean;
  /** Draw a rectangular room of walls between two corners (010 R3) */
  addRoomRect: (a: Vec2, b: Vec2, toleranceMM: number) => boolean;
  /** Start a floor plan with nothing drawn, Room tool ready */
  startEmptyPlan: () => void;
  /** Open one of the Start card's examples */
  loadTemplate: (id: TemplateId) => void;
  /** Bumped whenever a whole new project is put on screen, so the view refits */
  viewEpoch: number;
  /** Start card / help overlay */
  helpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
  /** Place a room at a point; false (with a notice) when nothing encloses it */
  placeRoom: (point: Vec2) => boolean;
  movePlanNode: (id: string, to: Vec2) => void;
  moveWall: (id: string, delta: Vec2) => void;
  deletePlanWall: (id: string) => void;
  setWallAssembly: (wallId: string, assemblyId: string) => void;
  setWallLocationLine: (wallId: string, line: LocationLine) => void;
  flipPlanWall: (wallId: string) => void;
  /** Retype a wall: on its location line, or as a clear length on one side */
  setPlanWallLengthMM: (wallId: string, mm: number, ref: 'location' | 'left' | 'right') => void;
  /** Replace one of the plan's assemblies (layer edits) */
  updateAssembly: (assembly: WallAssembly) => void;
  /** Copy an assembly under a new name and put the wall on the copy */
  saveAssemblyAs: (wallId: string, name: string) => void;
  renameRoom: (id: string, name: string) => void;
  deletePlanRoom: (id: string) => void;
  setRoomExpansionGap: (id: string, mm: number) => void;
  setRoomReferenceWall: (roomId: string, wallId: string | null) => void;
  /** Continue the active room's pattern into another room */
  continuePattern: (intoRoomId: string) => void;
  leavePatternGroup: (roomId: string) => void;
  /** Worker results: layouts keyed by room id; null clears a room */
  setRoomLayouts: (updates: Record<string, LayoutResult | null>, timeMs: number) => void;

  // ── Wall runs (014) ──
  wallRuns: WallRun[];
  activeRunId: string | null;
  /** What the canvas shows: the floor, or the active run's elevation */
  view: 'floor' | 'walls' | 'stairs';
  /** Last layout per run id, from the worker; never persisted */
  runLayouts: Record<string, RunLayout>;
  setView: (view: 'floor' | 'walls' | 'stairs') => void;

  // ── Stairs (042) ──
  stairs: StairFlight[];
  /** 045 — strips at the doorways: a plan's doors, or widths typed in */
  strips: DoorStrip[];
  addStrip: (of: { openingId: string; kind: StripKind } | { length: number }) => boolean;
  setStrip: (id: string, patch: Partial<Pick<DoorStrip, 'kind' | 'length'>>) => void;
  deleteStrip: (id: string) => void;
  activeStairId: string | null;
  /** With a tile each: the one the Tile panel edits */
  stairPart: 'tread' | 'riser';
  setStairPart: (part: 'tread' | 'riser') => void;
  /** Flat drawing or 3D */
  stairView: 'flat' | '3d';
  setStairView: (v: 'flat' | '3d') => void;
  addStair: () => boolean;
  setStair: (id: string, patch: Partial<StairFlight>) => void;
  deleteStair: (id: string) => void;
  setActiveStair: (id: string | null) => void;
  setActiveRun: (id: string | null) => void;
  /** Add a run from a preset and show it; false at the 20-run limit */
  addRun: (preset: RunPresetId) => boolean;
  deleteRun: (id: string) => void;
  renameRun: (id: string, name: string) => void;
  /** Append a panel like the last one; false at 8 panels */
  addPanel: (runId: string) => boolean;
  removePanel: (runId: string, panelId: string) => void;
  movePanel: (runId: string, panelId: string, by: -1 | 1) => void;
  updatePanel: (runId: string, panelId: string, patch: Partial<Omit<WallPanel, 'id' | 'features'>>) => void;
  /** A typical-size feature on a panel; returns its id */
  addFeature: (runId: string, panelId: string, kind: WallFeatureKind) => string | null;
  updateFeature: (runId: string, featureId: string, patch: Partial<Omit<WallFeature, 'id'>>) => void;
  deleteFeature: (runId: string, featureId: string) => void;
  /** 038 — change the run's accent band; the first change makes one */
  setBand: (runId: string, patch: Partial<WallBand>) => void;
  /** 039 — change the bench on a wall; the first change makes one */
  setBench: (runId: string, panelId: string, patch: Partial<WallBench>) => void;
  /** null clears the ledger */
  setStartHeight: (runId: string, mm: number | null) => void;
  setRunAnchor: (runId: string, anchor: RunAnchor | null) => void;
  /** 025 — a set-out card or a check fix: one change to the run, one undo step */
  applyRunChange: (runId: string, change: RunChange) => void;
  /** Worker results; null clears a run's layout */
  setRunLayout: (runId: string, layout: RunLayout | null) => void;
  /** Replace every run (project load); not an undoable edit */
  loadWallRuns: (runs: WallRun[]) => void;
  /** 020 — the open run drawn flat (unfolded) or folded in 3D; a per-browser preference */
  wallView: 'flat' | '3d';
  setWallView: (v: 'flat' | '3d') => void;
  /** 020 — 3D display choices for this session (Cuts / Finish is the shared `look`, 019) */
  wall3d: { floor: boolean; ledger: boolean };
  setWall3d: (patch: Partial<TileFlowState['wall3d']>) => void;
  /** 024 — the floor drawn flat (the canvas) or standing in its room in 3D; a per-browser preference */
  floorView: 'flat' | '3d';
  setFloorView: (v: 'flat' | '3d') => void;
  /** 024 — in a plan, the active room or every room (the dollhouse); session only */
  floor3d: { scope: 'room' | 'plan' };
  setFloor3d: (patch: Partial<TileFlowState['floor3d']>) => void;
  /** 014 R5 — a run of a plan room's walls, linked to them; false when they are not one stretch */
  addRunFromPlan: (roomId: string, wallIds: string[]) => boolean;

  // Project persistence
  projectId: string | null;
  projectName: string;
  setProjectId: (id: string | null) => void;
  setProjectName: (name: string) => void;

  // ── 016: shower floor ──
  /** Set or remove (null) the floor's shower — one undo step; keeps the grate set-out's anchor in step */
  setShower: (shower: ShowerFloor | null) => void;
  /** 039 — change how the shower's curb is tiled; the first change makes it */
  setCurbTile: (patch: Partial<CurbTile>) => void;
  /** 044 — heating under the floor being edited, its keep-outs in that room's coordinates; the first call turns it on. */
  setHeat: (patch: Partial<HeatSpec>) => void;
  /** Move a centre drain (a drag's end, "Centre the drain") — with its anchor, one undo step */
  moveDrain: (at: Vec2) => void;
  /** Step 1 "Shower floor": a 60 × 36 in floor (when it is a rectangle) with a centre drain — one undo step */
  makeShowerFloor: () => void;
}

// ─── Default Values ───────────────────────────────────────────────────────────

/** A new project (an example, an empty plan): no wall runs, and nothing of the last one to go back to (033). */
const NEW_PROJECT = {
  wallRuns: [] as WallRun[], activeRunId: null, view: 'floor' as const, runLayouts: {}, stairs: [] as StairFlight[], strips: [] as DoorStrip[], activeStairId: null, stairPart: 'tread' as const,
  mix: null, baseboard: null, baseNotice: null, shapePast: [] as Design[], shapeFuture: [] as Design[], aiSnapshot: null, shapeProposal: null, manualOffsets: {}, interacting: false,
};

/**
 * 017 — the room as the layout sees it: with the border and rug attached on a
 * single room (a plan's active room already carries its own, 031). The worker, the set-out cards and the
 * check all lay this, so they agree on the field.
 */
export function layoutRoom(s: { room: Room; mix: RoomMix | null; baseboard?: Baseboard | null; plan: Plan | null }): Room {
  if (s.plan) return s.room;
  const base = roomBase(s.room, s.baseboard); // 041
  const mix = s.mix && (s.mix.border || s.mix.inlay) ? s.mix : null;
  return mix || base ? { ...s.room, ...(mix ? { mix } : {}), ...(base ? { base } : {}) } : s.room;
}

/** The border and rug of the floor being edited: the single room's, or the active plan room's (room coordinates). */
export function activeMix(s: { room: Room; mix: RoomMix | null; plan: Plan | null }): RoomMix | null {
  return s.plan ? s.room.mix ?? null : s.mix;
}

/** Smallest outline we accept: below this it is a stray click, not a room. */
const MIN_SHAPE_AREA_MM2 = 10_000; // 100 mm × 100 mm

/** Build a Room from an outline, keeping width/height as its bounding box. */
function roomFromShape(shape: RoomShape, prev?: Room): Room {
  const { shape: normalized, width, height } = normalizeShape(shape);
  return keepShower({ width, height, shape: normalized }, prev, shape);
}

/**
 * 016 — an outline edit keeps the shower. A centre drain is a point, so it
 * moves with the outline when normalising shifts it (as a point anchor does).
 */
function keepShower(next: Room, prev?: Room, raw?: RoomShape): Room {
  const shower = prev?.shower;
  const points = raw ? [raw.boundary, ...raw.holes].flatMap((p) => p.vertices) : [];
  const dx = raw ? -Math.min(...points.map((v) => v.x)) : 0;
  const dy = raw ? -Math.min(...points.map((v) => v.y)) : 0;
  if (prev?.heat) next = { ...next, heat: moveHeat(prev.heat, dx, dy) }; // 044 — and the heating its keep-outs
  if (!shower) return next;
  if (prev.curbTile) next = { ...next, curbTile: prev.curbTile };
  if (shower.drain.kind !== 'centre' || !raw) return { ...next, shower };
  const at = { x: shower.drain.at.x + dx, y: shower.drain.at.y + dy };
  return { ...next, shower: { ...shower, drain: { ...shower.drain, at } } };
}

/** The room's outline, falling back to the implicit rectangle. */
function shapeOf(room: Room): RoomShape {
  return room.shape ?? rectShape(room.width, room.height);
}

/**
 * The single-room fields the existing panels read, as views of the active
 * room. This is the seam that lets TilePanel, OptimizationPanel and StatsPanel
 * work in plan mode without knowing plans exist.
 */
function activeView(
  plan: Plan,
  derived: DerivedFloors,
  activeRoomId: string | null,
  roomLayouts: Record<string, LayoutResult>,
  fallback: { room: Room; tileConfig: TileConfig; alignment: AlignmentMode; optimizationConfig: OptimizationConfig }
) {
  const room = roomById(plan, activeRoomId);
  // With no floor to show, the last room's stays for its size — without its features,
  // which would otherwise be drawn and edited as this room's (031).
  const { mix: _m, shower: _s, curbTile: _c, wallLine: _w, base: _b, heat: _h, ...plain } = fallback.room;
  if (!room) return { layout: null, room: plain };
  const settings = settingsOf(plan, room);
  const d = derived.rooms.get(room.id);
  const lr = d ? toLayoutRoom(d, room) : null;
  return {
    room: lr?.room ?? plain,
    tileConfig: settings.tileConfig,
    alignment: settings.alignment,
    optimizationConfig: { ...fallback.optimizationConfig, weights: settings.weights },
    layout: roomLayouts[room.id] ?? null,
  };
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useTileFlowStore = create<TileFlowState>()(
  subscribeWithSelector((set, get) => {
    /** 041 — a new outline, the baseboard's left-out walls and gaps still on their own walls. */
    const setOutline = (room: Room, extra: Partial<TileFlowState> = {}) => {
      const s = get();
      const kept = s.baseboard && carryBaseWalls(s.baseboard, shapeOf(s.room).boundary, shapeOf(room).boundary);
      set({
        room,
        ...extra,
        ...(kept ? { baseboard: kept.baseboard, baseNotice: kept.lost ? 'A wall that was left out, or had a gap, changed with the outline. Check the baseboard’s walls.' : s.baseNotice } : {}),
      });
    };
    const { asOneStep, withHistory, beginDrag, endDrag } = createHistory(get, set);

    /**
     * Adopt a new plan: derive its rooms, re-centre room seeds so they follow
     * their walls, and refresh the active-room view. Refuses (returning false,
     * with a notice) a plan the derivation could not make sense of.
     */
    const commitPlan = (next: Plan, opts: { project?: SavedPlanProject } = {}): boolean => {
      const issues = validatePlan(next);
      if (issues.length > 0) {
        set({ planNotice: issues[0].message });
        return false;
      }

      // 039 — with the benches of its linked walls: their footprint is not floor tile.
      const derived = withBenches(deriveFloors(next), next, opts.project?.wallRuns ?? get().wallRuns);
      // Placement points stay put unless a wall reaches them — except mid-drag,
      // where one mouse move can carry a wall well past a point, so rooms are
      // kept centred on their floors until the drag ends.
      const dragging = get().interacting;
      const plan: Plan = refreshBaseWalls(refreshShowerWalls(
        {
          ...next,
          rooms: next.rooms.map((r) => {
            const d = derived.rooms.get(r.id);
            const seed = dragging && d?.status === 'ok' ? d.labelPoint : derived.seeds.get(r.id);
            return seed ? { ...r, seed } : r;
          }),
        },
        derived.rooms
      ), derived.rooms);

      const s = get();
      // 031 — a curb or drain whose wall this edit took away is said once here, and stays marked on its room.
      const lostNow = dragging || opts.project ? null : newlyLost(plan, derived, s.plan, s.derived);
      const activeRoomId =
        !opts.project && s.activeRoomId && plan.rooms.some((r) => r.id === s.activeRoomId)
          ? s.activeRoomId
          : plan.rooms[0]?.id ?? null;
      const roomOrigins: Record<string, Vec2> = {};
      for (const r of plan.rooms) {
        const d = derived.rooms.get(r.id);
        const lr = d && toLayoutRoom(d, r);
        if (lr) roomOrigins[r.id] = lr.origin;
      }
      const roomLayouts = opts.project ? {} : s.roomLayouts;
      const view = activeView(plan, derived, activeRoomId, roomLayouts, s);
      const runs = syncRuns(plan, derived, opts.project?.wallRuns ?? s.wallRuns);
      set({
        ...(opts.project && {
          ...opts.project,
          shapePast: [],
          shapeFuture: [],
          aiSnapshot: null,
          shapeProposal: null,
          manualOffsets: {},
          interacting: false,
          activeRunId: opts.project.wallRuns[0]?.id ?? null,
          stairs: opts.project.stairs ?? [],
          strips: opts.project.strips ?? [],
          activeStairId: opts.project.stairs?.[0]?.id ?? null,
          stairPart: 'tread' as const,
          view: 'floor' as const,
          runLayouts: {},
          roomLayouts,
          selectedWallId: null,
          draft: null,
          viewEpoch: s.viewEpoch + 1,
        }),
        plan,
        derived,
        activeRoomId,
        roomOrigins,
        planNotice: lostNow,
        ...view,
        ...runs,
      });
      return true;
    };

    /**
     * Linked panels (014 R5) after a plan edit: each stores the width its wall
     * now gives it, so it keeps that width if the wall goes; a panel whose wall
     * or room is gone is unlinked, said once. Mid-drag a room can open for a
     * moment, so nothing is unlinked until the drag is over.
     */
    const syncRuns = (plan: Plan, derived: DerivedFloors, runs: WallRun[]): Partial<TileFlowState> => {
      if (!runs.some((r) => r.panels.some((p) => p.source))) return {};
      const dragging = get().interacting;
      let changed = false;
      const unlinked: string[] = [];
      const next = runs.map((run) => {
        if (!run.panels.some((p) => p.source)) return run;
        const { run: resolved, lost } = resolveRun(run, plan, derived);
        // A room that is no longer enclosed takes every linked wall with it: say that once.
        const linked = run.panels.filter((p) => p.source).length;
        if (!dragging && lost.length > 1 && lost.length === linked) unlinked.push(`the walls of ${run.name}`);
        const panels = run.panels.map((p, i) => {
          if (!p.source) return p;
          if (lost.includes(p.id)) {
            if (dragging) return p;
            changed = true;
            if (!(lost.length > 1 && lost.length === linked)) unlinked.push(`wall ${i + 1} of ${run.name}`);
            const { source: _gone, ...rest } = p;
            return rest;
          }
          const width = resolved.panels[i].width;
          if (Math.abs(width - p.width) < 1e-6) return p;
          changed = true;
          return { ...p, width };
        });
        return changed ? { ...run, panels } : run;
      });
      if (!changed) return {};
      return {
        wallRuns: next,
        ...(unlinked.length
          ? {
              planNotice: `${unlinked.join(', ').replace(/^./, (c) => c.toUpperCase())} ${
                unlinked.length > 1 || unlinked[0].startsWith('the walls') ? 'are' : 'is'
              } no longer in the plan — kept at the last width.`,
            }
          : {}),
      };
    };

    /**
     * Give every enclosed space that has no room a room of its own (010 R4).
     * Used after walls are added — never after a delete, where a merged space
     * is the user's call (the rooms are flagged redundant instead).
     */
    const withAutoRooms = (plan: Plan): { plan: Plan; added: string[] } => {
      const derived = deriveFloors(plan);
      const taken = (p: Vec2) =>
        plan.rooms.some((r) => {
          const d = derived.rooms.get(r.id);
          return Boolean(d?.finishBoundary && pointInPolygon(p, d.finishBoundary));
        });
      const template = roomById(plan, get().activeRoomId) ?? plan.rooms[plan.rooms.length - 1];
      const s = get();
      const settings = template
        ? settingsOf(plan, template)
        : { tileConfig: s.tileConfig, alignment: s.alignment, weights: s.optimizationConfig.weights };
      let next = plan;
      const added: string[] = [];
      for (const region of enclosedRegions(plan)) {
        if (taken(region.point)) continue;
        // A room whose seed sits in this region (e.g. not enclosed a moment ago) already owns it.
        if (plan.rooms.some((r) => pointInPolygon(r.seed, region.ring))) continue;
        const id = newId('r');
        added.push(id);
        next = {
          ...next,
          rooms: [
            ...next.rooms,
            {
              id,
              name: nextRoomName(next),
              seed: region.point,
              holes: [],
              expansionGap: template?.expansionGap ?? 0,
              ...settings,
              tileConfig: { ...settings.tileConfig },
              weights: { ...settings.weights },
            },
          ],
        };
      }
      return { plan: next, added };
    };

    /** Put a step back: re-derive a plan, or return to the single room. */
    const restore = (entry: Design) => {
      const was = get();
      const runs = entry.wallRuns;
      const activeRunId = runs.some((r) => r.id === was.activeRunId) ? was.activeRunId : runs[0]?.id ?? null;
      const flights = entry.stairs;
      const activeStairId = flights.some((f) => f.id === was.activeStairId) ? was.activeStairId : flights[0]?.id ?? null;
      // A wall that is no longer there cannot stay selected.
      const gone = (id: string | null, list?: { id: string }[]) => Boolean(id && !list?.some((x) => x.id === id));
      set({
        ...entry,
        baseNotice: null,
        plan: was.plan,
        activeRunId,
        activeStairId,
        // The Wall tool stays ready for the next wall.
        draft: entry.plan && was.planTool === 'wall' ? { kind: 'walls' as const, points: [] } : null,
        ...((was.view === 'walls' && !activeRunId) || (was.view === 'stairs' && !activeStairId) ? { view: 'floor' as const } : {}),
        ...(gone(was.selectedWallId, entry.plan?.walls) ? { selectedWallId: null } : {}),
        ...(gone(was.elevationWallId, entry.plan?.walls) ? { elevationWallId: null } : {}),
        ...(gone(was.selectedNodeId, entry.plan?.nodes) ? { selectedNodeId: null } : {}),
      });
      if (entry.plan) {
        commitPlan(entry.plan);
      } else {
        set({
          plan: null,
          derived: null,
          activeRoomId: null,
          roomLayouts: {},
          roomOrigins: {},
          planTool: 'select',
          // Only a changed room invalidates the floor's layout. Undoing a wall
          // run edit (014) leaves the room as it was, and the worker — which
          // re-lays on a room change — would never put a cleared layout back.
          ...(same(unheated(entry.room), unheated(was.room)) && !was.plan ? {} : { layout: null }),
        });
      }
      show(was);
    };

    /**
     * 033 AC-1.4 — the floor and the walls share one history. When undo changed
     * only the one that is not on screen, go there: otherwise it looks as if
     * nothing happened.
     */
    const show = (was: TileFlowState) => {
      const s = get();
      const floor = !sameFloor(was, s);
      const runs = !same(was.wallRuns, s.wallRuns);
      const looks = Object.keys({ ...was.finishes.tiles, ...s.finishes.tiles }).filter((k) => !same(was.finishes.tiles[k], s.finishes.tiles[k]));
      if (looks.length > 0) s.setLook('finish');
      // 042 — a flight's change shows on the flight; a look it uses is seen there already.
      const flight = s.stairs.find((f) => !same(f, was.stairs.find((x) => x.id === f.id)));
      if (!same(was.stairs, s.stairs)) {
        if (!floor && !runs && flight && (s.view !== 'stairs' || s.activeStairId !== flight.id)) s.setActiveStair(flight.id);
        return;
      }
      if (s.view === 'stairs' && !floor && !runs) return;
      const onFloor = floor || looks.some((k) => !k.startsWith('w:'));
      const onWalls = runs || looks.some((k) => k.startsWith('w:'));
      if (onFloor === onWalls) return;
      if (onFloor) {
        if (s.view !== 'floor') s.setView('floor');
        return;
      }
      // The run that changed; a run that went away leaves the view where it is.
      const run = runs ? s.wallRuns.find((r) => !same(r, was.wallRuns.find((x) => x.id === r.id))) : s.wallRuns.find((r) => r.id === s.activeRunId);
      if (run && (s.view !== 'walls' || run.id !== s.activeRunId)) s.setActiveRun(run.id);
    };

    /** The run the tile setters write to: the active one, while the walls view shows. */
    const targetRun = (): WallRun | undefined => {
      const s = get();
      return s.view === 'walls' ? s.wallRuns.find((r) => r.id === s.activeRunId) : undefined;
    };
    /** The tile the setters are editing — a run's, or the floor's. */
    const targetTile = (): TileConfig => stairTile(get()) ?? targetRun()?.tileConfig ?? get().tileConfig;

    const editRuns = (fn: (runs: WallRun[]) => WallRun[]) => set({ wallRuns: fn(get().wallRuns) });
    const editRun = (runId: string, fn: (r: WallRun) => WallRun) =>
      editRuns((runs) => mapRun(runs, runId, (r) => pruneAnchor(tidyCorners(fn(r)))));

    /**
     * In the walls view the tile settings belong to the active run. Returns
     * true when it took the patch, so the floor (and its worker) never sees a
     * wall's tile.
     */
    const patchRun = (patch: SettingsPatch): boolean => {
      const run = targetRun();
      if (!run) return false;
      editRun(run.id, (r) => ({
        ...r,
        ...(patch.tileConfig ? { tileConfig: { ...r.tileConfig, ...patch.tileConfig } } : {}),
        ...(patch.alignment ? { alignment: patch.alignment } : {}),
        ...(patch.weights ? { weights: { ...r.weights, ...patch.weights } } : {}),
      }));
      return true;
    };

    /** 042 — likewise the open flight's: its tile, or its risers' own. */
    const patchStair = (patch: SettingsPatch): boolean => {
      const f = activeStair(get());
      if (!f) return false;
      const { stairs } = get();
      const own = onRiserTile(get(), f);
      const tile = patch.tileConfig ? { ...(own ? f.riserTile! : f.tileConfig), ...patch.tileConfig } : null;
      const next = withStair(f, { ...(tile ? (own ? { riserTile: tile } : { tileConfig: tile }) : {}), ...(patch.alignment ? { align: ALIGN[patch.alignment] } : {}) });
      set({ stairs: stairs.map((x) => (x.id === f.id ? next : x)) });
      return true;
    };

    /** Settings setters write through to the open flight or run, else the active room (or its group). */
    const patchActive = (patch: SettingsPatch): boolean => {
      if (patchStair(patch) || patchRun(patch)) return true;
      const { plan, activeRoomId } = get();
      if (!plan) return false;
      if (activeRoomId) commitPlan(patchSettings(plan, activeRoomId, patch));
      return true;
    };

    return withHistory({
    asOneStep,
    // Room
    room: DEFAULT_ROOM,
    system: 'imperial' as MeasurementSystem,

    setSystem: (s: MeasurementSystem) => set({ system: s }),

    // Width/height only drive the room while it is a plain rectangle; once an
    // outline is drawn they report its bounding box and the outline rules.
    setRoomWidthMM: (wMM: number) => {
      const { room } = get();
      if (room.shape) return;
      set({ room: { ...room, width: wMM } });
    },

    setRoomHeightMM: (hMM: number) => {
      const { room } = get();
      if (room.shape) return;
      set({ room: { ...room, height: hMM } });
    },

    // ── Layout anchor (011 R3) ─────────────────────────────────────────
    anchorNotice: null,
    setAnchorNotice: (text) => set({ anchorNotice: text }),
    anchorPicking: false,
    setAnchorPicking: (on) => set({ anchorPicking: on }),
    setLayoutAnchor: (anchor) => {
      const { room, alignment, plan, activeRoomId, derived, roomOrigins } = get();
      // In a plan, anchors arrive in the active room's layout coordinates (what
      // the canvas tool and marker work in) and are stored in plan space on the
      // plan room: points move by the room's origin, cut-out numbers drop the
      // free-standing islands the layout room lists first.
      if (plan) {
        const pr = plan.rooms.find((r) => r.id === activeRoomId);
        const d = activeRoomId ? derived?.rooms.get(activeRoomId) : undefined;
        if (!pr || !d) return;
        if (pr.groupId && anchor) {
          set({ anchorNotice: 'Rooms in a pattern group share one layout — leave the group to anchor this room on its own.' });
          return;
        }
        const islands = d.holes.length - pr.holes.length;
        const o = (activeRoomId && roomOrigins[activeRoomId]) || { x: 0, y: 0 };
        let planAnchor: LayoutAnchor | undefined;
        if (anchor?.kind === 'point') planAnchor = { kind: 'point', at: { x: anchor.at.x + o.x, y: anchor.at.y + o.y } };
        else if (anchor) {
          if (anchor.hole < islands) {
            set({ anchorNotice: 'That is a free-standing wall, not a cut-out — anchor on a cut-out or a spot on the floor.' });
            return;
          }
          if (anchor.hole >= d.holes.length) {
            set({ anchorNotice: 'That is a bench from the walls, not a cut-out — anchor on a cut-out or a spot on the floor.' });
            return;
          }
          planAnchor = { ...anchor, hole: anchor.hole - islands };
        }
        commitPlan({ ...plan, rooms: plan.rooms.map((r) => (r.id === pr.id ? { ...r, anchor: planAnchor } : r)) });
        set({ anchorNotice: null });
        if (anchor && alignment === 'optimize') {
          get().setAlignment('center-tile');
          set({ anchorNotice: 'Switched to Centre a tile — the anchor sets the layout out from that feature.' });
        }
        return;
      }
      // A point on a plain rectangle stays on the room, so the rectangle stays a
      // rectangle; anything on a cut-out lives on the outline that holds it.
      if (!room.shape) {
        set({ room: { ...room, anchor: anchor?.kind === 'point' ? anchor : undefined }, anchorNotice: null });
      } else {
        const { anchor: _old, ...rest } = room.shape;
        set({ room: { ...room, shape: anchor ? { ...rest, anchor } : rest }, anchorNotice: null });
      }
      // An anchor only means something to the fixed alignments; on Least waste
      // it would change nothing visible and look broken (AC-3.4).
      if (anchor && alignment === 'optimize') {
        get().setAlignment('center-tile');
        set({ anchorNotice: 'Switched to Centre a tile — the anchor sets the layout out from that feature.' });
      }
    },
    setFullTilesFromEdge: (on) => {
      const { room, plan, activeRoomId } = get();
      if (plan) {
        const pr = plan.rooms.find((r) => r.id === activeRoomId);
        if (pr?.anchor?.kind !== 'hole-edge') return;
        commitPlan({ ...plan, rooms: plan.rooms.map((r) => (r.id === pr.id ? { ...r, anchor: { ...pr.anchor as Extract<LayoutAnchor, { kind: 'hole-edge' }>, fullTilesFromEdge: on } } : r)) });
        return;
      }
      const a = room.shape?.anchor;
      if (!room.shape || a?.kind !== 'hole-edge') return;
      set({ room: { ...room, shape: { ...room.shape, anchor: { ...a, fullTilesFromEdge: on } } } });
    },

    resizeRoomRect: (wMM: number, hMM: number) => {
      const { room } = get();
      if (room.shape) return;
      set({ room: { ...room, width: wMM, height: hMM } });
    },

    // ── Drawn room outline ────────────────────────────────────────────
    draft: null,
    selectedWall: null,
    interacting: false,

    beginVertexDrag: beginDrag,
    endVertexDrag: endDrag,

    startDraw: (kind) => set({ draft: { kind, points: [] }, editMode: false, planNotice: null }),

    addDraftPoint: (pt) => {
      const { draft } = get();
      if (!draft) return;
      set({ draft: { ...draft, points: [...draft.points, pt] } });
    },

    removeLastDraftPoint: () => {
      const { draft } = get();
      if (!draft || draft.points.length === 0) return;
      set({ draft: { ...draft, points: draft.points.slice(0, -1) } });
    },

    cancelDraft: () =>
      set((s) => ({
        draft: s.draft?.kind === 'walls' ? { kind: 'walls', points: [] } : null,
      })),

    commitDraft: () => {
      const { draft, room, plan, activeRoomId } = get();
      if (draft?.kind === 'walls') {
        // Enter/Esc end a wall chain without closing it; the tool stays live
        // for the next chain.
        const ok = draft.points.length >= 2 && get().addWalls(draft.points, false, 0);
        if (ok || draft.points.length < 2) set({ draft: { kind: 'walls', points: [] } });
        return ok;
      }
      if (!draft || draft.points.length < 3) return false;

      const ring: Polygon = { vertices: draft.points.map((p) => ({ ...p })) };
      if (polygonArea(ring) < MIN_SHAPE_AREA_MM2) return false;

      // In a plan, a cut-out belongs to the active room, in plan coordinates.
      if (plan && draft.kind === 'hole') {
        if (!activeRoomId) return false;
        const ok = commitPlan({
          ...plan,
          rooms: plan.rooms.map((r) =>
            r.id === activeRoomId ? { ...r, holes: [...r.holes, ring] } : r
          ),
        });
        if (ok) set({ draft: null });
        return ok;
      }


      if (draft.kind === 'boundary') {
        setOutline(roomFromShape({ boundary: ring, holes: [] }, room), { draft: null });
      } else {
        const current = shapeOf(room);
        set({
          room: roomFromShape({ ...current, holes: [...current.holes, ring] }, room),
          draft: null,
        });
      }
      return true;
    },

    setRoomShape: (shape) => {
      const { room } = get();
      setOutline(shape ? roomFromShape(shape, room) : keepShower({ width: room.width, height: room.height }, room));
    },

    shapeProposal: null,

    // Normalised on the way in, so the ghost is drawn in the same coordinate
    // space as the committed room rather than wherever the model's numbers
    // happened to start. Area and perimeter are unaffected by the shift, so the
    // summary the user reads before accepting is the one they get after.
    setShapeProposal: (proposal) =>
      set({
        shapeProposal: proposal
          ? { ...proposal, shape: normalizeShape(proposal.shape).shape }
          : null,
      }),

    // Goes through setRoomShape rather than assigning `room`: that is what
    // buys normalization, one undo entry and a worker recompute, and it is why
    // an applied proposal behaves exactly like a hand-drawn outline (AC-3.4).
    applyShapeProposal: () => {
      const { shapeProposal, setRoomShape } = get();
      if (!shapeProposal) return;
      setRoomShape(shapeProposal.shape);
      set({ shapeProposal: null, selectedWall: null });
    },

    moveShapeVertex: (ring, index, to) => {
      const { room } = get();
      const current = shapeOf(room);
      const next: RoomShape =
        ring === 0
          ? { ...current, boundary: moveVertex(current.boundary, index, to) }
          : {
              ...current,
              holes: current.holes.map((h, i) =>
                i === ring - 1 ? moveVertex(h, index, to) : h
              ),
            };

      setOutline(roomFromShape(next, room));
    },

    setShapeWallLength: (wallIndex, lengthMM) => {
      const { room } = get();
      const current = shapeOf(room);
      set({
        room: roomFromShape({
          ...current,
          boundary: setWallLength(current.boundary, wallIndex, lengthMM),
        }, room),
      });
    },

    deleteShapeVertex: (ring, index) => {
      const { room } = get();
      const current = shapeOf(room);

      const next: RoomShape =
        ring === 0
          ? { ...current, boundary: deleteVertex(current.boundary, index) }
          : {
              ...current,
              holes: current.holes.map((h, i) =>
                i === ring - 1 ? deleteVertex(h, index) : h
              ),
            };

      // A corner of a cut-out going can take an edge anchor's edge with it.
      if (ring > 0) {
        const { anchor, cleared } = anchorAfterHoleVertexDeleted(
          current.anchor, ring - 1, index, current.holes[ring - 1]?.vertices.length ?? 0
        );
        const { anchor: _a, ...rest } = next;
        set({
          room: roomFromShape(anchor ? { ...rest, anchor } : rest, room),
          anchorNotice: cleared ? 'Anchor removed — its edge changed.' : get().anchorNotice,
        });
        return;
      }
      setOutline(roomFromShape(next, room));
    },

    deleteHole: (holeIndex) => {
      const { room, plan, activeRoomId } = get();
      if (plan) {
        const pr = plan.rooms.find((r) => r.id === activeRoomId);
        const { anchor, cleared } = anchorAfterHoleDeleted(pr?.anchor, holeIndex);
        commitPlan({
          ...plan,
          rooms: plan.rooms.map((r) =>
            r.id === activeRoomId ? { ...r, anchor, holes: r.holes.filter((_, i) => i !== holeIndex) } : r
          ),
        });
        if (cleared) set({ anchorNotice: `Anchor removed with cut-out ${holeIndex + 1}.` });
        return;
      }
      const current = shapeOf(room);
      const { anchor, cleared } = anchorAfterHoleDeleted(current.anchor, holeIndex);
      const { anchor: _a, ...rest } = current;
      set({
        room: roomFromShape({
          ...rest,
          ...(anchor ? { anchor } : {}),
          holes: current.holes.filter((_, i) => i !== holeIndex),
        }, room),
        anchorNotice: cleared ? `Anchor removed with cut-out ${holeIndex + 1}.` : get().anchorNotice,
      });
    },

    setSelectedWall: (index) => set({ selectedWall: index }),

    setReferenceWall: (index) => {
      const { room } = get();
      if (!room.shape) return;
      set({
        room: {
          ...room,
          shape: { ...room.shape, referenceWall: index ?? undefined },
        },
        selectedWall: index,
      });
    },

    resetToRect: () => {
      const { room } = get();
      if (!room.shape) return;
      setOutline(keepShower({ width: room.width, height: room.height }, room), { draft: null, selectedWall: null });
    },

    shapePast: [],
    shapeFuture: [],

    undoShape: () => {
      const s = get();
      // While drawing, the last thing done is the last corner placed.
      if (s.draft && s.draft.points.length > 0) return s.removeLastDraftPoint();
      // Mid-drag the design is between two steps: wait for the drag to end.
      if (s.shapePast.length === 0 || s.interacting) return;
      const entry = s.shapePast[s.shapePast.length - 1];
      set({
        shapePast: s.shapePast.slice(0, -1),
        shapeFuture: [designOf(s), ...s.shapeFuture].slice(0, HISTORY_LIMIT),
      });
      restore(entry);
    },

    redoShape: () => {
      const s = get();
      if (!canRedo(s) || s.interacting) return;
      const entry = s.shapeFuture[0];
      set({
        shapeFuture: s.shapeFuture.slice(1),
        shapePast: [...s.shapePast, designOf(s)].slice(-HISTORY_LIMIT),
      });
      restore(entry);
    },

    // Tile config
    tileConfig: DEFAULT_TILE,

    setTileSizeMM: (wMM: number, hMM: number) => {
      // A hexagon has one size, across the flats (013 AC-1.4); Versailles one module (017).
      if (targetTile().pattern === 'hexagon' || targetTile().pattern === 'versailles') hMM = wMM;
      if (patchActive({ tileConfig: { width: wMM, height: hMM } })) return;
      set({
        tileConfig: { ...get().tileConfig, width: wMM, height: hMM },
      });
    },

    setGroutMM: (gMM: number) => {
      if (patchActive({ tileConfig: { grout: gMM } })) return;
      set({
        tileConfig: { ...get().tileConfig, grout: gMM },
      });
    },

    setPattern: (p: PatternType) => {
      // Choosing hexagon squares the size up: the size across the flats is
      // the tile's one dimension (013 AC-1.4).
      const { width } = targetTile();
      const patch = p === 'hexagon' || p === 'versailles' ? { pattern: p, height: width } : { pattern: p };
      if (patchActive({ tileConfig: patch })) return;
      set({ tileConfig: { ...get().tileConfig, ...patch } });
    },

    setPatternOption: (patch) => {
      if (patchActive({ tileConfig: patch })) return;
      set({ tileConfig: { ...get().tileConfig, ...patch } });
    },

    mix: null,
    setMix: (raw) => {
      const mix = raw && (raw.border || raw.inlay) ? raw : null;
      const { plan, activeRoomId, roomOrigins } = get();
      if (!plan) {
        set({ mix });
        return;
      }
      // 031 — a plan room keeps its own, the rug in plan space. One undo step.
      const o = activeRoomId ? roomOrigins[activeRoomId] : undefined;
      if (!o) return;
      commitPlan({
        ...plan,
        rooms: plan.rooms.map((r) => {
          if (r.id !== activeRoomId) return r;
          const { mix: _old, ...rest } = r;
          return mix ? { ...rest, mix: moveMix(mix, o.x, o.y) } : rest;
        }),
      });
    },

    baseboard: null,
    baseNotice: null,
    setBaseboard: (baseboard) => {
      const { plan, activeRoomId } = get();
      set({ baseNotice: null });
      if (!plan) {
        set({ baseboard: baseboard as Baseboard | null });
        return;
      }
      commitPlan({
        ...plan,
        rooms: plan.rooms.map((r) => {
          if (r.id !== activeRoomId) return r;
          const { baseboard: _old, ...rest } = r;
          return baseboard ? { ...rest, baseboard: baseboard as Baseboard<WallRef> } : rest;
        }),
      });
    },

    setTileOrientation: (orientation: 'horizontal' | 'vertical') => {
      const { width, height } = targetTile();
      const landscape = width >= height;
      const wantLandscape = orientation === 'horizontal';
      if (landscape !== wantLandscape) {
        if (patchActive({ tileConfig: { width: height, height: width } })) return;
        set({
          tileConfig: { ...get().tileConfig, width: height, height: width },
        });
      }
    },

    // Alignment
    alignment: 'optimize' as AlignmentMode,
    setAlignment: (a: AlignmentMode) => {
      if (patchActive({ alignment: a })) return;
      set({ alignment: a });
    },

    // Optimization
    optimizationConfig: { ...DEFAULT_OPTIMIZATION_CONFIG },

    setAlpha: (a: number) => {
      if (patchActive({ weights: { alpha: a } })) return;
      set({
        optimizationConfig: {
          ...get().optimizationConfig,
          weights: { ...get().optimizationConfig.weights, alpha: a },
        },
      });
    },

    setBeta: (b: number) => {
      if (patchActive({ weights: { beta: b } })) return;
      set({
        optimizationConfig: {
          ...get().optimizationConfig,
          weights: { ...get().optimizationConfig.weights, beta: b },
        },
      });
    },

    // Sidebar (011) — a per-browser preference, so localStorage, not the project.
    sidebarWidth: clampSidebarWidth(readPref(SIDEBAR_WIDTH_KEY, SIDEBAR_DEFAULT_WIDTH)),
    sidebarHidden: readPref(SIDEBAR_HIDDEN_KEY, 0) === 1,
    setSidebarWidth: (px) => {
      const width = clampSidebarWidth(px);
      writePref(SIDEBAR_WIDTH_KEY, width);
      set({ sidebarWidth: width });
    },
    showCutLabels: readPref(CUT_LABELS_KEY, 0) === 1,
    setShowCutLabels: (on) => {
      writePref(CUT_LABELS_KEY, on ? 1 : 0);
      set({ showCutLabels: on });
    },
    look: readPref(LOOK_KEY, 0) === 1 ? 'finish' : 'cuts',
    setLook: (look) => {
      writePref(LOOK_KEY, look === 'finish' ? 1 : 0);
      set({ look });
    },
    finishes: EMPTY_FINISHES,
    setFinish: (key, patch) => set((s) => ({ finishes: setFinishIn(s.finishes, key, patch) })),
    lastBrief: null,
    setLastBrief: (brief) => set({ lastBrief: brief }),
    toggleSidebar: () => {
      const hidden = !get().sidebarHidden;
      writePref(SIDEBAR_HIDDEN_KEY, hidden ? 1 : 0);
      set({ sidebarHidden: hidden });
    },

    // Cost estimator prices (005) — session only, never persisted
    estimatePrices: { imperial: {}, metric: {} },
    estimateTileUnit: 'area',
    estimateCurrency: '$',
    setEstimatePrice: (key, value) => {
      const { estimatePrices, system } = get();
      const forSystem = { ...estimatePrices[system] };
      if (value === null) delete forSystem[key];
      else forSystem[key] = value;
      set({ estimatePrices: { ...estimatePrices, [system]: forSystem } });
    },
    // A price per ft² is not a price per tile: switching the basis drops a
    // typed tile price rather than carrying the number across.
    setEstimateTileUnit: (unit) => {
      const { estimateTileUnit, estimatePrices } = get();
      if (unit === estimateTileUnit) return;
      const clear = (p: Partial<Record<EstimatePriceKey, number>>) => { const { tile: _drop, ...rest } = p; return rest; };
      set({
        estimateTileUnit: unit,
        estimatePrices: { imperial: clear(estimatePrices.imperial), metric: clear(estimatePrices.metric) },
      });
    },
    setEstimateCurrency: (symbol) => set({ estimateCurrency: symbol }),
    boxSizes: {},
    setBoxSize: (key, pieces) =>
      set((s) => {
        const next = { ...s.boxSizes };
        if (pieces && pieces >= 1) next[key] = Math.round(pieces);
        else delete next[key];
        return { boxSizes: next };
      }),

    // Layout assistant undo (003)
    aiSnapshot: null,

    captureAiSnapshot: () => {
      const { room, tileConfig, alignment, optimizationConfig, plan } = get();
      set({ aiSnapshot: { room, tileConfig, alignment, optimizationConfig, plan } });
    },

    undoAiChange: () => {
      const { aiSnapshot: snap, plan, room } = get();
      if (!snap) return;
      set({ aiSnapshot: null });

      // Converted to or from a floor plan since: the snapshot describes a
      // different kind of state, and applying it would tear one half off.
      if (Boolean(snap.plan) !== Boolean(plan)) return;

      if (snap.plan) {
        // The plan holds every room's settings, so this restores whatever the
        // tools changed; `commitPlan` refreshes the active-room view from it.
        commitPlan(snap.plan);
        return;
      }

      if (!same(room, snap.room)) set({ draft: null, selectedWall: null });
      set({
        room: snap.room,
        tileConfig: snap.tileConfig,
        alignment: snap.alignment,
        optimizationConfig: snap.optimizationConfig,
      });
    },

    // Layout
    layout: null,
    isComputing: false,
    computeTimeMs: 0,

    // A tile's id is its index in the layout that produced it, so a recompute
    // hands the same ids to entirely different tiles. Nudges from the previous
    // layout have to go with it, or they reappear on unrelated tiles.
    setLayout: (layout: LayoutResult, timeMs: number) =>
      set((s) => ({
        layout,
        isComputing: false,
        computeTimeMs: timeMs,
        manualOffsets:
          Object.keys(s.manualOffsets).length > 0 ? {} : s.manualOffsets,
      })),

    setIsComputing: (v: boolean) => set({ isComputing: v }),

    // Manual tile editing
    editMode: false,
    toggleEditMode: () => set((s) => ({ editMode: !s.editMode })),
    manualOffsets: {},
    setManualOffset: (tileId: number, dx: number, dy: number) =>
      set((s) => ({
        manualOffsets: { ...s.manualOffsets, [tileId]: { dx, dy } },
      })),
    clearManualOffsets: () => set({ manualOffsets: {} }),

    // ── Floor plan ────────────────────────────────────────────────────
    plan: null,
    derived: null,
    activeRoomId: null,
    planTool: 'select',
    selectedWallId: null,
    wallStyle: { assemblyId: 'interior-2x4', locationLine: 'centerline' },
    dimensionMode: 'clear',
    planNotice: null,
    openEndHighlights: [],
    roomLayouts: {},
    roomOrigins: {},

    // One undo step back to the single room. The floor is preserved exactly:
    // the walls go outside the old outline (see planFromRoom).
    convertToPlan: () => {
      const s = get();
      if (s.plan) return;
      const assemblyId = s.system === 'metric' ? 'interior-89' : 'interior-2x4';
      const plan = planFromRoom(
        layoutRoom(s), // with its border, rug and shower (031)
        { tileConfig: s.tileConfig, alignment: s.alignment, weights: s.optimizationConfig.weights },
        assemblyId,
        s.system,
        s.baseboard
      );
      // Every preset is available to the plan, not just the one it started with.
      for (const id of [
        'interior-2x4', 'interior-2x6', 'wet-2x4', 'exterior-2x6',
        'interior-89', 'interior-140', 'wet-89',
      ]) {
        if (!plan.assemblies.some((a) => a.id === id)) plan.assemblies.push(presetAssembly(id)!);
      }
      set({
        activeRoomId: plan.rooms[0].id,
        wallStyle: { assemblyId, locationLine: 'centerline' },
        draft: null,
        editMode: false,
        // Carry the current layout over so the canvas doesn't flash empty;
        // the worker replaces it within one debounce.
        roomLayouts: s.layout ? { [plan.rooms[0].id]: s.layout } : {},
      });
      commitPlan(plan);
    },

    loadPlan: (plan, project) => {
      const loaded = upgradePlan(plan, project.system);
      return loaded !== null && commitPlan(cleanFeatures(loaded), { project });
    },

    setPlanTool: (tool) =>
      set({
        planTool: tool,
        draft: tool === 'wall' ? { kind: 'walls', points: [] } : null,
        editMode: false,
        planNotice: null,
        openEndHighlights: [],
      }),

    setActiveRoom: (id) => {
      const { plan, derived, roomLayouts } = get();
      if (!plan || !derived) return;
      set({
        activeRoomId: id,
        manualOffsets: {},
        ...activeView(plan, derived, id, roomLayouts, get()),
      });
    },

    selectWall: (id) => set({ selectedWallId: id, selectedNodeId: id ? null : get().selectedNodeId }),
    setWallStyle: (style) => set({ wallStyle: { ...get().wallStyle, ...style } }),
    setDimensionMode: (m) => set({ dimensionMode: m }),
    clearPlanNotice: () => set({ planNotice: null, openEndHighlights: [] }),

    addWalls: (points, closed, toleranceMM) => {
      const { plan, wallStyle } = get();
      if (!plan || points.length < 2) return false;
      const drawn = addWallChain(plan, points, wallStyle, { closed, tolerance: toleranceMM });
      const { plan: next, added } = withAutoRooms(drawn);
      const ok = commitPlan(next);
      if (ok && added.length > 0) get().setActiveRoom(added[added.length - 1]);
      return ok;
    },

    addRoomRect: (a, b, toleranceMM) => {
      if (Math.abs(b.x - a.x) < 100 || Math.abs(b.y - a.y) < 100) return false;
      const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
      return get().addWalls(corners, true, toleranceMM);
    },

    startEmptyPlan: () => {
      const s = get();
      set({
        activeRoomId: null,
        roomLayouts: {},
        selectedWallId: null,
        selectedNodeId: null,
        draft: null,
        editMode: false,
        planTool: 'room',
        wallStyle: { assemblyId: s.system === 'metric' ? 'interior-89' : 'interior-2x4', locationLine: 'centerline' },
        viewEpoch: s.viewEpoch + 1,
        ...NEW_PROJECT,
      });
      useOrderStore.getState().newProject(); // 015 — its overages are its own
      useProposalStore.getState().reset(); // 022 — and its proposal
      commitPlan(emptyPlan(s.system));
    },

    loadTemplate: (id) => {
      const s = get();
      const result = buildTemplate(id, s.system, {
        tileConfig: s.tileConfig,
        alignment: s.alignment,
        weights: s.optimizationConfig.weights,
      });
      // A new example is a new project (030): the last one is in Projects.
      set(NEW_PROJECT);
      useOrderStore.getState().newProject(); // 015 — and its overages
      useProposalStore.getState().reset(); // 022 — and its proposal
      if (result.kind === 'plan') {
        set({
          activeRoomId: result.activeRoomId,
          roomLayouts: {},
          selectedWallId: null,
          selectedNodeId: null,
          planTool: 'select',
          draft: null,
          wallStyle: { assemblyId: s.system === 'metric' ? 'interior-89' : 'interior-2x4', locationLine: 'centerline' },
          viewEpoch: s.viewEpoch + 1,
        });
        commitPlan(result.plan);
        return;
      }
      // A single room: leave any plan, then size it (and shape it, for the L).
      set({
        plan: null,
        derived: null,
        activeRoomId: null,
        roomLayouts: {},
        roomOrigins: {},
        selectedWallId: null,
        selectedNodeId: null,
        draft: null,
        planTool: 'select',
        tileConfig: { ...s.tileConfig, ...result.tile },
        room: result.shape
          ? roomFromShape(result.shape)
          : { width: result.width, height: result.height },
        viewEpoch: s.viewEpoch + 1,
      });
      // 014 — a wall example opens on its run.
      if (result.walls) {
        const run = buildRun(result.walls, s.system, s.optimizationConfig.weights, RUN_PRESETS.find((p) => p.id === result.walls)!.name);
        if (result.walls === 'shower') {
          // A niche over the back wall's centre and a valve on the right-hand wall, at typical heights.
          const back = run.panels[1];
          const side = run.panels[2];
          back.features.push(defaultFeature('niche', back, s.system));
          side.features.push(defaultFeature('valve', side, s.system));
        }
        if (result.walls === 'backsplash') setRunBase(run.id, 'counter');
        set({ wallRuns: [run], activeRunId: run.id, view: 'walls' });
      }
    },

    viewEpoch: 0,
    helpOpen: false,
    setHelpOpen: (open) => set({ helpOpen: open }),

    placeRoom: (point) => {
      const { plan, derived, activeRoomId } = get();
      if (!plan || !derived) return false;
      if (!regionAt(plan, point)) {
        set({
          planNotice: "These walls don't close — the open ends are highlighted.",
          openEndHighlights: openEnds(plan),
        });
        return false;
      }
      const taken = plan.rooms.some((r) => {
        const d = derived.rooms.get(r.id);
        return d?.finishBoundary && pointInPolygon(point, d.finishBoundary);
      });
      if (taken) {
        set({ planNotice: 'There is already a room here.', openEndHighlights: [] });
        return false;
      }
      // A new room starts with the active room's tile, like a second room of
      // the same job usually does.
      const template = roomById(plan, activeRoomId) ?? plan.rooms[0];
      const settings = template
        ? settingsOf(plan, template)
        : { tileConfig: get().tileConfig, alignment: get().alignment, weights: get().optimizationConfig.weights };
      const id = newId('r');
      const ok = commitPlan({
        ...plan,
        rooms: [
          ...plan.rooms,
          {
            id,
            name: nextRoomName(plan),
            seed: { ...point },
            holes: [],
            expansionGap: template?.expansionGap ?? 0,
            ...settings,
          },
        ],
      });
      if (ok) {
        set({ openEndHighlights: [] });
        get().setActiveRoom(id);
      }
      return ok;
    },

    movePlanNode: (id, to) => {
      const { plan } = get();
      if (plan) commitPlan(moveNode(plan, id, to));
    },

    moveWall: (id, delta) => {
      const { plan } = get();
      if (plan) commitPlan(moveWallParallel(plan, id, delta));
    },

    deletePlanWall: (id) => {
      const { plan } = get();
      if (!plan) return;
      if (commitPlan(deleteWall(plan, id))) set({ selectedWallId: null });
    },

    setWallAssembly: (wallId, assemblyId) => {
      const { plan } = get();
      if (plan) commitPlan(setAssembly(plan, wallId, assemblyId));
    },

    setWallLocationLine: (wallId, line) => {
      const { plan } = get();
      if (plan) commitPlan(setLocationLine(plan, wallId, line));
    },

    flipPlanWall: (wallId) => {
      const { plan } = get();
      if (plan) commitPlan(flipWall(plan, wallId));
    },

    setPlanWallLengthMM: (wallId, mm, ref) => {
      const { plan } = get();
      if (!plan) return;
      commitPlan(
        ref === 'location' ? setPlanWallLength(plan, wallId, mm) : setClearLength(plan, wallId, ref, mm)
      );
    },

    updateAssembly: (assembly) => {
      const { plan } = get();
      if (!plan || !isValidAssembly(assembly)) {
        set({ planNotice: 'A build-up needs exactly one structural (core) layer.' });
        return;
      }
      commitPlan({
        ...plan,
        assemblies: plan.assemblies.map((a) => (a.id === assembly.id ? cloneAssembly(assembly) : a)),
      });
    },

    saveAssemblyAs: (wallId, name) => {
      const { plan } = get();
      const wall = plan?.walls.find((w) => w.id === wallId);
      const source = wall && plan!.assemblies.find((a) => a.id === wall.assemblyId);
      if (!plan || !wall || !source) return;
      const copy: WallAssembly = { ...cloneAssembly(source), id: newId('a'), name };
      commitPlan({
        ...plan,
        assemblies: [...plan.assemblies, copy],
        walls: plan.walls.map((w) => (w.id === wallId ? { ...w, assemblyId: copy.id } : w)),
      });
    },

    renameRoom: (id, name) => {
      const { plan } = get();
      if (plan) commitPlan({ ...plan, rooms: plan.rooms.map((r) => (r.id === id ? { ...r, name } : r)) });
    },

    deletePlanRoom: (id) => {
      const { plan } = get();
      if (plan) commitPlan(deleteRoomIn(plan, id));
    },

    setRoomExpansionGap: (id, mm) => {
      const { plan } = get();
      const gap = Math.max(0, Math.min(20, mm));
      if (plan) commitPlan({ ...plan, rooms: plan.rooms.map((r) => (r.id === id ? { ...r, expansionGap: gap } : r)) });
    },

    setRoomReferenceWall: (roomId, wallId) => {
      const { plan } = get();
      const room = plan && roomById(plan, roomId);
      if (!plan || !room) return;
      const ref = wallId ?? undefined;
      // A grouped room squares the whole group: one lattice, one reference.
      commitPlan(
        room.groupId
          ? { ...plan, groups: plan.groups.map((g) => (g.id === room.groupId ? { ...g, referenceWallId: ref } : g)) }
          : { ...plan, rooms: plan.rooms.map((r) => (r.id === roomId ? { ...r, referenceWallId: ref } : r)) }
      );
    },

    continuePattern: (intoRoomId) => {
      const { plan, activeRoomId } = get();
      if (!plan || !activeRoomId) return;
      const pan = [activeRoomId, intoRoomId].map((id) => roomById(plan, id)).find((r) => r?.shower);
      if (pan) {
        set({ planNotice: `${pan.name} is a shower: its tile is set out from its own drain, so it cannot share a pattern with another room.` });
        return;
      }
      commitPlan(joinGroupIn(plan, activeRoomId, intoRoomId, newId('g')));
    },

    leavePatternGroup: (roomId) => {
      const { plan } = get();
      if (plan) commitPlan(leaveGroupIn(plan, roomId));
    },

    selectedNodeId: null,
    selectNode: (id) => set({ selectedNodeId: id, selectedWallId: id ? null : get().selectedWallId }),
    elevationWallId: null,
    setElevationWall: (id) => set({ elevationWallId: id }),

    addOpening: (wallId, kind) => {
      const { plan, system } = get();
      const wall = plan?.walls.find((w) => w.id === wallId);
      if (!plan || !wall) return false;
      // Standard rough openings: a 36″ door (38″ × 82½″ RO), a 36″ × 48″ window
      // at a 36″ sill; metric 900 × 2100 and 1200 × 1200 at 900.
      const inch = (n: number) => n * MM_PER_INCH;
      const metric = system === 'metric';
      const size =
        kind === 'window'
          ? metric
            ? { roughWidth: 1200, roughHeight: 2100, sillHeight: 900 }
            : { roughWidth: inch(36), roughHeight: inch(84), sillHeight: inch(36) }
          : metric
          ? { roughWidth: 900, roughHeight: 2100 }
          : { roughWidth: inch(38), roughHeight: inch(82.5) };
      const opening: Opening = { id: newId('o'), wallId, kind, center: wallLength(plan, wall) / 2, ...size };
      const next = { ...plan, openings: [...plan.openings, opening] };
      const problem = openingProblem(next, opening);
      if (problem) {
        set({ planNotice: problem.message });
        return false;
      }
      return commitPlan(next);
    },

    updateOpening: (id, patch, opts = {}) => {
      const { plan } = get();
      const current = plan?.openings.find((o) => o.id === id);
      if (!plan || !current) return false;
      const updated = { ...current, ...patch };
      const next = { ...plan, openings: plan.openings.map((o) => (o.id === id ? updated : o)) };
      const problem = openingProblem(next, updated);
      if (problem) {
        // A drag just stops at the limit; a typed value says why it was refused.
        if (!opts.quiet) set({ planNotice: problem.message });
        return false;
      }
      return commitPlan(next);
    },

    deleteOpening: (id) => {
      const { plan } = get();
      if (plan) commitPlan({ ...plan, openings: plan.openings.filter((o) => o.id !== id) });
    },

    setWallFraming: (wallId, patch) => {
      const { plan } = get();
      if (!plan) return;
      commitPlan({
        ...plan,
        walls: plan.walls.map((w) => {
          if (w.id !== wallId) return w;
          const framing = { ...w.framing, ...patch };
          for (const k of Object.keys(framing) as (keyof WallFraming)[]) {
            if (framing[k] === undefined) delete framing[k];
          }
          return { ...w, framing };
        }),
      });
    },

    setFramingDefaults: (patch) => {
      const { plan } = get();
      if (plan) commitPlan({ ...plan, framingDefaults: { ...plan.framingDefaults, ...patch } });
    },

    setJunction: (nodeId, patch) => {
      const { plan } = get();
      if (!plan) return;
      const existing = plan.junctions.find((j) => j.nodeId === nodeId) ?? { nodeId };
      const merged: JunctionChoice = { ...existing, ...patch };
      commitPlan({ ...plan, junctions: [...plan.junctions.filter((j) => j.nodeId !== nodeId), merged] });
    },

    setRoomLayouts: (updates, timeMs) =>
      set((s) => {
        const roomLayouts = { ...s.roomLayouts };
        for (const [id, layout] of Object.entries(updates)) {
          if (layout) roomLayouts[id] = layout;
          else delete roomLayouts[id];
        }
        const active = s.activeRoomId ? roomLayouts[s.activeRoomId] ?? null : null;
        return {
          roomLayouts,
          layout: active,
          isComputing: false,
          computeTimeMs: timeMs,
          // Same rule as setLayout: nudges belong to the layout that made them.
          manualOffsets:
            s.activeRoomId && s.activeRoomId in updates && Object.keys(s.manualOffsets).length > 0
              ? {}
              : s.manualOffsets,
        };
      }),

    // ── Wall runs (014) ──
    wallRuns: [],
    activeRunId: null,
    view: 'floor',
    runLayouts: {},
    setView: (view) => {
      const s = get();
      if (view === 'walls' && !s.wallRuns.some((r) => r.id === s.activeRunId)) return;
      if (view === 'stairs' && !s.stairs.some((f) => f.id === s.activeStairId)) return;
      set({ view, editMode: false, draft: null });
    },
    setActiveRun: (id) => {
      if (id === null) return set({ activeRunId: null, view: 'floor' });
      if (get().wallRuns.some((r) => r.id === id)) set({ activeRunId: id, view: 'walls', editMode: false, draft: null });
    },
    // ── Stairs (042) ──
    stairs: [],
    activeStairId: null,
    stairPart: 'tread',
    setStairPart: (stairPart) => set({ stairPart }),
    stairView: 'flat',
    setStairView: (stairView) => set({ stairView }),
    addStair: () => {
      const s = get();
      if (s.stairs.length >= MAX_FLIGHTS) return false;
      const f = newFlight(newId('st'), nextFlightName(s.stairs), s.system);
      set({ stairs: [...s.stairs, f], activeStairId: f.id, stairPart: 'tread', view: 'stairs', editMode: false, draft: null });
      return true;
    },
    setStair: (id, patch) => {
      const { stairs } = get();
      const f = stairs.find((x) => x.id === id);
      if (!f) return;
      const next = withStair(f, patch);
      if (!same(f, next)) set({ stairs: stairs.map((x) => (x.id === id ? next : x)) });
    },
    deleteStair: (id) => {
      const s = get();
      const stairs = s.stairs.filter((f) => f.id !== id);
      if (stairs.length === s.stairs.length) return;
      const next = s.activeStairId === id ? stairs[0]?.id ?? null : s.activeStairId;
      set({ stairs, activeStairId: next, ...(s.view === 'stairs' && !next ? { view: 'floor' as const } : {}) });
    },
    setActiveStair: (id) => {
      if (id === null) return set({ view: 'floor' });
      if (get().stairs.some((f) => f.id === id)) set({ activeStairId: id, stairPart: 'tread', view: 'stairs', editMode: false, draft: null });
    },
    // ── Doorway strips (045) ──
    strips: [],
    addStrip: (of) => {
      const { strips, plan } = get();
      if (strips.length >= MAX_STRIPS) return false;
      if ('openingId' in of && (strips.some((x) => x.openingId === of.openingId) || !plan?.openings.some((o) => o.id === of.openingId && o.kind !== 'window'))) return false;
      set({ strips: [...strips, withStrip({ id: newId('ds'), kind: 'flat', ...of }, {})] });
      return true;
    },
    setStrip: (id, patch) => {
      const { strips } = get();
      const next = strips.map((x) => (x.id === id ? withStrip(x, patch) : x));
      if (!same(next, strips)) set({ strips: next });
    },
    deleteStrip: (id) => {
      const { strips } = get();
      if (strips.some((x) => x.id === id)) set({ strips: strips.filter((x) => x.id !== id) });
    },
    addRun: (preset) => {
      const s = get();
      if (s.wallRuns.length >= MAX_RUNS) return false;
      const name = nextRunName(s.wallRuns, RUN_PRESETS.find((p) => p.id === preset)!.name);
      const run = buildRun(preset, s.system, s.optimizationConfig.weights, name);
      // 024 — in 3D a tub surround stands on its tub, a backsplash on its counter.
      if (preset === 'tub' || preset === 'backsplash') setRunBase(run.id, preset === 'tub' ? 'tub' : 'counter');
      editRuns((runs) => [...runs, run]);
      set({ activeRunId: run.id, view: 'walls', editMode: false, draft: null });
      return true;
    },
    deleteRun: (id) => {
      const s = get();
      if (!s.wallRuns.some((r) => r.id === id)) return;
      editRuns((runs) => runs.filter((r) => r.id !== id));
      // Its layout goes when the worker next looks (`dispatchRuns`): taken away here, a
      // run brought back at once by undo would never be laid again.
      const next = get().wallRuns[0]?.id ?? null;
      if (s.activeRunId === id) set({ activeRunId: next, view: next && s.view === 'walls' ? 'walls' : 'floor' });
    },
    renameRun: (id, name) => {
      const n = name.trim().slice(0, 100);
      if (n) editRun(id, (r) => ({ ...r, name: n }));
    },
    addPanel: (runId) => {
      const run = get().wallRuns.find((r) => r.id === runId);
      if (!run || run.panels.length >= MAX_PANELS) return false;
      const last = run.panels[run.panels.length - 1];
      editRun(runId, (r) => ({ ...r, panels: [...r.panels, { id: newId('p'), width: last.width, height: endHeights(last).right >= 50 ? endHeights(last).right : last.height, features: [] }] }));
      return true;
    },
    removePanel: (runId, panelId) => {
      const run = get().wallRuns.find((r) => r.id === runId);
      // A run is one or more panels; the last one goes with the run.
      if (!run || run.panels.length <= 1) return;
      editRun(runId, (r) => ({ ...r, panels: r.panels.filter((p) => p.id !== panelId) }));
    },
    movePanel: (runId, panelId, by) => {
      const run = get().wallRuns.find((r) => r.id === runId);
      const i = run?.panels.findIndex((p) => p.id === panelId) ?? -1;
      const j = i + by;
      if (!run || i < 0 || j < 0 || j >= run.panels.length) return;
      editRun(runId, (r) => {
        const panels = [...r.panels];
        [panels[i], panels[j]] = [panels[j], panels[i]];
        return { ...r, panels };
      });
    },
    updatePanel: (runId, panelId, patch) => {
      const clean = { ...patch };
      if (clean.width !== undefined && !(clean.width > 0)) delete clean.width;
      if (clean.height !== undefined && !(clean.height > 0)) delete clean.height;
      const now = get().wallRuns.find((r) => r.id === runId)?.panels.find((p) => p.id === panelId);
      // 043 — a top that cannot be is not taken; the panel says why. One made so by the plan can still be put right a size at a time.
      if (!now || (panelProblem(patchPanel(now, clean)) && !panelProblem(now))) return;
      editRun(runId, (r) => mapPanel(r, panelId, (p) => patchPanel(p, clean)));
    },
    addFeature: (runId, panelId, kind) => {
      const s = get();
      const p = s.wallRuns.find((r) => r.id === runId)?.panels.find((q) => q.id === panelId);
      if (!p || p.features.length >= 30) return null;
      const f = defaultFeature(kind, p, s.system);
      editRun(runId, (r) => mapPanel(r, panelId, (q) => ({ ...q, features: [...q.features, f] })));
      return f.id;
    },
    updateFeature: (runId, featureId, patch) => {
      const run = get().wallRuns.find((r) => r.id === runId);
      const p = run && panelOfFeature(run, featureId);
      if (!p) return;
      const clean = { ...patch };
      if (clean.width !== undefined && !(clean.width > 0)) delete clean.width;
      if (clean.height !== undefined && !(clean.height > 0)) delete clean.height;
      editRun(runId, (r) =>
        mapPanel(r, p.id, (q) => ({
          ...q,
          features: q.features.map((f) => {
            if (f.id !== featureId) return f;
            const next = { ...f, ...clean };
            // A round feature is a circle: one size (AC-2.1).
            return next.round ? { ...next, height: next.width } : next;
          }),
        }))
      );
    },
    deleteFeature: (runId, featureId) => {
      const run = get().wallRuns.find((r) => r.id === runId);
      const p = run && panelOfFeature(run, featureId);
      if (!p) return;
      editRun(runId, (r) => mapPanel(r, p.id, (q) => ({ ...q, features: q.features.filter((f) => f.id !== featureId) })));
    },
    setBand: (runId, patch) => {
      const { wallRuns, runLayouts, system, finishes } = get();
      const run = wallRuns.find((r) => r.id === runId);
      if (!run) return;
      const band = withBand(run.band ?? newBand(run, runLayouts[runId], system), patch);
      editRun(runId, (r) => ({ ...r, band }));
      const key = finishKey(band.tile, 'wall');
      if (!run.band && !finishes.tiles[key] && key !== finishKey(run.tileConfig, 'wall')) set({ finishes: setFinishIn(finishes, key, { color: BAND_COLOUR }) });
    },
    setBench: (runId, panelId, patch) => {
      const { system, runLayouts } = get();
      editRun(runId, (r) => mapPanel(r, panelId, (p) => ({ ...p, bench: withBench(p.bench ?? newBench(r, p, system, runLayouts[runId]), patch) })));
    },
    setStartHeight: (runId, mm) =>
      editRun(runId, (r) => {
        if (mm === null || !(mm >= 0)) {
          const { startHeight: _s, ...rest } = r;
          return rest;
        }
        return { ...r, startHeight: mm };
      }),
    applyRunChange: (runId, change) => editRun(runId, (r) => changeRun(r, change)),
    setRunAnchor: (runId, anchor) =>
      editRun(runId, (r) => {
        if (!anchor) {
          const { anchor: _a, ...rest } = r;
          return rest;
        }
        return { ...r, anchor };
      }),
    setRunLayout: (runId, layout) =>
      set((s) => {
        const runLayouts = { ...s.runLayouts };
        if (layout) runLayouts[runId] = layout;
        else delete runLayouts[runId];
        return { runLayouts, isComputing: false };
      }),
    addRunFromPlan: (roomId, wallIds) => {
      const s = get();
      if (!s.plan || !s.derived || s.wallRuns.length >= MAX_RUNS) return false;
      const metric = s.system === 'metric';
      const height = metric ? 2400 : 96 * MM_PER_INCH;
      const panels = panelsFromPlan(s.derived, roomId, wallIds, height, () => newId('p'));
      if (!panels) {
        set({ planNotice: 'Pick walls that follow on from each other round the room.' });
        return false;
      }
      const base = buildRun('shower', s.system, s.optimizationConfig.weights, 'x');
      const roomName = s.plan.rooms.find((r) => r.id === roomId)?.name ?? 'Room';
      const run: WallRun = { ...base, name: nextRunName(s.wallRuns, `${roomName} walls`), panels };
      editRuns((runs) => [...runs, run]);
      set({ activeRunId: run.id, view: 'walls', editMode: false, draft: null });
      return true;
    },
    wallView: readWallView(),
    setWallView: (v) => {
      try {
        localStorage.setItem(WALL_VIEW_KEY, v);
      } catch {
        /* preference only */
      }
      set({ wallView: v });
    },
    wall3d: { floor: true, ledger: true },
    setWall3d: (patch) => set({ wall3d: { ...get().wall3d, ...patch } }),
    floorView: readFloorView(),
    setFloorView: (v) => {
      try {
        localStorage.setItem(FLOOR_VIEW_KEY, v);
      } catch {
        /* preference only */
      }
      set({ floorView: v, ...(v === '3d' ? { draft: null } : {}) });
    },
    floor3d: { scope: 'room' },
    setFloor3d: (patch) => set({ floor3d: { ...get().floor3d, ...patch } }),
    loadWallRuns: (runs) =>
      set({ wallRuns: runs, activeRunId: runs[0]?.id ?? null, view: 'floor', runLayouts: {} }),

    // Project
    projectId: null,
    projectName: 'Untitled Project',
    setProjectId: (id) => set({ projectId: id }),
    setProjectName: (name) => set({ projectName: name }),

    // ── 016: shower floor (031: the active room's, in a plan) ──
    setShower: (shower) => {
      const s = get();
      if (s.plan) {
        const r = roomById(s.plan, s.activeRoomId);
        const d = r && s.derived?.rooms.get(r.id);
        const origin = r && s.roomOrigins[r.id];
        if (!r || !d || !origin) return;
        if (r.groupId && shower) {
          set({ planNotice: SHOWER_IN_GROUP });
          return;
        }
        const next = planRoomWithShower(r, d, s.room, origin, s.alignment, shower);
        commitPlan({ ...s.plan, rooms: s.plan.rooms.map((x) => (x.id === r.id ? next : x)) });
        return;
      }
      set(applyShower(s.room, s.alignment, shower));
    },
    setCurbTile: (patch) => {
      const s = get();
      if (!s.room.shower) return;
      const curbTile = withCurbTile(s.room.curbTile ?? newCurbTile(s.system, curbDoorway(s.plan, s.activeRoomId)), patch);
      if (!s.plan) set({ room: { ...s.room, curbTile } });
      else commitPlan({ ...s.plan, rooms: s.plan.rooms.map((r) => (r.id === s.activeRoomId ? { ...r, curbTile } : r)) });
    },
    setHeat: (patch) => {
      const s = get();
      const heat = withHeat(s.room.heat ?? newHeat(), patch);
      if (!s.plan) {
        set({ room: { ...s.room, heat } });
        return;
      }
      const o = s.activeRoomId ? s.roomOrigins[s.activeRoomId] : undefined;
      if (o) commitPlan({ ...s.plan, rooms: s.plan.rooms.map((r) => (r.id === s.activeRoomId ? { ...r, heat: moveHeat(heat, o.x, o.y) } : r)) });
    },
    moveDrain: (at) => {
      const { room, alignment } = get();
      const sh = room.shower;
      if (sh?.drain.kind !== 'centre') return;
      get().setShower({ ...sh, drain: { ...sh.drain, at, setOut: effectiveSetOut(room, alignment) } });
    },
    makeShowerFloor: () => {
      const s = get();
      if (s.plan) return;
      const room = s.room.shape ? s.room : { ...s.room, ...showerSize(s.system) };
      set({ ...applyShower(room, s.alignment, defaultShower(room, s.system)), viewEpoch: s.viewEpoch + 1 });
    },
    });
  })
);

// 039 — a bench is edited on its wall, and stands on the plan's floor: whatever
// changes the runs (an edit, undo, a deleted run) moves its footprint there too.
useTileFlowStore.subscribe(
  (s) => s.wallRuns,
  (wallRuns) => {
    const s = useTileFlowStore.getState();
    if (!s.plan || !s.derived) return;
    const derived = withBenches(s.derived, s.plan, wallRuns);
    if (derived !== s.derived) useTileFlowStore.setState({ derived, ...activeView(s.plan, derived, s.activeRoomId, s.roomLayouts, s) });
  }
);
