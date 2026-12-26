import type { HeatSpec } from '../heat/systems';

// ─── Primitives ───────────────────────────────────────────────────────────────

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Polygon {
  vertices: Vec2[];
}

// ─── Units ────────────────────────────────────────────────────────────────────

export type Unit = 'mm' | 'cm' | 'm' | 'inches' | 'feet';

export const MM_PER_INCH = 25.4;
export const MM_PER_FOOT = 304.8;
export const MM_PER_CM = 10;
export const MM_PER_M = 1000;

const UNIT_TO_MM: Record<Unit, number> = {
  mm: 1,
  cm: MM_PER_CM,
  m: MM_PER_M,
  inches: MM_PER_INCH,
  feet: MM_PER_FOOT,
};

export function toMM(value: number, unit: Unit): number {
  return value * UNIT_TO_MM[unit];
}

export function fromMM(value: number, unit: Unit): number {
  return value / UNIT_TO_MM[unit];
}

/** Human-readable label for a unit */
export const UNIT_LABELS: Record<Unit, string> = {
  mm: 'mm',
  cm: 'cm',
  m: 'm',
  inches: 'in',
  feet: 'ft',
};

/** Available units grouped by system */
export const METRIC_UNITS: Unit[] = ['mm', 'cm', 'm'];
export const IMPERIAL_UNITS: Unit[] = ['inches', 'feet'];
export const ALL_UNITS: Unit[] = [...METRIC_UNITS, ...IMPERIAL_UNITS];

// ─── Room ─────────────────────────────────────────────────────────────────────

/**
 * A drawn floor outline.
 *
 * `boundary` is the outer wall line; `holes` are cut-outs that are not tiled
 * (kitchen island, column, tub, closet). Both are in mm, in the same
 * coordinate space as the room's bounding box — that is, normalised so the
 * bounding box starts at (0, 0), which is where the room rectangle has always
 * lived.
 */
export interface RoomShape {
  /** Outer outline, implicitly closed */
  boundary: Polygon;
  /** Cut-outs, each implicitly closed */
  holes: Polygon[];
  /** Index of the wall (boundary edge i → i+1) the layout is squared to */
  referenceWall?: number;
  /**
   * What a fixed layout (Centre a tile / Centre a joint) is set out from, when
   * it is a feature rather than the room: a cut-out's centre, one edge of a
   * cut-out (the tub front), or a point. Absent = the room centre, or the
   * reference wall's midpoint. Referenced by index so it follows its cut-out
   * when that moves (011 R3).
   */
  anchor?: LayoutAnchor;
}

export type LayoutAnchor =
  | { kind: 'hole-centre'; hole: number }
  | {
      kind: 'hole-edge';
      hole: number;
      /** Edge of that cut-out: vertex `edge` → `edge + 1` */
      edge: number;
      /** A grout joint along the edge, so the first full row starts there */
      fullTilesFromEdge?: boolean;
    }
  | { kind: 'point'; at: Vec2 };

export interface Room {
  /**
   * Internal dimensions always stored in mm. With a `shape` present these are
   * its bounding box, so view fitting and pattern coverage keep working.
   */
  width: number;
  height: number;
  /** When present, the true floor outline; otherwise the room is the rectangle */
  shape?: RoomShape;
  /** 043 — a wall's: where its top slopes, in the shape's own coordinates. Never stored. */
  slopes?: Slope[];
  /**
   * A point anchor on a plain rectangle (011). Kept here rather than on a
   * `shape`, because giving a rectangle a shape would make it a drawn outline
   * (locked width/height). With a shape, the anchor lives on the shape.
   */
  anchor?: Extract<LayoutAnchor, { kind: 'point' }>;
  /** 016 — this floor is a shower pan: its drain, slope and curb. Absent = a flat floor. */
  shower?: ShowerFloor;
  /** 039 — tile on the shower's curb. Beside `shower`, whose stored shape is closed. */
  curbTile?: CurbTile;
  /** 044 — electric heating under this floor; what it keeps clear of is in room space */
  heat?: HeatSpec;
  /** 017 — a border and/or rug: the field is laid round them */
  mix?: RoomMix;
  /**
   * 031 — the outline along the wall faces, without the doorway strips `shape`
   * includes. A border follows this, straight across a doorway. Set only for a
   * plan room with a mix and a tiled doorway; absent = the outline itself.
   */
  wallLine?: Polygon;
  /** 041 — a tile baseboard, resolved to the walls it runs along */
  base?: RoomBase;
}

// ─── Tile Configuration ───────────────────────────────────────────────────────

export type PatternType =
  | 'grid'
  | 'offset-1/2'
  | 'offset-1/3'
  | 'herringbone'
  | 'diagonal-45'
  // 013
  | 'offset-1/4'
  | 'basketweave'
  | 'checkerboard'
  /** Regular hexagons; `width` is the size across the flats */
  | 'hexagon'
  // 017
  /** Parallelograms in V columns; `width` × `height` = long edge × width, `angle` the cut */
  | 'chevron'
  /** Four rectangles round a square (pinwheel) */
  | 'windmill'
  /** The 4-size French pattern from one module (`width` = the small square) */
  | 'versailles'
  /** Rows of one plank with a seeded random stagger */
  | 'random-plank';

/** Colour index of a two-colour pattern (checkerboard): 0 = light, 1 = dark. */
export type TileVariant = 0 | 1;

/** A generated tile; `variant` only for two-colour patterns. */
export interface TilePolygon extends Polygon {
  variant?: TileVariant;
  /** 017 — which size or hand of a multi-part pattern (`patternParts`) */
  part?: number;
}

/** 017 — one size or hand of a pattern that lays more than one (chevron, windmill, Versailles). */
export interface TilePart {
  name: string;
  /** The piece's own size, mm */
  width: number;
  height: number;
}

/**
 * The face area of one tile: a hexagon's own area, otherwise width × height.
 * Every waste and smallest-cut ratio divides by this (013 AC-1.4).
 */
export function tileFaceArea(config: Pick<TileConfig, 'width' | 'height' | 'pattern'>): number {
  return config.pattern === 'hexagon' ? (Math.sqrt(3) / 2) * config.width * config.width : config.width * config.height;
}

export interface TileConfig {
  /** Tile width in mm */
  width: number;
  /** Tile height in mm */
  height: number;
  /** Grout gap in mm */
  grout: number;
  pattern: PatternType;
  /** 017 — chevron: the angle the ends are cut at, degrees (30–60; default 45) */
  angle?: number;
  /** 017 — random plank: the shuffle; the same seed lays the same floor (default 1) */
  seed?: number;
}

/**
 * How the tile grid is positioned within the room.
 * - `optimize`: search for the offset that minimizes waste / maximizes cuts
 * - `center-tile`: a full tile is centered on the room center
 * - `center-grout`: a grout joint runs through the room center
 */
export type AlignmentMode = 'optimize' | 'center-tile' | 'center-grout';

// ─── Floor plan (008) ─────────────────────────────────────────────────────────

/**
 * What a layer does in the wall. Exactly one layer is the `core` — the
 * structure (studs) — which is what "stud face" dimensions are taken from.
 */
export type LayerFunction = 'finish' | 'substrate' | 'core' | 'sheathing' | 'air';

export interface WallLayer {
  /** "Drywall ½″", "2×4 stud", "Cement board ½″" */
  material: string;
  /** mm */
  thickness: number;
  function: LayerFunction;
}

export interface WallAssembly {
  id: string;
  name: string;
  /** Left → right relative to the wall's a→b direction. Exactly one `core`. */
  layers: WallLayer[];
  /** Core framing, used by 009. Absent for a non-framed core (masonry). */
  framing?: { studWidth: number; studDepth: number };
}

/**
 * Which plane of the wall the drawn line is. Left/right are as seen on screen
 * walking from a to b, so a wall drawn left-to-right has its left side up.
 */
export type LocationLine =
  | 'centerline'
  | 'core-center'
  | 'finish-left'
  | 'finish-right'
  | 'core-left'
  | 'core-right';

/** A wall junction, in plan space (mm, y down) */
export interface PlanNode {
  id: string;
  position: Vec2;
}

export interface PlanWall {
  id: string;
  /** Node ids */
  a: string;
  b: string;
  assemblyId: string;
  locationLine: LocationLine;
  /** Swap left/right without moving the location line */
  flipped?: boolean;
  /** Framing overrides for this wall; unset fields follow `Plan.framingDefaults` (009) */
  framing?: Partial<WallFraming>;
}

export interface PlanRoom {
  id: string;
  name: string;
  /** Placement point — the room is the enclosed region containing it */
  seed: Vec2;
  /** Hand-drawn cut-outs (islands, tubs), plan space */
  holes: Polygon[];
  /** Movement joint left under the baseboard, mm */
  expansionGap: number;
  /**
   * Square the layout to this wall. A wall id rather than an edge index: the
   * derived boundary's edge order changes whenever a wall is edited.
   */
  referenceWallId?: string;
  /**
   * What a fixed layout is set out from (011), in plan space; a cut-out anchor
   * indexes `holes` above. Ignored while the room is in a pattern group, which
   * shares one frame across its rooms.
   */
  anchor?: LayoutAnchor;
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  weights: OptimizationWeights;
  /** When set, the group's tile settings apply instead of the room's own */
  groupId?: string;
  /** 031 — a border and/or rug; the rug's x/y are in plan space */
  mix?: RoomMix;
  /** 031 — this room is a shower pan. Ignored while the room is in a pattern group. */
  shower?: PlanShower;
  /** 041 — a tile baseboard */
  baseboard?: Baseboard<WallRef>;
  /** 039 — tile on that shower's curb */
  curbTile?: CurbTile;
  /** 044 — electric heating under this floor; what it keeps clear of is in plan space */
  heat?: HeatSpec;
}

/**
 * 031 — a wall of a room, kept so it survives edits: edge indices change when
 * walls are re-derived, and a split wall gives one half a new id. `near` is the
 * middle of the room edge it was last seen on, plan space.
 */
export interface WallRef {
  id: string;
  near: Vec2;
}

/** A shower floor in a plan: `ShowerFloor` with plan-space points and wall references. A null wall is one that was lost. */
export interface PlanShower {
  drain:
    | Extract<ShowerDrain, { kind: 'centre' }>
    | (Omit<Extract<ShowerDrain, { kind: 'linear' }>, 'wall'> & { wall: WallRef | null });
  slope: number;
  curb: { wall: WallRef | null; height: number } | null;
  maxRise?: number;
}

/**
 * Rooms that share one tile and one plan-space pattern origin, so grout lines
 * run straight from one into the next.
 */
export interface PatternGroup {
  id: string;
  roomIds: string[];
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  weights: OptimizationWeights;
  /** Square the whole group to this wall (a wall id in the plan) */
  referenceWallId?: string;
}

export interface Plan {
  /** 2 since 009 added framing; `upgradePlan` brings a v1 plan up */
  version: 2;
  nodes: PlanNode[];
  walls: PlanWall[];
  assemblies: WallAssembly[];
  rooms: PlanRoom[];
  groups: PatternGroup[];
  // ── 009: framing ──
  framingDefaults: WallFraming;
  openings: Opening[];
  junctions: JunctionChoice[];
  headerRules: HeaderRule[];
}

// ─── Wall framing (009) ───────────────────────────────────────────────────────

export interface WallFraming {
  /** Bottom of bottom plate to top of top plate, mm */
  framedHeight: number;
  /** Stud spacing on centre, mm */
  spacing: number;
  /** Which end the layout is measured from */
  layoutFrom: 'a' | 'b';
  topPlates: 1 | 2;
  /**
   * Bearing walls get sized headers. Unset on a wall, it defaults from the
   * build-up: anything with sheathing (an exterior wall) is taken as bearing.
   */
  loadBearing?: boolean;
}

export type OpeningKind = 'door' | 'window' | 'cased-opening';

export interface Opening {
  id: string;
  wallId: string;
  kind: OpeningKind;
  /** mm from wall end a to the opening's centre, along the location line */
  center: number;
  roughWidth: number;
  /** Door: floor to underside of header. Window: floor to top of the rough opening */
  roughHeight: number;
  /** Window only: floor to the bottom of the rough opening */
  sillHeight?: number;
  /**
   * Doors and cased openings: where the floors on either side stop.
   * `centerline` (default): each room's tile runs to the middle of the wall.
   * `through`: the room on `side` runs through to the far face; the other
   * stops at its own face. `room-side`: the room on `side` stops at its face
   * and the other runs through.
   */
  floorTransition?: 'centerline' | 'through' | 'room-side';
  side?: 'left' | 'right';
}

export interface JunctionChoice {
  nodeId: string;
  /** The wall whose plates run through (its collinear partner, if any, too) */
  throughWallId?: string;
  corner?: 'three-stud' | 'california';
  partition?: 'post' | 'ladder';
}

export interface HeaderRule {
  loadBearing: boolean;
  /** Longest header (rough opening + both jacks) this rule covers, mm */
  maxSpan: number;
  /** "2×6", "2×4 flat" */
  member: string;
  plies: number;
  /** Vertical depth, mm — what the cripples above start from */
  depth: number;
}

export type MemberKind =
  | 'stud'
  | 'king'
  | 'jack'
  | 'cripple'
  | 'header'
  | 'sill'
  | 'bottom-plate'
  | 'top-plate'
  | 'block'
  | 'corner'
  | 'partition';

export interface FramingMember {
  kind: MemberKind;
  /** Elevation rectangle, wall-local mm: x along the plate from its start, y up from the floor */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Cut length of the piece */
  length: number;
  /** Header only: what it is ("2×8 ×2") */
  label?: string;
}

export interface FramingIssue {
  kind: 'opening-overlap' | 'opening-outside' | 'needs-engineered-header';
  openingId?: string;
  message: string;
}

export interface FramedWall {
  wallId: string;
  /** Where the plate starts, mm along the location line from end a (may be < 0) */
  plateStart: number;
  plateLength: number;
  /** The framing actually used, after defaults */
  framing: Required<WallFraming>;
  studLength: number;
  members: FramingMember[];
  issues: FramingIssue[];
}

export type RoomStatus = 'ok' | 'not-enclosed' | 'redundant';

/** A room's floor as the walls make it. Derived, never stored. */
export interface DerivedRoom {
  roomId: string;
  status: RoomStatus;
  /** Room-side finish faces — the clear room */
  finishBoundary?: Polygon;
  /** Stud faces — the framed room */
  coreBoundary?: Polygon;
  /** finishBoundary inset by the expansion gap — what is tiled */
  tileBoundary?: Polygon;
  /** Free-standing walls inside the room + hand-drawn holes, at tile level */
  holes: Polygon[];
  /** 039 — where benches of linked wall runs stand, plan space; absent with none. Apart from `holes`, whose order anchors count on. */
  benches?: Polygon[];
  /** Which wall each tile-boundary edge came from, or null */
  edgeWalls: (string | null)[];
  /** A comfortable point inside the floor, for the room's label */
  labelPoint?: Vec2;
  /** 031 — `tileBoundary` before its doorway strips were added; absent when it has none */
  wallLine?: Polygon;
  /** 031 — for a shower room: every wall whose face each tile-boundary edge runs along */
  edgeWallIds?: string[][];
  /** 041 — its tile baseboard, plan space, when it is on */
  base?: RoomBase;
}

// ─── Wall tiling (014) ────────────────────────────────────────────────────────

export type WallFeatureKind = 'window' | 'niche' | 'valve' | 'outlet' | 'cut-out';

/**
 * Something on a wall that is not tiled. Elevation coordinates: x from the
 * panel's left edge, y UP from the panel bottom (floor, tub deck, counter).
 */
export interface WallFeature {
  id: string;
  kind: WallFeatureKind;
  /** Left edge from the panel's left, mm */
  x: number;
  /** Bottom from the panel bottom, mm */
  y: number;
  width: number;
  height: number;
  /** A circle of diameter `width` centred in the box (a valve trim plate) */
  round?: boolean;
  /** 032 — a niche's inside. Absent (every niche saved before 032): not tiled inside. */
  interior?: NicheInterior;
}

/** 032 — how a niche is tiled inside. Turning `tiled` off keeps the rest. */
export interface NicheInterior {
  tiled: boolean;
  /** From the wall's face to the back, mm */
  depth: number;
  /** Its own tile; absent = the run's */
  tile?: TileConfig;
  /** Undersides of the shelves, mm up from the niche's bottom */
  shelves?: number[];
  /** mm; absent = `DEFAULT_SHELF_THICKNESS` */
  shelfThickness?: number;
}

export interface WallPanel {
  id: string;
  /** mm; ignored while `source` resolves to a plan wall (T7) */
  width: number;
  /** Tiled height at its tallest point, mm */
  height: number;
  /** 043 — a top edge that is not level. Absent: level at `height`. */
  top?: WallTop;
  /** 043 — tile on top of a half wall that is level. Absent: never had one. */
  cap?: WallCap;
  features: WallFeature[];
  /** Corner with the NEXT panel; absent on the last */
  corner?: 'inside' | 'outside';
  /** Pattern continuity at that corner: wrap round it (default) or set out again */
  continuity?: 'wrap' | 'restart';
  /** Width and openings come from this plan wall, seen from this room */
  source?: { wallId: string; roomId: string };
  /** 039 — a bench against this wall. Absent: never had one. */
  bench?: WallBench;
}

/**
 * 043 — a wall's sloped top. Only what `height` (the high end, or the peak)
 * does not say. A side may be 0: the wall runs out to the floor.
 */
export type WallTop =
  | {
      kind: 'slope';
      /** Which end is lower, as you face the wall */
      low: 'left' | 'right';
      /** Height at that end, mm */
      to: number;
      /** Level this far from the high end before it slopes, mm; absent = slopes all the way */
      flat?: number;
    }
  | {
      kind: 'peak';
      /** Height at each end, mm */
      left: number;
      right: number;
      /** The peak from the left end, mm; absent = in the middle */
      at?: number;
    };

/** 043 — the tiled top of a half wall. Turning `on` off keeps the rest. */
export interface WallCap {
  on: boolean;
  /** Front to back, mm */
  depth: number;
  /** Its own tile; absent = the run's */
  tile?: TileConfig;
  /** Ends at the end of the run that meet a wall which is not in it: sealed, not finished */
  against?: { left?: boolean; right?: boolean };
  /** Its back edge needs no trim (it meets a wall, or is finished another way) */
  plainBack?: boolean;
}

/** 043 — a cap, laid as one strip seen from above: x along the wall, y from its back edge (0) to its front. Derived, never stored. */
export interface CapLayout {
  panelId: string;
  /** Where it starts, from the panel's left end, mm: past the last wall's cap at an outside corner */
  x: number;
  width: number;
  depth: number;
  tileConfig: TileConfig;
  /** A different product from the run's tile */
  ownTile: boolean;
  result: LayoutResult;
  /** Counts and area; `tiles` is empty. Strips cut from one tile are one tile. */
  total: LayoutResult;
  /** Cut pieces, before strips share tiles */
  pieces: number;
  /** Edges to finish, mm: its back and free ends. Its front is the wall's own top edge. */
  trim: number;
  /** Ends that meet a wall, mm */
  joints: number;
}

/** 043 — a sloping stretch of a wall's top, left to right */
export type Slope = [Vec2, Vec2];

/** 039 — a box standing against a wall, tiled on its faces. Turning `on` off keeps the rest. */
export interface WallBench {
  on: boolean;
  /** Which end of the wall it is measured from, as you face it */
  side: 'left' | 'right';
  /** From that end to the bench, mm; 0 = in the corner */
  offset: number;
  /** Along the wall, mm; absent = all of it */
  width?: number;
  /** Finished height above the panel bottom, the top's tile or slab included, mm */
  height: number;
  /** Out from the wall, mm */
  depth: number;
  /** The top is one slab this thick, mm, so it has no tile */
  slab?: number;
  /** Its own tile; absent = the run's */
  tile?: TileConfig;
  /** Ends at the end of the run that meet a wall which is not in it: not tiled */
  against?: { left?: boolean; right?: boolean };
}

/**
 * What a run's fixed layout is set out from. Features are named by id, not by
 * index as a floor's cut-outs are: plan-sourced features are rebuilt on every
 * derive, and an index would silently point at a different one.
 */
export type RunAnchor =
  | { kind: 'run-centre' }
  | { kind: 'panel-centre'; panelId: string }
  | { kind: 'feature-centre'; featureId: string }
  | {
      kind: 'feature-edge';
      featureId: string;
      edge: 'left' | 'right' | 'bottom' | 'top';
      fullTilesFromEdge?: boolean;
    }
  /** Run elevation coordinates: x along the unfolded run, y up */
  | { kind: 'point'; at: Vec2 };

/** A tiled wall surface: panels side by side as seen facing them (unfolded). */
export interface WallRun {
  id: string;
  name: string;
  /** 1..8, left to right */
  panels: WallPanel[];
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  weights: OptimizationWeights;
  /** A horizontal joint at this height above the panel bottom (the ledger); absent = by alignment */
  startHeight?: number;
  anchor?: RunAnchor;
  /** 038 — one level band of another tile round the run. Absent: never had one. */
  band?: WallBand;
}

/** 038 — an accent band (listello) round a run's walls. Turning `on` off keeps the rest. */
export interface WallBand {
  on: boolean;
  /** Its bottom edge above the panel bottoms, mm */
  bottom: number;
  /** Rows of its tile, 1–`MAX_BAND_ROWS` */
  rows: number;
  /** Its tile as it stands: `width` along the wall, `height` up it. One of `BAND_PATTERNS`. */
  tile: TileConfig;
}

export interface RunIssue {
  panelId: string;
  featureId?: string;
  message: string;
}

/** A feature small enough to sit inside one tile: drilled, not cut round (AC-2.3). */
export interface RunHole {
  panelId: string;
  featureId: string;
  /** Tile id within that panel's layout */
  tileId: number;
  width: number;
  height: number;
  round: boolean;
  /** Feature centre from the tile's left and bottom edges, mm */
  fromLeft: number;
  fromBottom: number;
  /** 038 — `tileId` is in the band's layout, not the panel's */
  band?: true;
}

/** 038 — the accent band, laid. Derived, never stored. */
export interface BandLayout {
  tileConfig: TileConfig;
  rows: number;
  /** Bottom edge above the panel bottoms, and the band's own height, mm */
  bottom: number;
  height: number;
  /** The field's joint, kept clear above and below it, mm */
  gap: number;
  /** The walls it is on. Tile ids are unique over all of them. */
  panels: {
    panelId: string;
    /** Its strip in panel coordinates (y down) */
    top: number;
    bottom: number;
    result: LayoutResult;
  }[];
  /** Counts and areas over the walls; `tiles` is empty */
  total: LayoutResult;
  /** The field's course under the band: as cut, and whole. Absent without level joints, or with nothing below. */
  below?: { height: number; whole: number };
  /** The nearest bottom edge that leaves the course below whole; absent when it is, or when there is none */
  lineUp?: number;
  /** What the band runs into, in plain words */
  notes: string[];
}

export type NicheFaceKind = 'back' | 'left' | 'right' | 'top' | 'sill' | 'shelf-top' | 'shelf-under' | 'shelf-front';

/**
 * 032 — one flat surface inside a niche, laid. Its own coordinates are the
 * niche unfolded round its back, as you face each surface: x right, y down.
 */
export interface NicheFace {
  /** Unique in the niche: 'back-0', 'shelf-top-1' */
  id: string;
  kind: NicheFaceKind;
  /** The space between shelves (0 = the lowest), or the shelf (0 = the lowest) */
  index: number;
  /** Where the face meets the wall's plane, panel coordinates (y down): see `nichePoint` */
  at: Vec2;
  width: number;
  height: number;
  result: LayoutResult;
}

/** 032 — a niche's inside, laid. Derived, never stored. */
export interface NicheLayout {
  panelId: string;
  featureId: string;
  /** The opening in panel coordinates (y down) */
  box: Rect;
  depth: number;
  tileConfig: TileConfig;
  /** A different product from the run's tile */
  ownTile: boolean;
  /** Shelves laid: top edge in panel coordinates (y down) */
  shelves: { y: number; thickness: number }[];
  faces: NicheFace[];
  /** Tiles used and area laid; `tiles` is empty — the faces hold them. Strips share tiles, so fewer than the pieces. */
  total: LayoutResult;
  /** Cut pieces in all */
  pieces: number;
  /** What was left out, and why */
  issues: string[];
}

export type BenchFaceKind = 'top' | 'front' | 'left' | 'right';

/** 039 — one face of a bench, laid. Its own coordinates: x right, y down as you look at it; the top's y runs out from the wall. */
export interface BenchFace {
  id: BenchFaceKind;
  width: number;
  height: number;
  result: LayoutResult;
}

/** 039 — a bench, laid. Derived, never stored. */
export interface BenchLayout {
  panelId: string;
  /** What stands in front of its wall, panel coordinates (y down); the slab included */
  box: Rect;
  depth: number;
  /** Thickness of a slab top, mm */
  slab?: number;
  tileConfig: TileConfig;
  /** A different product from the run's tile */
  ownTile: boolean;
  faces: BenchFace[];
  /** Counts and area over the faces; `tiles` is empty */
  total: LayoutResult;
  /** A height near by that leaves the wall's course above it whole, when it is not */
  lineUp?: number;
}

/** A laid run. Derived, never stored. */
export interface RunLayout {
  runId: string;
  panels: {
    panelId: string;
    x0: number;
    /** The frame origin this panel was set out from, run engine space (y down) */
    setOut: Vec2;
    offset: { x: number; y: number };
    /** 038 — the offset of the field above the band; `offset` is then that of the field below */
    above?: { x: number; y: number };
    /** 043 — where its top slopes, panel coordinates (y down); absent when level */
    slopes?: Slope[];
    result: LayoutResult;
  }[];
  holes: RunHole[];
  /** Summed over the panels; `tiles` is empty — the panels hold them */
  total: LayoutResult;
  /** 032 — niches tiled inside; absent when there are none. Not in `total`: `runProducts` adds them up. */
  interiors?: NicheLayout[];
  /** 038 — absent without one. Not in `total`, which is the field's: field + band is what the walls have tiled. */
  band?: BandLayout;
  /** 039 — absent without one. Not in `total`: `runProducts` adds them up. */
  benches?: BenchLayout[];
  /** 043 — the tiled tops of half walls; absent without one. Not in `total`: `runProducts` adds them up. */
  caps?: CapLayout[];
  /** With a start height: the ledger and the cut height of the course below it */
  ledger?: { height: number; bottomCourse: number };
  issues: RunIssue[];
}

// ─── Obstacle (future-ready) ──────────────────────────────────────────────────

export type ObstacleShape = 'circle' | 'square' | 'rect' | 'polygon';

export interface Obstacle {
  id: string;
  type: 'drain' | 'door' | 'window' | 'niche';
  shape: ObstacleShape;
  position: Vec2;
  /** For circle: radius; for square: side; for rect: width,height */
  dimensions: Record<string, number>;
  /** Future: polygon boundary for arbitrary shapes */
  boundary?: Polygon;
}

// ─── Placed Tile ──────────────────────────────────────────────────────────────

export interface PlacedTile {
  /** Index in tile array */
  id: number;
  /** Original unclipped polygon (4 vertices for rect) */
  original: Polygon;
  /** Clipped polygon (may have <4 or >4 vertices after clipping) */
  clipped: Polygon;
  /**
   * Every piece the tile was cut into. A concave outline can split one tile
   * into two disjoint pieces (a narrow doorway does exactly that), so this is
   * the full truth; `clipped` is the largest piece.
   */
  pieces: Polygon[];
  /** Area of the clipped portion in mm² */
  clippedArea: number;
  /** Area of the original tile in mm² */
  originalArea: number;
  /** Whether the tile is fully inside the room */
  isFull: boolean;
  /** Whether the tile was completely outside (should be discarded) */
  isOutside: boolean;
  /** The ratio clippedArea / originalArea */
  coverageRatio: number;
  /** Colour in a two-colour pattern (checkerboard); absent otherwise */
  variant?: TileVariant;
  /** 017 — size or hand in a multi-part pattern; absent otherwise */
  part?: number;
}

// ─── Layout Result ────────────────────────────────────────────────────────────

export interface LayoutResult {
  tiles: PlacedTile[];
  fullTileCount: number;
  cutTileCount: number;
  totalTileArea: number;
  roomArea: number;
  wastePercentage: number;
  smallestCutPiece: number;
  optimizationScore: number;
  offsetX: number;
  offsetY: number;
  /** Two-colour patterns: full and cut counts per colour, light then dark */
  variantCounts?: [{ full: number; cut: number }, { full: number; cut: number }];
  /** 017 — multi-part patterns: full and cut counts per part (`patternParts`) */
  partCounts?: { full: number; cut: number }[];
  /** 017 — the border, rug and frame laid with the field (single room with a mix) */
  regions?: RegionLayout[];
  /** 039 — the shower's curb, tiled; absent without. Not floor: `floorArea` leaves it out. */
  curb?: CurbLayout;
  /** 017 — with regions: the whole floor's area (the field's `roomArea` excludes them) */
  floorArea?: number;
  /** 041 — the tile baseboard; not part of the floor's counts or area above */
  base?: BaseLayout;
}

// ─── Tile baseboards (041) ────────────────────────────────────────────────────

/**
 * A row of tile along the bottom of a room's walls, as saved. `W` names a wall:
 * an edge of the single room's outline, or a `WallRef` in a floor plan.
 */
export interface Baseboard<W = number> {
  on: boolean;
  /** Of the strips cut from the floor tile, mm (its own tile has its own) */
  height: number;
  source: 'floor' | 'own';
  /** Its own tile: `width` along the wall, `height` up it, mm */
  tile?: { width: number; height: number };
  /** Outside corners; inside corners are always butted */
  corner: 'mitre' | 'butt';
  /** Cut from the floor tile: use the strips from its middle too, a cut edge up */
  cutEdges?: boolean;
  /** Round cut-outs and free-standing walls too */
  islands?: boolean;
  /** Walls without one */
  skip?: W[];
  openings?: BaseGap<W>[];
}

/** A stretch of wall without a baseboard: a door, a vanity. */
export interface BaseGap<W = number> {
  wall: W;
  width: number;
  /** From the wall's left end as you face it, mm; absent = in its middle */
  at?: number;
}

/** One edge of the outline, from its left end to its right as you face the wall. */
export interface BaseEdge {
  a: Vec2;
  b: Vec2;
  /** Index of the edge in its outline */
  wall: number;
  /** In a plan: the wall it lies along */
  ref?: WallRef;
  skip?: true;
  /** From `a`, mm */
  gaps: [number, number][];
}

/** A baseboard resolved to lines: what the engine lays. */
export interface RoomBase extends Omit<Baseboard, 'on' | 'skip' | 'openings' | 'islands'> {
  /** The room's walls, then (when asked for) each cut-out's and free-standing wall's sides */
  rings: { island?: true; edges: BaseEdge[] }[];
  /** In a plan: how many of its left-out walls and gaps are on walls that are gone */
  lost?: number;
}

export interface BasePiece {
  /** Along the wall from its left end, mm: past the ends where an outside corner is mitred or lapped */
  from: number;
  to: number;
  /** Mitred at that end; the length is to the long point */
  mitre?: 'left' | 'right' | 'both';
  /** Laid as it comes out of the box */
  full: boolean;
}

/** An unbroken stretch of baseboard on one wall. */
export interface BaseRun {
  from: number;
  to: number;
  /** Joints on the floor's; full pieces from one end; one piece */
  setOut: 'floor' | 'own' | 'single';
  /** With 'own': the floor's joints could be met, but only by leaving a sliver */
  sliver?: true;
  pieces: BasePiece[];
}

export interface BaseWall {
  /** The edges it is made of (more than one where they lie in one line) */
  walls: number[];
  island?: number;
  a: Vec2;
  b: Vec2;
  /** Finish face to finish face, mm */
  length: number;
  runs: BaseRun[];
}

/** Why a floor tile cannot give the strips. */
export type BaseIssue = 'pattern' | 'height';

export interface BaseLayout {
  source: 'floor' | 'own';
  issue?: BaseIssue;
  /** The tile it is bought as: the floor's, or its own */
  tileConfig: TileConfig;
  /** Piece length and height, mm */
  piece: { width: number; height: number };
  /** Off the wall, mm */
  thickness: number;
  /** Strips out of one tile; 1 for its own tile */
  perTile: number;
  /** Total laid, mm */
  length: number;
  walls: BaseWall[];
  /** Counts in tiles bought, areas of the baseboard; `tiles` are its pieces, laid down on the floor at their wall */
  result: LayoutResult;
}

// ─── Borders and rugs (017) ───────────────────────────────────────────────────

/** A band of tile — a border, or a rug's frame. The tile's long side runs along the band. */
export interface BandSpec {
  /** The band tile's size, mm (either way round) */
  width: number;
  height: number;
  /** Rows of it, 1–4 */
  rows: number;
  corners: 'mitre' | 'butt';
}

export interface BorderSpec extends BandSpec {
  /** From the walls to the border's outer edge, mm (0 = against the wall) */
  inset: number;
}

/** A rug (inlay): a rectangle with its own tile and pattern, optionally framed. Room coordinates. */
export interface InlaySpec {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Its tile and pattern; the grout is the field's */
  tile: Omit<TileConfig, 'grout'>;
  alignment: 'center-tile' | 'center-grout';
  frame?: BandSpec;
}

export interface RoomMix {
  border?: BorderSpec;
  inlay?: InlaySpec;
}

/** 'curb' (039) is a product like these, but not on the floor: `LayoutResult.curb`, never in `regions` */
export type RegionId = 'border' | 'inlay' | 'frame' | 'curb';

/** A part of the floor laid apart from the field, with its own product. Derived, never stored. */
export interface RegionLayout {
  id: RegionId;
  tileConfig: TileConfig;
  result: LayoutResult;
  /** What the region covers (for drawing its edge), room coordinates */
  outline: Polygon[];
  /** Border/frame corners, for the default overage */
  corners?: 'mitre' | 'butt';
}

export interface CurbFace {
  id: 'outside' | 'top' | 'inside';
  /** Where it starts on the unfolded curb, mm */
  y: number;
  width: number;
  height: number;
}

/**
 * 039 — a tiled curb. `result` and `outline` are the curb unfolded as seen from
 * inside the shower, y down: the outside face, the top, the inside face.
 * `curbPoint` puts a point of it back. Strips share tiles, so its count is less
 * than its `pieces`. Derived, never stored.
 */
export interface CurbLayout extends RegionLayout {
  id: 'curb';
  /** Cut pieces in all */
  pieces: number;
  length: number;
  height: number;
  width: number;
  faces: CurbFace[];
  /** Its left end on the pan's edge as you face out, room coordinates, and unit vectors along it and out */
  at: { a: Vec2; along: Vec2; out: Vec2 };
}

// ─── Optimization ─────────────────────────────────────────────────────────────

export interface OptimizationWeights {
  /** Weight for minimum cut area (higher = prefer larger cuts) */
  alpha: number;
  /** Weight for waste percentage (higher = penalize waste more) */
  beta: number;
}

export interface OptimizationConfig {
  weights: OptimizationWeights;
  /** Phase 1 sampling step as fraction of tile unit (e.g. 0.5) */
  coarseStep: number;
  /** Phase 2 refinement step as fraction of tile unit (e.g. 0.1) */
  fineStep: number;
  /** Radius around best coarse candidate to refine (in fraction of tile) */
  refineRadius: number;
  /**
   * Search x only, with offsetY fixed here (014: a wall's ledger is a physical
   * board — the optimiser may slide the layout along it, never up or down).
   * Absent: the usual two-axis search, unchanged.
   */
  lockOffsetY?: number;
}

export const DEFAULT_OPTIMIZATION_CONFIG: OptimizationConfig = {
  weights: { alpha: 0.7, beta: 0.3 },
  coarseStep: 0.5,
  fineStep: 0.1,
  refineRadius: 0.5,
};

// ─── Worker Messages ──────────────────────────────────────────────────────────

export interface LayoutRequest {
  type: 'compute-layout';
  room: Room;
  tileConfig: TileConfig;
  optimizationConfig: OptimizationConfig;
  /**
   * Reuse this offset instead of searching. Used while a corner is being
   * dragged: one layout is a few tens of ms, a full search is hundreds, and
   * the search re-runs the moment the drag ends anyway.
   */
  offset?: { x: number; y: number };
  requestId: string;
}

export interface LayoutResponse {
  type: 'layout-result';
  result: LayoutResult;
  requestId: string;
  computeTimeMs: number;
}

export interface OptimizeRequest {
  type: 'optimize';
  room: Room;
  tileConfig: TileConfig;
  optimizationConfig: OptimizationConfig;
  /** When omitted or 'optimize', the offset is searched; otherwise it's fixed */
  alignment?: AlignmentMode;
  requestId: string;
}

export interface OptimizeResponse {
  type: 'optimize-result';
  result: LayoutResult;
  requestId: string;
  computeTimeMs: number;
  candidatesEvaluated: number;
}

/**
 * A request that failed. Without this the main thread has no way to tell a
 * slow layout from a dead one, and the "computing" state never clears.
 */
export interface WorkerErrorResponse {
  type: 'error';
  requestId: string;
  message: string;
}

/** One room of a pattern group, already in layout coordinates */
export interface GroupMemberInput {
  roomId: string;
  room: Room;
  /** Plan-space position of the room's (0, 0) */
  origin: Vec2;
}

/**
 * Lay a pattern group out as one floor (008, R11). With `offset` the search
 * is skipped — the drag fast path, as `LayoutRequest.offset` is for one room.
 */
export interface OptimizeGroupRequest {
  type: 'optimize-group';
  members: GroupMemberInput[];
  tileConfig: TileConfig;
  optimizationConfig: OptimizationConfig;
  alignment: AlignmentMode;
  /** The group's plan-space pattern frame */
  frame: { origin: Vec2; angle: number };
  offset?: { x: number; y: number };
  requestId: string;
}

export interface GroupResultResponse {
  type: 'group-result';
  results: { roomId: string; result: LayoutResult }[];
  offset: { x: number; y: number };
  requestId: string;
  computeTimeMs: number;
  candidatesEvaluated: number;
}

/** 014 — lay one wall run; the worker builds its surfaces itself */
export interface LayoutRunRequest {
  type: 'layout-run';
  run: WallRun;
  optimizationConfig: OptimizationConfig;
  requestId: string;
}

export interface RunResultResponse {
  type: 'run-result';
  layout: RunLayout;
  requestId: string;
  computeTimeMs: number;
}

/** 023 — one set-out card: an alignment, and the room with that card's anchor */
export interface SetOutVariantInput {
  id: string;
  alignment: AlignmentMode;
  room: Room;
  /** A different tile (turned) for this variant; the request's tile otherwise */
  tileConfig?: TileConfig;
}

/** 023 R3 — lay the room out once per set-out card, for the pictures and the check */
export interface SetOutOptionsRequest {
  type: 'setout-options';
  tileConfig: TileConfig;
  optimizationConfig: OptimizationConfig;
  variants: SetOutVariantInput[];
  requestId: string;
}

export interface SetOutOptionsResponse {
  type: 'setout-options-result';
  options: import('../cuts/quality').SetOutOption[];
  requestId: string;
  computeTimeMs: number;
}

/** 025 R2 — lay a wall run once per variant (and as it is), for the check's fixes and the cards */
export interface RunOptionsRequest {
  type: 'run-options';
  optimizationConfig: OptimizationConfig;
  variants: { id: string; run: WallRun }[];
  requestId: string;
}

export interface RunOptionsResponse {
  type: 'run-options-result';
  options: import('../walls/quality').RunOption[];
  requestId: string;
  computeTimeMs: number;
}

export type WorkerRequest = LayoutRequest | OptimizeRequest | OptimizeGroupRequest | LayoutRunRequest | SetOutOptionsRequest | RunOptionsRequest;
export type WorkerResponse =
  | LayoutResponse
  | OptimizeResponse
  | GroupResultResponse
  | RunResultResponse
  | SetOutOptionsResponse
  | RunOptionsResponse
  | WorkerErrorResponse;

// ─── Shower floors (016) ──────────────────────────────────────────────────────

/**
 * A shower drain, in room coordinates (mm, y down — the space of `Room.anchor`).
 * Walls are edge indices of the room outline: `rectShape` for a rectangle
 * (top 0, right 1, bottom 2, left 3), `shape.boundary` for a drawn one.
 */
export type ShowerDrain =
  | {
      kind: 'centre';
      at: Vec2;
      /** Grate side, mm (a square grate) */
      size: number;
      /** Grate set-out: free, a tile centred on it, or a joint crossing on it (011 point anchor) */
      setOut?: 'free' | 'tile' | 'joint';
    }
  | {
      kind: 'linear';
      /** The wall the channel runs parallel to */
      wall: number;
      /** From that wall to the channel's centre line, mm */
      offset: number;
      /** Channel length, mm — centred along the wall */
      length: number;
      /** Channel (grate) width, mm */
      width: number;
    };

/** 039 — how the curb is tiled. Its wall and height are the shower's. Turning `on` off keeps the rest. */
export interface CurbTile {
  on: boolean;
  /** Its thickness: how wide the top is, mm */
  width: number;
  /** Shorter than its wall, mm; absent = all of it */
  length?: number;
  /** Absent = the floor's tile */
  tile?: TileConfig;
}

export interface ShowerFloor {
  drain: ShowerDrain;
  /** Fall per unit run at the farthest wall: ¼ in/ft = 1/48 */
  slope: number;
  /** The curb: on which wall and how high above the finished floor next to it, mm. Null = curbless. */
  curb: { wall: number; height: number } | null;
  /** Perimeter rise above which the engine flags the bed as too thick, mm; absent = the default */
  maxRise?: number;
}
