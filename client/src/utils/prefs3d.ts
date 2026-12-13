/**
 * 024 D9 — the 3D view's choices, per browser (like the sidebar width, 011):
 * what a run stands on, gloss or matte per look, Fast or Nice, and whether
 * the floor opens flat or in 3D. Kept out of the project on purpose — the
 * server's schemas are strict, and these are about how the view is drawn.
 * Tiny and dependency-free: the store writes a run's base when a preset is
 * added, so this sits in the main bundle.
 */

export type RunBase = 'floor' | 'tub' | 'counter';
export type Sheen = 'gloss' | 'matte';
export type QualityPref = 'auto' | 'fast' | 'nice';

const KEYS = { base: 'tileflow.run3dBase', sheen: 'tileflow.sheen', quality: 'tileflow.quality3d' } as const;

function readMap(key: string): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
function writeMap(key: string, m: Record<string, string>) {
  try {
    localStorage.setItem(key, JSON.stringify(m));
  } catch {
    /* private mode or full: the choice lasts this session only */
  }
}

export function runBase(runId: string): RunBase {
  const v = readMap(KEYS.base)[runId];
  return v === 'tub' || v === 'counter' ? v : 'floor';
}
export function setRunBase(runId: string, base: RunBase) {
  const m = readMap(KEYS.base);
  if (base === 'floor') delete m[runId];
  else m[runId] = base;
  // Keep the map small: a browser that made many projects keeps the last 200 runs.
  const keys = Object.keys(m);
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete m[k];
  writeMap(KEYS.base, m);
}

/** Walls default to glazed, floors to honed (AC-1.3). */
export function sheenOf(finishKey: string, surface: 'wall' | 'floor'): Sheen {
  const v = readMap(KEYS.sheen)[finishKey];
  return v === 'gloss' || v === 'matte' ? v : surface === 'wall' ? 'gloss' : 'matte';
}
export function setSheen(finishKey: string, sheen: Sheen) {
  const m = readMap(KEYS.sheen);
  m[finishKey] = sheen;
  writeMap(KEYS.sheen, m);
}

export function qualityPref(): QualityPref {
  try {
    const v = localStorage.getItem(KEYS.quality);
    return v === 'fast' || v === 'nice' ? v : 'auto';
  } catch {
    return 'auto';
  }
}
export function setQualityPref(q: QualityPref) {
  try {
    if (q === 'auto') localStorage.removeItem(KEYS.quality);
    else localStorage.setItem(KEYS.quality, q);
  } catch {
    /* session only */
  }
}
