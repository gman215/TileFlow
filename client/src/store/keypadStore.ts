import { create } from 'zustand';
import type { FieldDisplay } from '../utils/measurements';

/**
 * 018 R3 / D9 — the length field the keypad is typing into. The field keeps
 * its own text and commit logic; the keypad only edits that text through
 * `setText`, so a hardware keyboard (or a laser meter) and the keypad are two
 * ways of typing into the same field.
 */
export interface KeypadField {
  id: string;
  label: string;
  display: FieldDisplay;
  input: HTMLInputElement;
  setText: (text: string) => void;
  /** Commit and move on (the next length field, the next wall). */
  next: () => void;
  /** Commit and close. */
  done: () => void;
  /**
   * 026 — keys that replace Next / Done for this field (Walk the walls: Turn
   * left, Turn right, Close it). Each gets the text typed so far.
   */
  actions?: KeypadAction[];
}

export interface KeypadAction {
  label: string;
  run: (text: string) => void;
  primary?: boolean;
  testId?: string;
}

interface KeypadState {
  field: KeypadField | null;
  text: string;
  /** The first key replaces the value, as typing over a selected field does. */
  fresh: boolean;
  open: (field: KeypadField, text: string) => void;
  sync: (id: string, text: string) => void;
  release: (id: string) => void;
  close: () => void;
}

export const useKeypadStore = create<KeypadState>((set, get) => ({
  field: null,
  text: '',
  fresh: true,
  open: (field, text) => set({ field, text, fresh: true }),
  sync: (id, text) => {
    const s = get();
    if (s.field?.id === id && s.text !== text) set({ text, fresh: false });
  },
  // A field losing focus closes the keypad, unless another field took it over
  // in the same moment (Next moves focus from one field to the following one).
  release: (id) => {
    requestAnimationFrame(() => {
      const s = get();
      if (s.field?.id === id && document.activeElement !== s.field.input) set({ field: null });
    });
  },
  close: () => set({ field: null }),
}));

/** The next length field after `from` in the page, in document order (018 D10). */
export function nextLengthField(from: HTMLElement): HTMLInputElement | null {
  const all = [...document.querySelectorAll<HTMLInputElement>('input[data-length-field]')].filter(
    (el) => !el.disabled && el.offsetParent !== null
  );
  const i = all.indexOf(from as HTMLInputElement);
  return i >= 0 && i < all.length - 1 ? all[i + 1] : null;
}
