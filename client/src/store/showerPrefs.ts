import { create } from 'zustand';
import type { Exposure } from '@tileflow/geometry';

/**
 * 016 D7 — the movement-joint overlay: on or off, and the exposure. A view
 * choice per browser (as 018's site settings), not project content.
 * `exposure: null` = automatic: wet for a shower floor, interior otherwise.
 */
interface JointPrefs {
  joints: boolean;
  exposure: Exposure | null;
  set: (patch: Partial<Pick<JointPrefs, 'joints' | 'exposure'>>) => void;
}

const KEY = 'tileflow.joints';
const EXPOSURES: Exposure[] = ['interior', 'wet', 'exterior'];

export function readJointPrefs(raw: string | null): Pick<JointPrefs, 'joints' | 'exposure'> {
  let v: Record<string, unknown> = {};
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') v = parsed;
  } catch {
    /* garbage: defaults */
  }
  return { joints: v.joints === true, exposure: EXPOSURES.includes(v.exposure as Exposure) ? (v.exposure as Exposure) : null };
}

function load() {
  try {
    return readJointPrefs(localStorage.getItem(KEY));
  } catch {
    return readJointPrefs(null);
  }
}

export const useJointPrefs = create<JointPrefs>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch);
    try {
      const { joints, exposure } = get();
      localStorage.setItem(KEY, JSON.stringify({ joints, exposure }));
    } catch {
      /* a preference only */
    }
  },
}));

/** 044 — a floor whose joints are closer when nobody has said: a shower, or a heated one. */
export const closerJoints = (room: { shower?: unknown; heat?: { on: boolean } }): boolean => !!room.shower || !!room.heat?.on;

/** The exposure in force. */
export const exposureFor = (exposure: Exposure | null, closer: boolean): Exposure => exposure ?? (closer ? 'wet' : 'interior');
