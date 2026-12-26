import type {
  DerivedFloors,
  LayoutResult,
  OptimizationWeights,
  Plan,
  PlanRoom,
  PatternGroup,
  RoomTileSettings,
  TileConfig,
  AlignmentMode,
  Vec2,
  WallRun,
  RunLayout,
  StairFlight,
} from '@tileflow/geometry';
import { boundingBoxOf } from '@tileflow/geometry';
import { layoutUnits, productLines, rowOrders } from '../utils/order';
import { stairLines } from '../utils/stairOrder';
import { runLines } from '../utils/runOrder';
import type { BufferOf } from './orderStore';

/**
 * Pure helpers for the store's floor-plan state. Kept out of the store body so
 * the rules — whose settings a grouped room uses, what happens to a group when
 * a room leaves it — are in one readable place.
 */

export function roomById(plan: Plan, id: string | null): PlanRoom | undefined {
  return id ? plan.rooms.find((r) => r.id === id) : undefined;
}

export function groupOf(plan: Plan, room: PlanRoom | undefined): PatternGroup | undefined {
  return room?.groupId ? plan.groups.find((g) => g.id === room.groupId) : undefined;
}

/** The tile settings a room is actually laid with: its group's, if it has one. */
export function settingsOf(plan: Plan, room: PlanRoom): RoomTileSettings {
  const g = groupOf(plan, room);
  const src = g ?? room;
  return {
    tileConfig: { ...src.tileConfig },
    alignment: src.alignment,
    weights: { ...src.weights },
  };
}

export interface SettingsPatch {
  tileConfig?: Partial<TileConfig>;
  alignment?: AlignmentMode;
  weights?: Partial<OptimizationWeights>;
}

/** Apply a settings change to a room — or to its whole group. */
export function patchSettings(plan: Plan, roomId: string, patch: SettingsPatch): Plan {
  const room = roomById(plan, roomId);
  if (!room) return plan;
  const apply = <T extends RoomTileSettings>(s: T): T => ({
    ...s,
    tileConfig: { ...s.tileConfig, ...patch.tileConfig },
    alignment: patch.alignment ?? s.alignment,
    weights: { ...s.weights, ...patch.weights },
  });

  const g = groupOf(plan, room);
  if (g) {
    return { ...plan, groups: plan.groups.map((x) => (x.id === g.id ? apply(x) : x)) };
  }
  return { ...plan, rooms: plan.rooms.map((r) => (r.id === roomId ? apply(r) : r)) };
}

/**
 * Take a room out of its group. It keeps a copy of the group's settings, so
 * nothing on screen changes until it is edited. A group left with one room is
 * dissolved the same way.
 */
export function leaveGroup(plan: Plan, roomId: string): Plan {
  const room = roomById(plan, roomId);
  const g = groupOf(plan, room);
  if (!room || !g) return plan;

  const remaining = g.roomIds.filter((id) => id !== roomId);
  const dissolve = remaining.length < 2;
  const released = new Set(dissolve ? [roomId, ...remaining] : [roomId]);
  const settings = { tileConfig: { ...g.tileConfig }, alignment: g.alignment, weights: { ...g.weights } };

  return {
    ...plan,
    rooms: plan.rooms.map((r) =>
      released.has(r.id) ? { ...r, ...settings, groupId: undefined } : r
    ),
    groups: dissolve
      ? plan.groups.filter((x) => x.id !== g.id)
      : plan.groups.map((x) => (x.id === g.id ? { ...x, roomIds: remaining } : x)),
  };
}

/**
 * Continue `fromId`'s pattern into `intoId`. If `fromId` is already grouped
 * the other room joins that group; otherwise a new group starts with
 * `fromId`'s settings. A room already in another group leaves it first.
 */
export function joinGroup(plan: Plan, fromId: string, intoId: string, newGroupId: string): Plan {
  if (fromId === intoId) return plan;
  let next = plan;
  const into = roomById(next, intoId);
  if (into?.groupId && into.groupId !== roomById(next, fromId)?.groupId) next = leaveGroup(next, intoId);

  const from = roomById(next, fromId);
  if (!from) return plan;
  const existing = groupOf(next, from);

  if (existing) {
    if (existing.roomIds.includes(intoId)) return next;
    return {
      ...next,
      groups: next.groups.map((g) =>
        g.id === existing.id ? { ...g, roomIds: [...g.roomIds, intoId] } : g
      ),
      rooms: next.rooms.map((r) => (r.id === intoId ? { ...r, groupId: existing.id } : r)),
    };
  }

  const group: PatternGroup = {
    id: newGroupId,
    roomIds: [fromId, intoId],
    tileConfig: { ...from.tileConfig },
    alignment: from.alignment,
    weights: { ...from.weights },
    referenceWallId: from.referenceWallId,
  };
  return {
    ...next,
    groups: [...next.groups, group],
    rooms: next.rooms.map((r) =>
      r.id === fromId || r.id === intoId ? { ...r, groupId: group.id } : r
    ),
  };
}

/** Delete a room, dissolving its group if that leaves one room in it. */
export function deleteRoom(plan: Plan, roomId: string): Plan {
  const next = leaveGroup(plan, roomId);
  return { ...next, rooms: next.rooms.filter((r) => r.id !== roomId) };
}

export function nextRoomName(plan: Plan): string {
  let n = plan.rooms.length + 1;
  const names = new Set(plan.rooms.map((r) => r.name));
  while (names.has(`Room ${n}`)) n++;
  return `Room ${n}`;
}

/** Nodes with one wall: the open ends to show when walls don't close. */
export function openEnds(plan: Plan): Vec2[] {
  const degree = new Map<string, number>();
  for (const w of plan.walls) {
    degree.set(w.a, (degree.get(w.a) ?? 0) + 1);
    degree.set(w.b, (degree.get(w.b) ?? 0) + 1);
  }
  return plan.nodes.filter((n) => degree.get(n.id) === 1).map((n) => n.position);
}

/** Plan extents for fitting the view; null for a plan with nothing drawn. */
export function planBounds(plan: Plan): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (plan.nodes.length === 0) return null;
  return boundingBoxOf([{ vertices: plan.nodes.map((n) => n.position) }]);
}

export interface TileTotal {
  /** Stable key: size and pattern */
  key: string;
  tileConfig: TileConfig;
  tiles: number;
  cuts: number;
  area: number;
  rooms: string[];
  /** Two-colour patterns: tiles placed per colour, light then dark (013) */
  colours?: number[];
  /** 031 — a room's border, rug or rug frame: a row of its own, at its own overage */
  region?: string;
  /** 014 — a wall run's tile: its own row, never summed with a floor's (AC-6.4) */
  walls?: boolean;
  /**
   * 015 — Σ tilesᵢ × (100 + bufferᵢ) per colour over the row's rooms or runs:
   * exact, so `rowOrders` rounds once (AC-1.4)
   */
  units: number[];
  /** 015 — the buffers of the rooms or runs in the row, for its label */
  buffers: number[];
  /** 041 — of `units`, those for baseboards cut from this tile */
  baseUnits?: number[];
}

/** 041 — how many of a row's ordered tiles its baseboards add; 0 without any. */
export function baseTilesIn(row: Pick<TileTotal, 'units' | 'baseUnits'>): number {
  if (!row.baseUnits) return 0;
  const total = (units: number[]) => rowOrders({ units }).reduce((a, n) => a + n, 0);
  return total(row.units) - total(row.units.map((n, i) => n - (row.baseUnits![i] ?? 0)));
}

/** 015 — add one layout's units at its buffer to a row. */
function addOrder(row: TileTotal, layout: LayoutResult, pct: number) {
  const add = layoutUnits(layout, pct);
  row.units = row.units.length ? row.units.map((n, i) => n + (add[i] ?? 0)) : add;
  if (!row.buffers.includes(pct)) row.buffers.push(pct);
}

/**
 * Tile per product (size + pattern) across rooms, summed from engine layouts;
 * a border, rug and frame are rows of their own (031), as they are products of their own.
 * Rooms in one pattern group share a product by construction.
 */
export function tileTotals(
  plan: Plan,
  derived: DerivedFloors | null,
  roomLayouts: Record<string, LayoutResult>,
  bufferOf: BufferOf,
  only?: Set<string>
): TileTotal[] {
  const rows = new Map<string, TileTotal>();
  for (const r of plan.rooms) {
    if (only && !only.has(r.id)) continue;
    const layout = roomLayouts[r.id];
    if (!layout || derived?.rooms.get(r.id)?.status !== 'ok') continue;
    const field = settingsOf(plan, r).tileConfig;
    for (const line of productLines(layout, field, bufferOf('room', r.id, field.pattern))) {
      const { tile: tileConfig, layout: l } = line;
      // 041 — a baseboard cut from the floor tile is bought with it: in its row, but not its area.
      const region = line.id === 'field' || line.joined ? undefined : line.name;
      const key = `${tileConfig.width.toFixed(3)}×${tileConfig.height.toFixed(3)}|${tileConfig.pattern}${region ? `|${line.id}` : ''}`;
      const row = rows.get(key) ?? { key, tileConfig, tiles: 0, cuts: 0, area: 0, rooms: [], units: [], buffers: [], ...(region ? { region } : {}) };
      row.tiles += l.fullTileCount + l.cutTileCount;
      addOrder(row, l, line.pct);
      if (l.variantCounts) {
        const add = l.variantCounts.map((c) => c.full + c.cut);
        row.colours = row.colours ? row.colours.map((n, i) => n + add[i]) : add;
      }
      row.cuts += l.cutTileCount;
      if (line.joined) {
        const add = layoutUnits(l, line.pct);
        row.baseUnits = add.map((n, i) => n + (row.baseUnits?.[i] ?? 0));
      } else {
        row.area += line.areaMm2;
        row.rooms.push(r.name);
      }
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}

/**
 * 014 AC-6.4 — wall tile per product across the runs, as rows of their own
 * beside the floor's: same size, different surface, so they are not added
 * together (combining them is 015). `rooms` holds the run names.
 */
export function wallTotals(runs: WallRun[], runLayouts: Record<string, RunLayout>, bufferOf: BufferOf): TileTotal[] {
  const rows = new Map<string, TileTotal>();
  for (const run of runs) {
    const laid = runLayouts[run.id];
    if (!laid?.total) continue;
    // 032 — the run's tile, then any other its niches have.
    for (const line of runLines(run, laid, bufferOf('run', run.id, run.tileConfig.pattern))) {
      const layout = line.counts;
      const t = line.tile;
      const key = `walls|${t.width.toFixed(3)}×${t.height.toFixed(3)}|${t.pattern}`;
      const row = rows.get(key) ?? { key, tileConfig: t, tiles: 0, cuts: 0, area: 0, rooms: [], walls: true, units: [], buffers: [] };
      row.tiles += layout.fullTileCount + layout.cutTileCount;
      addOrder(row, layout, line.pct);
      if (layout.variantCounts) {
        const add = layout.variantCounts.map((c) => c.full + c.cut);
        row.colours = row.colours ? row.colours.map((n, i) => n + add[i]) : add;
      }
      row.cuts += layout.cutTileCount;
      row.area += layout.roomArea;
      if (!row.rooms.includes(run.name)) row.rooms.push(run.name);
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}

/** 042 — stair tile per product: treads as a floor's, with the risers in the same tile; risers in their own as a wall's. */
export function stairTotals(stairs: StairFlight[], bufferOf: BufferOf): TileTotal[] {
  const rows = new Map<string, TileTotal>();
  for (const f of stairs) {
    const lines = stairLines(f, bufferOf('run', f.id, f.tileConfig.pattern));
    for (const line of lines) {
      const { tile: t, counts } = line;
      const walls = line.kind === 'wall' && !line.joined;
      const region = walls ? 'Risers' : lines.some((l) => l.joined) ? 'Treads and risers' : 'Treads';
      const key = `stairs|${region}|${t.width.toFixed(3)}×${t.height.toFixed(3)}|${t.pattern}`;
      const row = rows.get(key) ?? { key, tileConfig: t, tiles: 0, cuts: 0, area: 0, rooms: [], region, ...(walls ? { walls: true } : {}), units: [], buffers: [] };
      row.tiles += line.placed;
      addOrder(row, counts, line.pct);
      if (counts.variantCounts) {
        const add = counts.variantCounts.map((c) => c.full + c.cut);
        row.colours = row.colours ? row.colours.map((n, i) => n + add[i]) : add;
      }
      row.cuts += counts.cutTileCount;
      row.area += counts.roomArea;
      if (!row.rooms.includes(f.name)) row.rooms.push(f.name);
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}
