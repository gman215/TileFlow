/**
 * 018 R1 — where the phone's bottom sheet comes to rest. Positions are the
 * sheet's visible heights in px, ascending (closed, ~30 %, ~90 %). A fling
 * faster than `FLING` px/ms moves one position in its direction; otherwise the
 * nearest position wins.
 */
export const SHEET_STOPS = [0, 0.3, 0.9] as const;
export const FLING = 0.5;

export function sheetStops(shellHeight: number): number[] {
  return SHEET_STOPS.map((f) => Math.round(f * shellHeight));
}

/** `velocity` is the change in visible height per ms: positive is upward. */
export function snapSheet(height: number, velocity: number, stops: number[]): number {
  if (velocity > FLING) {
    const up = stops.findIndex((s) => s > height + 1);
    return up === -1 ? stops.length - 1 : up;
  }
  if (velocity < -FLING) {
    for (let i = stops.length - 1; i >= 0; i--) if (stops[i] < height - 1) return i;
    return 0;
  }
  let best = 0;
  stops.forEach((s, i) => {
    if (Math.abs(s - height) < Math.abs(stops[best] - height)) best = i;
  });
  return best;
}
