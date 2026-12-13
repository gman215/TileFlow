import React, { useEffect, useRef } from 'react';
import { announce } from '../Shell/Announcer';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useGuideStore } from '../../store/guideStore';
import { isStepLine, stepLine } from '../../utils/guide';
import { TOUCH } from '../../utils/device';

/**
 * One line that always says what the current tool does and what to do next
 * (010 R2) — the status-line prompt CAD tools use, so nobody has to guess.
 */
export function useHint(rectActive: boolean, anchorPicking = false): string {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const planTool = useTileFlowStore((s) => s.planTool);
  const draft = useTileFlowStore((s) => s.draft);
  const editMode = useTileFlowStore((s) => s.editMode);
  const room = useTileFlowStore((s) => s.room);
  const selectedWallId = useTileFlowStore((s) => s.selectedWallId);
  const selectedNodeId = useTileFlowStore((s) => s.selectedNodeId);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  // 023 — with nothing else to say, the line says which step you are on (AC-2.1).
  const guided = useGuideStore((s) => s.mode === 'guided');
  const step = useGuideStore((s) => s.step);
  const idle = (fallback: string) => (guided ? stepLine(step, plan ? 'plan' : 'room', TOUCH, Boolean(room.shape)) : fallback);

  if (editMode) return 'Drag any tile to nudge it · click Edit tiles again when done';
  if (anchorPicking)
    return 'Anchor: click inside a cut-out to centre on it · click its edge to start from it · or click any spot on the floor · Esc cancels';

  if (!plan) {
    if (draft?.kind === 'boundary')
      return 'Click each corner · type a length to place it exactly · click the first corner to finish';
    if (draft?.kind === 'hole')
      return "Cut-out: click the corners of an area that isn't tiled · click the first corner to finish";
    return idle(
      room.shape
        ? 'Drag a corner to reshape · retype wall lengths in step 1 · C adds a cut-out'
        : 'Type the room size in step 1, or drag its edges · D draws an L-shape · then pick a tile'
    );
  }

  const activeName = plan.rooms.find((r) => r.id === activeRoomId)?.name ?? 'the room';
  if (draft?.kind === 'walls')
    return 'Wall: click each corner · type a length to place it exactly · Enter or Esc ends';
  if (draft?.kind === 'hole')
    return `Cut-out in ${activeName}: click the corners · click the first corner to finish · Esc cancels`;
  if (planTool === 'room')
    return rectActive
      ? 'Release (or click) at the opposite corner · Esc cancels'
      : 'Room: drag a rectangle to add a room · or click inside closed walls';
  if (planTool === 'wall') return 'Wall: click to start a wall';

  if (selectedWallId)
    return 'Wall selected: drag to slide it · Delete removes it · doors, windows and build-up are in the panel';
  if (selectedNodeId) return 'Corner selected: drag to move it · framing choices are in the panel';

  if (plan.rooms.length === 0) return 'No rooms yet — press R and drag a rectangle to add one';
  const open = plan.rooms.find((r) => derived?.rooms.get(r.id)?.status === 'not-enclosed');
  if (open) return `${open.name} isn't enclosed — press R and click it to see the open wall ends`;
  return idle('Click a room to pick its tile · click a wall to change it · R adds a room');
}

export default function HintBar({ text }: { text: string }) {
  // 023 — a step line carries its Next; on a phone or tablet Next also opens
  // the panels at that step, the one place the step's controls are (AC-2.3).
  const step = useGuideStore((s) => s.step);
  const stepped = isStepLine(text);
  const action = stepped && (step < 5 || TOUCH) ? (step < 5 ? 'Next' : 'Show') : null;
  // 028 R5 — what the line says is read out by the app's one live region when it
  // changes (a tool, a draft, a selection, a step), not on first render.
  const said = useRef(text);
  useEffect(() => {
    if (said.current === text) return;
    said.current = text;
    announce(text);
  }, [text]);
  const onAction = () => {
    const g = useGuideStore.getState();
    if (g.step < 5) g.next();
    g.requestPanels();
  };
  return (
    // Not a live region itself (028 R5): its changes go through `announce`.
    <div
      title={text}
      data-testid="hint"
      className="flex max-w-[min(640px,92vw)] items-center gap-2 rounded-full py-1.5 pl-3.5 pr-1.5 text-[12px] text-white/80 shadow-lg"
      style={{
        background: 'var(--pill-bg, rgba(36,35,33,.86))',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        border: '1px solid var(--pill-border, rgba(255,255,255,.08))',
      }}
    >
      <span className="min-w-0 truncate">{text}</span>
      {action ? (
        <button
          onClick={onAction}
          className="pointer-events-auto shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink hover:bg-white/90 coarse:min-h-12 coarse:px-4"
          data-testid="hint-next"
        >
          {action} ›
        </button>
      ) : (
        <span className="w-2 shrink-0" />
      )}
    </div>
  );
}
