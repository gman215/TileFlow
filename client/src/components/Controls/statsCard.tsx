import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useShell } from '../Shell/ShellContext';
import { CARD_STYLE } from './StatsPanel';

const COLLAPSE_KEY = 'tileflow.statsCollapsed';

/** Per-browser preference; storage can be unavailable (private mode), so never required. */
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

/** On a phone the drawing comes first: the cards start as one line, and one opened stays open only until the app is next opened. */
let phoneOpen = false;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** A phone on its side is as wide as a small tablet, but has as little room for a card. */
const LOW = '(pointer: coarse) and (max-height: 500px)';
const media = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(LOW) : null);
const low = () => media()?.matches ?? false;
const onLow = (f: () => void) => {
  const m = media();
  m?.addEventListener('change', f);
  return () => m?.removeEventListener('change', f);
};

/** Whether the floor's, walls' and stairs' figures are down to one line: one choice for the three. */
export function useStatsCollapsed(): [boolean, () => void] {
  const small = useShell().mode === 'phone';
  const phone = useSyncExternalStore(onLow, low, () => false) || small;
  const open = useSyncExternalStore(subscribe, () => phoneOpen, () => phoneOpen);
  const [saved, setSaved] = useState(readCollapsed);
  if (phone) {
    return [
      !open,
      () => {
        phoneOpen = !phoneOpen;
        listeners.forEach((f) => f());
      },
    ];
  }
  return [
    saved,
    () => {
      setSaved(!saved);
      try {
        localStorage.setItem(COLLAPSE_KEY, saved ? '0' : '1');
      } catch {
        /* preference only */
      }
    },
  ];
}

/** An opened card leaves at least part of the drawing in view, and scrolls; a phone on its side is too low for that, so there it may cover it. */
export const CARD_FIT = 'max-w-[calc(100%-24px)] max-h-[max(calc(100%-150px),min(220px,calc(100%-24px)))] overflow-y-auto';

/** The card as one line; a tap opens it. */
export function StatsLine({ onOpen, waste, wasteColor, children }: { onOpen: () => void; waste: string; wasteColor: string; children: ReactNode }) {
  return (
    <button
      onClick={onOpen}
      title="Show the full stats"
      aria-expanded={false}
      data-testid="stats-line"
      className="absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-24px)] items-center gap-3 rounded-full px-3.5 py-1.5 text-[12px] text-white coarse:min-h-12"
      style={CARD_STYLE}
    >
      <span>{children}</span>
      <span className="whitespace-nowrap" style={{ color: wasteColor }}>
        <span className="font-mono">{waste}</span> waste
      </span>
      <span className="text-white/50">▴</span>
    </button>
  );
}

export function CollapseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title="Shrink to one line"
      aria-label="Collapse stats"
      className="absolute right-2 top-2 rounded px-1.5 text-[12px] text-white/45 hover:text-white coarse:right-0 coarse:top-0 coarse:min-h-12 coarse:min-w-12"
    >
      ▾
    </button>
  );
}
