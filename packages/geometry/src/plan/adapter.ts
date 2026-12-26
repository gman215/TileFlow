/**
 * The seam between the plan and the tile engine.
 *
 * The engine knows nothing about walls: it tiles a `Room` whose outline sits
 * at the origin. `toLayoutRoom` hands it exactly that, and returns the shift
 * so the canvas can put the tiles back where the room is in the plan.
 * `planFromRoom` goes the other way, for "Convert to floor plan".
 */

import {
  AlignmentMode,
  Baseboard,
  DerivedRoom,
  OptimizationWeights,
  Plan,
  PlanRoom,
  Polygon,
  Room,
  RoomMix,
  RoomShape,
  TileConfig,
  Vec2,
} from '../types';
import { boundingBoxOf, normalizeShape, pointInPolygon, rectShape } from '../utils/math';
import { presetAssembly, ASSEMBLY_PRESETS, cloneAssembly } from './assemblies';
import { interiorPoint, isShowerRoom } from './derive';
import { edgeMiddle, planShower, showerFor } from './shower';
import { clearOf, moveBase, renameBaseWalls } from '../baseboard/room';
import { moveHeat } from '../heat/systems';
import { newId } from './edit';
import { DEFAULT_HEADER_RULES, IMPERIAL_FRAMING, METRIC_FRAMING } from '../framing/defaults';

export interface LayoutRoom {
  room: Room;
  /** Plan-space position of the layout room's (0, 0) */
  origin: Vec2;
}

/**
 * A derived room as the engine's input. Returns null when the room has no
 * floor to tile (not enclosed, or redundant).
 */
export function toLayoutRoom(derived: DerivedRoom, room: PlanRoom): LayoutRoom | null {
  if (derived.status !== 'ok' || !derived.tileBoundary) return null;

  const index = room.referenceWallId ? derived.edgeWalls.indexOf(room.referenceWallId) : -1;
  const shape: RoomShape = {
    boundary: derived.tileBoundary,
    // 039 — benches last: a cut-out's number is what it was.
    holes: derived.benches ? [...derived.holes, ...derived.benches] : derived.holes,
    referenceWall: index >= 0 ? index : undefined,
  };
  // The anchor rides along (011). Derived holes list free-standing islands
  // first, then the room's hand-drawn cut-outs, so a cut-out anchor's index
  // shifts by the island count; a point is in plan space, and normalising
  // below moves it with the outline. A grouped room shares the group's frame,
  // so its own anchor would contradict it — left out.
  if (room.anchor && !room.groupId) {
    const islands = derived.holes.length - room.holes.length;
    shape.anchor = room.anchor.kind === 'point' ? room.anchor : { ...room.anchor, hole: room.anchor.hole + islands };
  }

  const bb = boundingBoxOf([shape.boundary, ...shape.holes]);
  const { shape: normalized, width, height } = normalizeShape(shape);
  const origin = { x: bb.minX, y: bb.minY };
  const out: Room = { width, height, shape: normalized };
  if (room.mix && (room.mix.border || room.mix.inlay)) {
    out.mix = moveMix(room.mix, -origin.x, -origin.y);
    if (derived.wallLine) {
      out.wallLine = { vertices: derived.wallLine.vertices.map((v) => ({ x: v.x - origin.x, y: v.y - origin.y })) };
    }
  }
  if (room.shower && isShowerRoom(room)) {
    out.shower = showerFor(derived, room.shower, origin);
    if (room.curbTile) out.curbTile = room.curbTile;
  }
  if (room.heat) out.heat = moveHeat(room.heat, -origin.x, -origin.y); // 044
  if (derived.base) out.base = moveBase(clearOf(derived.base, derived.benches), -origin.x, -origin.y);
  return { room: out, origin };
}

/** A mix with its rug moved: plan space ↔ the layout room's own (031). */
export function moveMix(mix: RoomMix, dx: number, dy: number): RoomMix {
  return mix.inlay ? { ...mix, inlay: { ...mix.inlay, x: mix.inlay.x + dx, y: mix.inlay.y + dy } } : mix;
}

export interface RoomTileSettings {
  tileConfig: TileConfig;
  alignment: AlignmentMode;
  weights: OptimizationWeights;
}

/**
 * Wrap a single room in walls without changing its floor.
 *
 * Each outline edge becomes a wall whose finish face *is* that edge, with the
 * wall body outside the room, and the expansion gap starts at zero — so the
 * tiled polygon is the old outline exactly and the tile count does not move.
 * Cut-outs stay hand-drawn cut-outs of the new room.
 */
export function planFromRoom(
  room: Room,
  settings: RoomTileSettings,
  assemblyId = 'interior-2x4',
  system: 'imperial' | 'metric' = 'imperial',
  /** 041 — its tile baseboard, its walls named by edge */
  baseboard?: Baseboard | null
): Plan {
  const shape = room.shape ?? rectShape(room.width, room.height);
  const boundary = shape.boundary;
  const assembly = presetAssembly(assemblyId) ?? presetAssembly('interior-2x4')!;

  const nodes = boundary.vertices.map((p) => ({ id: newId('n'), position: { ...p } }));
  const n = nodes.length;
  const walls = nodes.map((node, i) => {
    const a = node.position;
    const b = nodes[(i + 1) % n].position;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // A point just off the edge's midpoint, on its right: inside or not?
    const probe = {
      x: (a.x + b.x) / 2 - ((b.y - a.y) / len) * 1,
      y: (a.y + b.y) / 2 + ((b.x - a.x) / len) * 1,
    };
    const roomOnRight = pointInPolygon(probe, boundary);
    return {
      id: newId('w'),
      a: node.id,
      b: nodes[(i + 1) % n].id,
      assemblyId: assembly.id,
      // The finish face on the room's side is the drawn line; the body goes out.
      locationLine: roomOnRight ? ('finish-right' as const) : ('finish-left' as const),
    };
  });

  const holes: Polygon[] = shape.holes.map((h) => ({ vertices: h.vertices.map((p) => ({ ...p })) }));
  const anchor = shape.anchor ?? room.anchor;
  const planRoom: PlanRoom = {
    id: newId('r'),
    name: 'Room 1',
    seed: interiorPoint(boundary, holes),
    holes,
    expansionGap: 0,
    referenceWallId: shape.referenceWall != null ? walls[shape.referenceWall]?.id : undefined,
    tileConfig: { ...settings.tileConfig },
    alignment: settings.alignment,
    weights: { ...settings.weights },
    // The new plan's space is the room's own, so these carry over as they are (031).
    ...(anchor ? { anchor } : {}),
    ...(room.mix ? { mix: room.mix } : {}),
    ...(baseboard ? { baseboard: renameBaseWalls(baseboard, (i) => (walls[i] ? { id: walls[i].id, near: edgeMiddle(boundary, i) } : null)).baseboard } : {}),
    ...(room.shower
      ? { shower: planShower(room.shower, { x: 0, y: 0 }, (i) => (walls[i] ? { id: walls[i].id, near: edgeMiddle(boundary, i) } : null)) }
      : {}),
    ...(room.curbTile ? { curbTile: room.curbTile } : {}),
    ...(room.heat ? { heat: room.heat } : {}),
  };

  return {
    version: 2,
    nodes,
    walls,
    assemblies: [assembly],
    rooms: [planRoom],
    groups: [],
    framingDefaults: { ...(system === 'metric' ? METRIC_FRAMING : IMPERIAL_FRAMING) },
    openings: [],
    junctions: [],
    headerRules: DEFAULT_HEADER_RULES.map((r) => ({ ...r })),
  };
}

/** A plan with nothing drawn and every preset build-up available. */
export function emptyPlan(system: 'imperial' | 'metric' = 'imperial'): Plan {
  return {
    version: 2,
    nodes: [],
    walls: [],
    assemblies: ASSEMBLY_PRESETS.map(cloneAssembly),
    rooms: [],
    groups: [],
    framingDefaults: { ...(system === 'metric' ? METRIC_FRAMING : IMPERIAL_FRAMING) },
    openings: [],
    junctions: [],
    headerRules: DEFAULT_HEADER_RULES.map((r) => ({ ...r })),
  };
}
