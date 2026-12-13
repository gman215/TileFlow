import React, { useEffect, useState } from 'react';
import { useTileFlowStore } from '../store/tileFlowStore';
import { useLocalStore } from '../offline/localProject';
import StartChoices from './Guide/StartChoices';
import { STEP_IDS, stepTitle } from '../utils/guide';

const SEEN_KEY = 'tileflow.startSeen';

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* a preference only — the app works the same without it */
  }
}

const SHORTCUTS: [string, string][] = [
  ['V', 'Select'],
  ['R', 'Room — drag a rectangle (floor plan)'],
  ['W', 'Wall — click corners (floor plan)'],
  ['D', 'Draw a room shape (single room)'],
  ['C', 'Cut-out — an area that is not tiled'],
  ['E', 'Edit tiles — nudge single tiles'],
  ['F', 'Fit to screen'],
  ['[', 'Hide or show the sidebar'],
  ['Ctrl+Z', 'Undo'],
  ['Ctrl+Shift+Z', 'Redo'],
  ['Delete', 'Remove the selected wall'],
  ['Esc', 'Cancel / finish drawing'],
  ['Enter', 'Finish the outline or wall chain'],
  ['Shift', 'Draw at any angle (hold)'],
  ['?', 'This help'],
];

/**
 * The first thing a new visitor sees (010 R1): the ways to start — step 1 of
 * the guided steps (023) — and a handful of examples. `?` brings it back with
 * the keyboard shortcuts.
 */
export default function StartCard() {
  const helpOpen = useTileFlowStore((s) => s.helpOpen);
  const setHelpOpen = useTileFlowStore((s) => s.setHelpOpen);
  const [firstRun, setFirstRun] = useState(() => !seen());
  // 018 — a project restored from this device is the user's own work, not a first visit.
  const restored = useLocalStore((s) => s.restored);

  const open = (firstRun && !restored) || helpOpen;
  const close = () => {
    markSeen();
    setFirstRun(false);
    setHelpOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/40 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-title"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="max-h-full w-full max-w-[640px] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between">
          <div>
            <h2 id="start-title" className="text-[18px] font-bold text-ink">
              {helpOpen && !firstRun ? 'How TileFlow works' : 'What are you tiling?'}
            </h2>
            <p className="mt-1 text-[13px] text-ink-muted">
              TileFlow lays the tile out for you: every full tile and cut, the waste, and how much to buy.
              Pick a way to start — you can change everything later.
            </p>
          </div>
          <button onClick={close} aria-label="Close" className="px-2 text-[18px] text-ink-muted hover:text-ink coarse:min-h-12 coarse:min-w-12">
            ×
          </button>
        </div>

        {/* 023 — the same choices as step 1, so the card and the steps agree (AC-2.4). */}
        <div className="mt-5">
          <StartChoices inCard onPicked={close} />
        </div>

        <div className="mt-5 rounded-lg bg-[#F7F6F3] px-3 py-2.5">
          <div className="text-[11px] font-semibold text-ink">Five steps, shown on the left (under Controls on a phone)</div>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[12px] text-ink-secondary">
            {STEP_IDS.map((id) => (
              <li key={id}>{stepTitle(id, 'room')}</li>
            ))}
          </ol>
          <p className="mt-1.5 text-[11px] text-ink-muted">
            The line under the toolbar always says which step you are on and what to do next.
          </p>
        </div>

        <details className="mt-3" open={helpOpen && !firstRun}>
          <summary className="cursor-pointer text-[12px] font-medium text-ink">Keyboard shortcuts</summary>
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
            {SHORTCUTS.map(([key, what]) => (
              <div key={key} className="flex items-center gap-2 text-[12px] text-ink-secondary">
                <kbd className="min-w-[2.2rem] rounded border border-hairline bg-[#F7F6F3] px-1.5 text-center font-mono text-[11px] text-ink">
                  {key}
                </kbd>
                {what}
              </div>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
