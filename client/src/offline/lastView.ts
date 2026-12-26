import { floorLeftOut } from '../store/floorCount';
import { useOrderStore } from '../store/orderStore';
import { useTileFlowStore } from '../store/tileFlowStore';

/**
 * 033 R3 — the floor or wall run each project on this device was left on. In
 * localStorage by the project's id here, never in the project or its record:
 * looking around is not a change to it (design.md).
 */
const KEY = 'tileflow.lastView';
/** As 024's per-run choices: a browser with very many projects keeps the last ones. */
const LIMIT = 200;
/** The starting room or an example nobody has worked on yet has no id in the list. */
const UNTOUCHED = 'current';

/** Oldest first. Stored text is outside input: anything else is dropped. */
function read(): [string, string][] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((e): e is [string, string] => Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberView(localId: string | null): void {
  const { view, activeRunId, activeStairId } = useTileFlowStore.getState();
  const id = localId ?? UNTOUCHED;
  const now = view === 'walls' && activeRunId ? activeRunId : view === 'stairs' && activeStairId ? activeStairId : 'floor';
  const all = read();
  if (all.find(([k]) => k === id)?.[1] === now) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...all.filter(([k]) => k !== id), [id, now]].slice(-LIMIT)));
  } catch {
    /* private mode or full: the project opens where its work is */
  }
}

/**
 * Show the project just opened: where it was left, else where its work is — a
 * walls-only job (029 R4) on its walls, any other on the floor. Last of all:
 * the loaders write the floor's settings, which go to the run while walls show.
 */
export function openView(localId?: string | null): void {
  const s = useTileFlowStore.getState();
  const left = localId === undefined ? undefined : read().find(([k]) => k === (localId ?? UNTOUCHED))?.[1];
  const flight = s.stairs.find((f) => f.id === left);
  if (flight) return s.setActiveStair(flight.id);
  const run = left === 'floor' ? undefined : s.wallRuns.find((r) => r.id === left) ?? (floorLeftOut(s, useOrderStore.getState().floor) ? s.wallRuns[0] : undefined);
  if (run) return s.setActiveRun(run.id);
  // 042 — stairs alone open on the stairs.
  if (left !== 'floor' && s.stairs.length && floorLeftOut(s, useOrderStore.getState().floor)) s.setActiveStair(s.stairs[0].id);
}
