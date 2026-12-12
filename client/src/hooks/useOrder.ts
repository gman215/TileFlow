import type { PatternType } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { bufferOf, useOrderStore, SINGLE_ROOM } from '../store/orderStore';
import { bufferFor } from '../utils/order';

/**
 * 015 — the buffer of the layout on screen: the single room, or the active
 * room of a plan. One reader for the stats card, the brief and the estimate,
 * so they cannot disagree (AC-3.1).
 */
export interface ScreenBuffer {
  /** The order store key: a plan room's id, or SINGLE_ROOM */
  id: string;
  pattern: PatternType;
  /** The buffer in force */
  pct: number;
  /** The user's override, when there is one */
  override?: number;
  /** What Auto gives: the pattern default, or a pre-015 project's 10 % */
  auto: number;
}

function screenBuffer(plan: unknown, activeRoomId: string | null, pattern: PatternType, s: ReturnType<typeof useOrderStore.getState>): ScreenBuffer {
  const id = plan && activeRoomId ? activeRoomId : SINGLE_ROOM;
  const override = s.rooms[id];
  return { id, pattern, pct: bufferOf(s, 'room', id, pattern), override, auto: bufferFor(pattern, undefined, s.fallback) };
}

export function useScreenBuffer(): ScreenBuffer {
  const plan = useTileFlowStore((s) => s.plan);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const pattern = useTileFlowStore((s) => s.tileConfig.pattern);
  const order = useOrderStore();
  return screenBuffer(plan, activeRoomId, pattern, order);
}

/** The same, outside React (the AI request builders). */
export function currentScreenBuffer(): ScreenBuffer {
  const { plan, activeRoomId, tileConfig } = useTileFlowStore.getState();
  return screenBuffer(plan, activeRoomId, tileConfig.pattern, useOrderStore.getState());
}

/** A wall run's buffer: its override, or its pattern's default. */
export function useRunBuffer(runId: string | undefined, pattern: PatternType | undefined): { pct: number; override?: number; auto: number } {
  const override = useOrderStore((s) => (runId ? s.runs[runId] : undefined));
  const fallback = useOrderStore((s) => s.fallback);
  const auto = pattern ? bufferFor(pattern, undefined, fallback) : 10;
  return { pct: pattern ? bufferFor(pattern, override, fallback) : auto, override, auto };
}
