import { create } from 'zustand';
import type { StepId } from '../utils/guide';

/**
 * 023 — the guided steps: which one is showing, and whether the panels show as
 * steps or all at once (today's sidebar). Per browser, its own store like 018's
 * `siteStore`, so `tileFlowStore` and its merges stay out of it.
 */
export type GuideMode = 'guided' | 'all';

interface GuideState {
  mode: GuideMode;
  step: StepId;
  /**
   * Bumped to ask the phone sheet / tablet drawer to open at the current step
   * (the hint line's Next, a Start card choice). Not saved.
   */
  panelsRequest: number;
  setMode: (mode: GuideMode) => void;
  setStep: (step: StepId) => void;
  next: () => void;
  back: () => void;
  requestPanels: () => void;
}

const KEY = 'tileflow.guide';

/** Stored settings are outside input: keep only well-formed values. */
export function readGuide(raw: string | null): { mode: GuideMode; step: StepId } {
  let v: Record<string, unknown> = {};
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') v = parsed;
  } catch {
    /* garbage: defaults */
  }
  const step = typeof v.step === 'number' && Number.isInteger(v.step) && v.step >= 1 && v.step <= 5 ? (v.step as StepId) : 1;
  return { mode: v.mode === 'all' ? 'all' : 'guided', step };
}

function load() {
  try {
    return readGuide(localStorage.getItem(KEY));
  } catch {
    return readGuide(null);
  }
}

export const useGuideStore = create<GuideState>((set, get) => {
  const save = () => {
    const { mode, step } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode, step }));
    } catch {
      /* a preference only — the app works the same without it */
    }
  };
  return {
    ...load(),
    panelsRequest: 0,
    setMode: (mode) => {
      set({ mode });
      save();
    },
    setStep: (step) => {
      set({ step });
      save();
    },
    next: () => get().setStep(Math.min(5, get().step + 1) as StepId),
    back: () => get().setStep(Math.max(1, get().step - 1) as StepId),
    requestPanels: () => set((s) => ({ panelsRequest: s.panelsRequest + 1 })),
  };
});
