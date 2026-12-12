import { useEffect, useState } from 'react';

/**
 * 018 D1 — which shell the app wears: phone < 640 px, tablet < 1024 px,
 * desktop otherwise. Decided in JavaScript so the desktop markup stays exactly
 * what it was rather than growing a breakpoint twin for every class.
 */
export type LayoutMode = 'phone' | 'tablet' | 'desktop';

const TABLET = '(min-width: 640px)';
const DESKTOP = '(min-width: 1024px)';

export function layoutModeFor(width: number): LayoutMode {
  return width >= 1024 ? 'desktop' : width >= 640 ? 'tablet' : 'phone';
}

function current(): LayoutMode {
  if (typeof window === 'undefined' || !window.matchMedia) return 'desktop';
  return window.matchMedia(DESKTOP).matches ? 'desktop' : window.matchMedia(TABLET).matches ? 'tablet' : 'phone';
}

export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(current);
  useEffect(() => {
    const queries = [window.matchMedia(TABLET), window.matchMedia(DESKTOP)];
    const update = () => setMode(current());
    queries.forEach((q) => q.addEventListener('change', update));
    return () => queries.forEach((q) => q.removeEventListener('change', update));
  }, []);
  return mode;
}
