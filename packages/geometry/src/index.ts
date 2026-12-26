/**
 * TileFlow Geometry Engine
 *
 * Pure TypeScript geometry library — framework-independent.
 * Can be used in browser, Web Worker, or Node.js.
 */

// Types
export * from './types';

// Utilities
export * from './utils';

// Clipping
export {
  clipPolygon,
  clipTileToRoom,
  clipTileToShape,
  prepareClipShape,
  type ClipShape,
  type ShapeClipResult,
} from './clipping';

// Patterns
export {
  generateTiles,
  getPatternUnit,
  computeAlignmentOffset,
  basketweaveBlock,
  type PatternGeneratorParams,
  type PatternFrame,
} from './patterns';

// Shape editing
export {
  wallsOf,
  setWallLength,
  moveVertex,
  deleteVertex,
  isSelfIntersecting,
  validateShape,
  summarizeShape,
  patternFrameFor,
  resolveAnchor,
  anchorAfterHoleDeleted,
  anchorAfterHoleVertexDeleted,
  anchorIssue,
  fullTilesFromEdgeAxis,
  type Wall,
  type ShapeIssue,
  type ShapeSummary,
} from './shape';

// 026 — a room from wall lengths and directions (sketch photo, walk the walls)
export {
  outlineFromRuns,
  closeRuns,
  turn,
  RUNS_TOLERANCE_MM,
  type Run,
  type RunDir,
  type RunsOutline,
  type RunsProblem,
  type AxisCheck,
  type CloseProblem,
} from './shape/runs';

// Optimization
export {
  computeLayout,
  optimize,
  type OptimizationResult,
} from './optimization';

// Floor plans (walls, assemblies, derived rooms, pattern groups)
export * from './plan';
export * from './framing';

// Cut list and set-out lines (012)
export {
  cutPieces,
  groupCuts,
  cutLabel,
  setOutLines,
  type CutKind,
  type CutPiece,
  type Slant,
  type CutGroup,
  type SetOut,
  type SetOutLine,
} from './cuts';
// Layout quality and set-out cards (023)
export { layoutQuality, evaluateSetOut, measureCut, wallSides, SLIVER_FRACTION, PREVIEW_TILE_CAP, type LayoutQuality, type CutSpot, type Side, type SetOutOption } from './cuts/quality';
// Offcut reuse (015)
export { offcutReuse, layoutOffcutReuse, runOffcutReuse, DEFAULT_KERF_MM, type OffcutReuse, type OffcutMatch, type PieceRef } from './cuts/reuse';

// Tile baseboards (041)
export { roomBase, renameBaseWalls, carryBaseWalls, refreshBaseWalls, layoutBaseboard, baseStrips, baseCuts, type BaseCutGroup } from './baseboard';

// Wall tiling (014)
export {
  runSurfaces,
  toElevation,
  featureOutline,
  ROUND_SEGMENTS,
  type PanelSurface,
  type RunSurfaces,
} from './walls/surface';
// 043 — walls with a sloped top
export { endHeights, heightAt, highestOver, isSloped, levelHeight, lineAt, lowestOver, mirrorTop, panelOutline, sharedEdge, spanAbove, topLength, topLine, topProblem, type Topped } from './walls/top';
export { layoutRun, coursesOf, bottomCourse } from './walls/layout';
// Accent bands (038)
export { capEdges } from './walls/cap';
export { smallestRunCut } from './walls/slant';
export { benchCuts, benchPoint, benchSpan, type BenchCutGroup, type BenchCutList, type BenchCutPiece, type PlannedBench } from './walls/bench';
export { MAX_BAND_ROWS, BAND_PATTERNS, bandHeight, bandHeights, bandOpenings, bandOutline, bandStart, levelCourses } from './walls/band';
// Niche interiors (032)
export {
  layoutNiche,
  nichePoint,
  packStrips,
  runProducts,
  nicheCuts,
  benchesByTile,
  shelfHeights,
  DEFAULT_NICHE_DEPTH,
  DEFAULT_SHELF_THICKNESS,
  MAX_SHELVES,
  type RunProduct,
  type NicheCutGroup,
  type NicheCutList,
  type NicheCutPiece,
} from './walls/niche';
export { nicheSnap, runWarnings, type RunWarning } from './walls/warnings';
export {
  runQuality,
  runVariants,
  applyRunChange,
  isCurrentChange,
  evaluateRunOption,
  chooseRunFixes,
  topRowLedger,
  evenRowsLedger,
  MAX_FEATURE_CARDS,
  RUN_WASTE_FIX_POINTS,
  type RunQuality,
  type RunSpot,
  type RunRow,
  type RunCorner,
  type WasteCause,
  type RunChange,
  type RunVariant,
  type RunVariantKind,
  type RunOption,
  type RunFix,
} from './walls/quality';
export { runCutList, runSetOut, bandCuts, type BandCutGroup, type RunCutList, type RunCutPiece, type RunHoleRow, type RunSetOut, type PlumbLine } from './walls/cuts';
export { resolveRun, panelsFromPlan, planFace, planFeatures, roomWalls, isPlanFeature, PLAN_FEATURE, type PlanFace, type ResolvedRun } from './walls/plan';
// Wall runs in 3D (020)
export { foldRun, toWorld, type PanelFrame, type Vec3 } from './walls/fold';
export { BENCH_MESH, CAP_MESH, runMeshData, footprintSolid, bucketOf, easeSize, BUCKETS, DEFAULT_MESH_OPTIONS, type RunMesh, type NicheMesh, type MeshTile, type MeshBucket, type Bucket, type FeatureSolid, type Solid, type MeshOptions } from './walls/mesh';
export { triangulate, bandsOf } from './walls/triangulate';
export { cameraPresets, openingDirection, CAMERA_FOV, EYE_HEIGHT, type CameraPreset, type PresetId } from './walls/camera';
// Tile photos on tiles (019)
export { textureFrame, textureUV, type TextureFrame } from './finish/texture';
// Running measurements — a story pole (021)
export { jointMarks, runJointMarks, type JointMark, type LineMarks, type PanelMarks } from './cuts/joints';
// 024 — the room round the tile, floors in 3D
export { upperWall, baseFixture, BASE_HEIGHT, CEILING, type RunBase, type BaseFixture } from './walls/room';
export { extrude, insetConvex } from './scene3d/solid';
export {
  floorTiles,
  flatSolid,
  cutoutBlocks,
  planShell,
  doorwaysInto,
  floorPresets,
  singleRoomScene,
  planFloorScene,
  type FloorSlope,
  DEFAULT_FLOOR_OPTIONS,
  GHOST_WALL_HEIGHT,
  ghostWallHeight,
  BLOCK_HEIGHT,
  type FloorTiles,
  type FloorScene,
  type FloorRoomScene,
  type FloorMeshOptions,
  type Doorway,
} from './scene3d/floor';
// 016 — shower floors: slope, envelope cuts, movement joints
export * from './shower/rules';
export { showerSlope, slopeOf, showerOutline, inwardNormal, type ShowerSlope, type ShowerFacet, type EnvelopeLine, type ShowerFlag } from './shower/slope';
export { tileSuitability, foldStep, splitShowerLayout, type TileSuitability, type TileFit, type ShowerSplit } from './shower/envelope';
export { withBenches } from './walls/footprint';
export { curbBehindBenches, layoutCurb, curbLine, curbPoint } from './shower/curb';
export { movementJoints, type MovementJoints, type FieldJoint } from './shower/joints';
export { slopedSolid, curbTiles } from './scene3d/floor';

// 017 — chevron, windmill, Versailles, random plank
export {
  patternParts,
  partsPerRepeat,
  chevronGeometry,
  plankStagger,
  plankShifts,
  versaillesPiece,
  CHEVRON_ANGLES,
  DEFAULT_CHEVRON_ANGLE,
} from './patterns/p017';
// 017 — borders and rugs
export { layoutMix, withMix, mixIssues, layBand, bandTile, mergeResults, insetPolygon, bandPieces, bandWidth, mixGeometry, fieldGeom, type BandPiece, type MixShapes } from './mix';
export { prepareClipRegion } from './clipping';
export { layoutFromTiles } from './optimization';

// 029 — thinset and grout
export * from './materials';
export * from './sheets';

// 042 — tiled stairs
export * from './stairs/layout';
export { stairPieces, stairPlace, STAIR_PART } from './stairs/setting';
export { stairScene, stairCamera, STAIR_VIEWS, type StairScene } from './stairs/mesh';

// 044 — electric floor heating
export * from './heat';
export { STRIP_KINDS, STRIP_STOCK, stockFor, stripLine, stripNeeds, stripsOf, type DoorStrip, type StripKind, type StripNeed } from './strips';
