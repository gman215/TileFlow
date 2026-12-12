import { create } from 'zustand';
import type { MeterUnit } from '../utils/measurements';

/**
 * 018 — per-browser settings for working on site. Their own store, not
 * `tileFlowStore`: none of them belongs to a project, and keeping them apart
 * keeps that store (and its merges) out of this spec.
 */
export interface SiteSettings {
  /** The unit a laser meter in keyboard mode types in (R4). */
  meterUnit: MeterUnit;
  /** Keypad and meter entries round to 1/n inch (R3). */
  roundTo: 8 | 16 | 32;
  /** High-contrast, larger text for daylight (R6). */
  sun: boolean;
  /** The iOS "Add to Home Screen" hint was dismissed (R5). */
  installHintDismissed: boolean;
}

interface SiteStore extends SiteSettings {
  set: (patch: Partial<SiteSettings>) => void;
}

const KEY = 'tileflow.site';
const DEFAULTS: SiteSettings = { meterUnit: 'off', roundTo: 16, sun: false, installHintDismissed: false };
const METER_UNITS: MeterUnit[] = ['off', 'm', 'mm', 'ft', 'in'];

/** Stored settings are outside input: keep only well-formed values. */
export function readSiteSettings(raw: string | null): SiteSettings {
  let v: Record<string, unknown> = {};
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') v = parsed;
  } catch {
    /* garbage: defaults */
  }
  return {
    meterUnit: METER_UNITS.includes(v.meterUnit as MeterUnit) ? (v.meterUnit as MeterUnit) : DEFAULTS.meterUnit,
    roundTo: v.roundTo === 8 || v.roundTo === 32 ? v.roundTo : 16,
    sun: v.sun === true,
    installHintDismissed: v.installHintDismissed === true,
  };
}

function load(): SiteSettings {
  try {
    return readSiteSettings(localStorage.getItem(KEY));
  } catch {
    return DEFAULTS;
  }
}

export const useSiteStore = create<SiteStore>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch);
    const { meterUnit, roundTo, sun, installHintDismissed } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ meterUnit, roundTo, sun, installHintDismissed }));
    } catch {
      /* private mode: the setting lasts this visit */
    }
  },
}));

/** 018 R6 — Sun mode is a class on <html>; index.css does the rest. */
function applySun(sun: boolean): void {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('sun', sun);
}
applySun(useSiteStore.getState().sun);
useSiteStore.subscribe((s, prev) => {
  if (s.sun !== prev.sun) applySun(s.sun);
});
