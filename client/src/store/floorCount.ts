import type { DoorStrip, Plan, Room, RoomMix, StairFlight, TileConfig, WallRun } from '@tileflow/geometry';
import { DEFAULT_ROOM, DEFAULT_TILE } from './defaults';
import { useOrderStore } from './orderStore';
import { useTileFlowStore } from './tileFlowStore';

/**
 * 029 R4 — a single-room project always has a floor, even when only walls are
 * being tiled. With wall runs or stairs in the job, the floor the app opened with is not
 * counted until it is changed or asked for; the user's choice wins either way.
 */
export interface FloorState {
  plan: Plan | null;
  room: Room;
  tileConfig: TileConfig;
  mix: RoomMix | null;
  wallRuns: WallRun[];
  stairs: StairFlight[];
  strips?: DoorStrip[];
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** Still the floor the app opens with: nobody has sized, drawn or tiled it. */
export function floorUntouched({ room, tileConfig: t, mix, strips }: Pick<FloorState, 'room' | 'tileConfig' | 'mix' | 'strips'>): boolean {
  return (
    !room.shape && !room.shower && !room.heat && !room.anchor && !mix?.border && !mix?.inlay && !strips?.length &&
    same(room.width, DEFAULT_ROOM.width) && same(room.height, DEFAULT_ROOM.height) &&
    same(t.width, DEFAULT_TILE.width) && same(t.height, DEFAULT_TILE.height) && same(t.grout, DEFAULT_TILE.grout) &&
    t.pattern === DEFAULT_TILE.pattern
  );
}

export function floorLeftOut(s: FloorState, choice: boolean | undefined): boolean {
  if (s.plan || (s.wallRuns.length === 0 && s.stairs.length === 0)) return false;
  return choice !== undefined ? !choice : floorUntouched(s);
}

export function useFloorLeftOut(): boolean {
  const choice = useOrderStore((s) => s.floor);
  return useTileFlowStore((s) => floorLeftOut(s, choice));
}
