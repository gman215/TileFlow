import React, { useEffect, useMemo, useRef, useState } from 'react';
import { closeRuns, outlineFromRuns, summarizeShape, turn, type Run, type RunDir } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useSiteStore } from '../../store/siteStore';
import { formatArea, formatDisplayFromMM, parseFieldInput, roomDisplay } from '../../utils/measurements';
import { TOUCH } from '../../utils/device';
import DimensionField from './DimensionField';
import OutlinePreview from './OutlinePreview';

const ARROW: Record<RunDir, string> = { right: '→', down: '↓', left: '←', up: '↑' };
const STEP: Record<RunDir, [number, number]> = { right: [1, 0], down: [0, 1], left: [-1, 0], up: [0, -1] };

function walkPoints(runs: Run[], current: { dir: RunDir; length: number | null }) {
  const pts = [{ x: 0, y: 0 }];
  let x = 0;
  let y = 0;
  for (const r of [...runs, current]) {
    if (!r.length) break;
    x += STEP[r.dir][0] * r.length;
    y += STEP[r.dir][1] * r.length;
    pts.push({ x, y });
  }
  return pts;
}

/**
 * 026 R4 — Walk the walls: the room by its wall lengths and the way each corner
 * turns, the way an installer measures it with a tape. Starts along the top
 * wall going right; Turn left / Turn right commit a length and start the next
 * wall; Close it asks the engine for the closing wall or two, checks the room
 * and builds it (`closeRuns` + `outlineFromRuns` — the same check as the sketch
 * photo). On a touch screen the turns are keypad keys, so a whole L-shape is
 * typed without leaving the keypad.
 */
export default function WallWalk({ onDone }: { onDone: (built?: string) => void }) {
  const system = useTileFlowStore((s) => s.system);
  const setRoomShape = useTileFlowStore((s) => s.setRoomShape);
  const meterUnit = useSiteStore((s) => s.meterUnit);
  const roundTo = useSiteStore((s) => s.roundTo);
  const display = roomDisplay(system);
  const fmt = (mm: number) => formatDisplayFromMM(mm, display.unit, display.imperialFormat);

  const [runs, setRuns] = useState<Run[]>([]);
  const [dir, setDir] = useState<RunDir>('right');
  const [current, setCurrent] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Handlers run from the keypad, registered when the field was focused: read
  // the walk from refs so they never act on a stale one.
  const state = useRef({ runs, dir, current });
  state.current = { runs, dir, current };

  const fieldBox = useRef<HTMLDivElement>(null);
  // Each wall is a fresh field; focus it so the keypad (or the cursor) is on it.
  useEffect(() => {
    fieldBox.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [runs.length]);

  const lengthOf = (text?: string): number | null => {
    if (text !== undefined && text.trim()) {
      return parseFieldInput(text, display, { meterUnit, roundTo: TOUCH || meterUnit !== 'off' ? roundTo : undefined });
    }
    return state.current.current;
  };

  const wallNo = runs.length + 1;

  function take(side: 'left' | 'right', text?: string) {
    const len = lengthOf(text);
    if (!len || len <= 0) {
      setMessage(`Type W${state.current.runs.length + 1}'s length first.`);
      return;
    }
    const d = state.current.dir;
    setMessage(null);
    setCurrent(null);
    setRuns([...state.current.runs, { dir: d, length: len }]);
    setDir(turn(d, side));
  }

  function back() {
    const last = runs[runs.length - 1];
    if (!last) return;
    setRuns(runs.slice(0, -1));
    setDir(last.dir);
    setCurrent(last.length);
    setMessage(null);
  }

  function close(text?: string) {
    const len = lengthOf(text);
    let walk = state.current.runs;
    let next = state.current.dir;
    // A length in the field is the last wall; the closing wall then turns
    // whichever way leads back to the start — only one of the two can.
    const candidates: RunDir[] = [];
    if (len && len > 0) {
      walk = [...walk, { dir: next, length: len }];
      candidates.push(turn(next, 'right'), turn(next, 'left'));
    } else {
      candidates.push(next);
    }
    if (walk.length < 2) {
      setMessage('Walk at least two walls, then Close it.');
      return;
    }
    let lastProblem = '';
    for (const c of candidates) {
      const closed = closeRuns(walk, c);
      if (closed.problem) {
        lastProblem = 'That turn leads away from the start — turn the other way, or Back a wall.';
        continue;
      }
      const o = outlineFromRuns(closed.runs);
      if (!o.ok || !o.polygon) {
        lastProblem = o.problem?.message ?? 'Those walls do not make a room.';
        continue;
      }
      const shape = { boundary: o.polygon, holes: [] };
      setRoomShape(shape);
      const s = summarizeShape(shape);
      useTileFlowStore.setState({ selectedWall: null });
      (document.activeElement as HTMLElement | null)?.blur?.();
      onDone(`Room built: ${s.wallCount} walls · ${formatArea(s.area, system)}. Retype any wall below; Undo puts the room back.`);
      return;
    }
    setMessage(lastProblem);
  }

  const actions = [
    { label: '↰ Left', run: (t: string) => take('left', t), testId: 'walk-key-left' },
    { label: '↱ Right', run: (t: string) => take('right', t), testId: 'walk-key-right' },
    { label: 'Close it', run: (t: string) => close(t), primary: true, testId: 'walk-key-close' },
  ];

  const points = useMemo(() => walkPoints(runs, { dir, length: current }), [runs, dir, current]);

  return (
    <div className="space-y-2 rounded-lg border border-hairline bg-[#F7F6F3] p-2" data-testid="wall-walk">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold text-ink">Walk the walls</span>
        <button type="button" onClick={() => onDone()} className="text-[11px] text-ink-muted hover:text-ink coarse:min-h-12" data-testid="walk-cancel">
          Cancel
        </button>
      </div>
      <p className="text-[11px] text-ink-muted">
        Start at a corner and go along the top wall to the right. Type each wall, then the way you turn at its end.
      </p>

      <div className="flex gap-2">
        <OutlinePreview
          points={points}
          closed={false}
          highlight={current ? runs.length : undefined}
          className="h-24 w-24 shrink-0"
          label={runs.length ? 'The walls so far' : 'Start →'}
        />
        <ol className="min-w-0 flex-1 space-y-0.5 text-[11px]" data-testid="walk-list">
          {runs.map((r, i) => (
            <li key={i} className="font-mono text-ink-secondary">
              W{i + 1} {ARROW[r.dir]} {fmt(r.length as number)}
            </li>
          ))}
        </ol>
      </div>

      <div ref={fieldBox} className="flex items-center gap-1.5">
        <DimensionField
          key={runs.length}
          label={`W${wallNo} ${ARROW[dir]}`}
          keypadLabel={`W${wallNo} ${ARROW[dir]}`}
          mm={current}
          unit={display.unit}
          imperialFormat={display.imperialFormat}
          onChangeMM={(mm) => setCurrent(mm)}
          minMM={10}
          placeholder={system === 'imperial' ? 'e.g. 12 ft 6 in' : 'e.g. 3.6'}
          keypadActions={actions}
          className="flex-1"
          title={`Wall ${wallNo}, going ${dir}`}
        />
      </div>

      {message && (
        <div className="rounded-lg bg-red-50 px-2.5 py-2 text-[11px] text-red-700" data-testid="walk-message">
          {message}
        </div>
      )}

      {/* The same three as the keypad, for a mouse; plus Back. */}
      <div className="grid grid-cols-4 gap-1">
        <button type="button" onClick={back} disabled={!runs.length} className="seg seg-idle px-1 py-1.5 text-[12px] disabled:opacity-40 coarse:min-h-12" data-testid="walk-back">
          Back
        </button>
        <button type="button" onClick={() => take('left')} className="seg seg-idle px-1 py-1.5 text-[12px] coarse:min-h-12" data-testid="walk-left">
          ↰ Left
        </button>
        <button type="button" onClick={() => take('right')} className="seg seg-idle px-1 py-1.5 text-[12px] coarse:min-h-12" data-testid="walk-right">
          ↱ Right
        </button>
        <button type="button" onClick={() => close()} className="btn-primary px-1 py-1.5 text-[12px] coarse:min-h-12" data-testid="walk-close">
          Close it
        </button>
      </div>
    </div>
  );
}
