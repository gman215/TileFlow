import { useEffect } from 'react';

/**
 * 018 D4 — keep the phone/tablet shell on the *visible* part of the screen.
 * When iOS raises its keyboard it does not shrink the page; it pans it, and a
 * top bar scrolls off with Save in it. Following `visualViewport` (its height
 * and offset) as CSS variables keeps the bar, and Save, on screen.
 */
export function useVisualViewport(enabled: boolean): void {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    if (!enabled || !vv) return;
    const update = () => {
      root.style.setProperty('--vv-height', `${vv.height}px`);
      root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      root.style.removeProperty('--vv-height');
      root.style.removeProperty('--vv-top');
    };
  }, [enabled]);
}
