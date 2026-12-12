import { useEffect, useRef } from 'react';
import { pinchStep, type Pt, type StageView } from '../../utils/gestures';

/**
 * 018 R2 / D6 — two-finger pinch-zoom and pan on the canvas. Native pointer
 * events on the container, in the capture phase, so the gesture is known before
 * Konva sees the second finger. One finger is left to Konva (stage drag, tile
 * drag, drawing). While two fingers are down `onStart` runs once (the canvas
 * stops any drag and cancels a half-placed corner), every move applies
 * `pinchStep`, and `onEnd` runs when the last finger lifts.
 */
export function useCanvasGestures(
  container: React.RefObject<HTMLElement>,
  opts: {
    limits: { min: number; max: number };
    /** Apply a view change (a state updater, so steps between renders compose). */
    update: (fn: (v: StageView) => StageView) => void;
    onStart: () => void;
    onEnd: () => void;
  }
): React.MutableRefObject<boolean> {
  const active = useRef(false);
  const o = useRef(opts);
  o.current = opts;

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const pts = new Map<number, Pt>();
    let last: [Pt, Pt] | null = null;
    const local = (e: PointerEvent): Pt => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const pair = (): [Pt, Pt] => {
      const [a, b] = [...pts.values()];
      return [a, b];
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      pts.set(e.pointerId, local(e));
      if (pts.size === 2) {
        if (!active.current) {
          active.current = true;
          o.current.onStart();
        }
        last = pair();
      }
      // Konva never hears of a second finger: it would start dragging whatever
      // tile or handle is under it, mid-pinch.
      if (pts.size >= 2) e.stopPropagation();
    };
    const touchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) e.stopPropagation();
    };
    // Belt and braces: when no finger is left, nothing is being tracked, even
    // if a pointerup went missing (a browser can drop one in a system gesture).
    const touchEnd = (e: TouchEvent) => {
      if (e.touches.length > 0) return;
      pts.clear();
      last = null;
      if (active.current) {
        active.current = false;
        o.current.onEnd();
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !pts.has(e.pointerId)) return;
      pts.set(e.pointerId, local(e));
      if (active.current && pts.size >= 2 && last) {
        const prev = last;
        const next = pair();
        const limits = o.current.limits;
        o.current.update((v) => pinchStep(prev, next, v, limits));
        last = next;
        e.preventDefault();
      }
    };
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size >= 2) last = pair();
      else last = null;
      // The gesture lasts until every finger is up, so the one left behind
      // does not start a pan or place a corner on its way out.
      if (pts.size === 0 && active.current) {
        active.current = false;
        o.current.onEnd();
      }
    };

    el.addEventListener('pointerdown', down, true);
    el.addEventListener('touchstart', touchStart, true);
    el.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('touchend', touchEnd, true);
    window.addEventListener('touchcancel', touchEnd, true);
    return () => {
      window.removeEventListener('touchend', touchEnd, true);
      window.removeEventListener('touchcancel', touchEnd, true);
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('touchstart', touchStart, true);
      el.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [container]);

  return active;
}
