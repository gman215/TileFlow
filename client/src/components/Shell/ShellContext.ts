import { createContext, useContext } from 'react';
import type { LayoutMode } from '../../hooks/useLayoutMode';

/**
 * 018 — what the canvas needs to know about the shell around it: the viewport
 * mode, and on a phone the bottom bar its tools are portalled into.
 */
export interface Shell {
  mode: LayoutMode;
  toolsSlot: HTMLElement | null;
}

export const ShellContext = createContext<Shell>({ mode: 'desktop', toolsSlot: null });
export const useShell = () => useContext(ShellContext);
