import { create } from 'zustand';

/**
 * 028 R1 — what the compact shells' panels cover of the stage, for the few
 * notes that float over it (the install tip, the restored notice): the phone
 * sheet's visible height, and whether the tablet drawer is open. Its own
 * store, so a dragged sheet re-renders those notes, not the panels in it.
 * Desktop: no sheet, no drawer.
 */
export const useSheetStore = create<{ height: number; area: number; drawer: boolean }>(() => ({ height: 0, area: 0, drawer: false }));

/** The tablet drawer's width (Drawer.tsx), as a CSS length against the stage. */
export const DRAWER_W = 'min(400px, 88%)';

/**
 * Where a note that sits at the stage's bottom goes with the sheet open:
 * `null` — no sheet, keep its own place; a number — its `bottom` in px, `gap`
 * above the sheet's top; `'wait'` — fewer than `needed` px above the sheet (its
 * top stop), so the note waits, hidden, until the sheet comes down (AC-1.3).
 */
export function aboveSheet(height: number, area: number, gap: number, needed: number): number | 'wait' | null {
  if (height <= 0) return null;
  return area - height >= needed + gap ? height + gap : 'wait';
}

export interface NoteSpot {
  /** Hidden for now (not dismissed). */
  wait: boolean;
  /** Placed clear of a sheet or drawer: above it in z, beside or above it in space. */
  lifted: boolean;
  style?: { bottom?: number; left?: string };
}

/**
 * A bottom note's place: above the open phone sheet, or to the right of the
 * open tablet drawer (the drawer's scrim would dim it, the drawer hide its
 * text). `centred` notes centre in the stage left uncovered.
 */
export function useNoteSpot(gap: number, needed: number, centred = false): NoteSpot {
  const height = useSheetStore((s) => s.height);
  const area = useSheetStore((s) => s.area);
  const drawer = useSheetStore((s) => s.drawer);
  const a = aboveSheet(height, area, gap, needed);
  if (a === 'wait') return { wait: true, lifted: false };
  if (a !== null) return { wait: false, lifted: true, style: { bottom: a } };
  if (drawer)
    return {
      wait: false,
      lifted: true,
      style: { left: centred ? `calc(${DRAWER_W} + (100% - ${DRAWER_W}) / 2)` : `calc(${DRAWER_W} + 12px)` },
    };
  return { wait: false, lifted: false };
}
