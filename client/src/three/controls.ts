/**
 * 024 R5 — orbit, zoom and pan that ease to a stop, without giving up 020's
 * render-on-demand (AC-6.4): damping needs `controls.update()` every frame
 * while the camera coasts, so a requestAnimationFrame loop runs from the
 * first touch of the controls until two updates in a row change nothing,
 * then stops. An idle view draws no frames.
 *
 * Touch (018's phone and tablet shells): OrbitControls' own gestures — one
 * finger orbits, two pinch-zoom and pan — and a double tap here, because
 * `dblclick` is not reliable on touch screens.
 */
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface Drive {
  /** Keep coasting after a programmatic move (a preset) — not used for jumps */
  kick: () => void;
  dispose: () => void;
}

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 24;

export function driveControls(
  controls: OrbitControls,
  opts: {
    onDoubleTap: () => void;
    /** 024 AC-6.1 — the time between two frames while the camera moves (ms), for Auto quality */
    onFrame?: (ms: number) => void;
  }
): Drive {
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  const el = controls.domElement as HTMLElement;
  let raf = 0;
  let still = 0;
  let held = false;
  let lastTick = 0;
  const tick = (now: number) => {
    raf = 0;
    if (lastTick && opts.onFrame) opts.onFrame(now - lastTick);
    lastTick = now;
    // `update` fires 'change' (and so a render) when the camera moved.
    const moved = controls.update();
    still = moved ? 0 : still + 1;
    if (held || still < 2) raf = requestAnimationFrame(tick);
    else lastTick = 0;
  };
  const kick = () => {
    still = 0;
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const onStart = () => {
    held = true;
    kick();
  };
  const onEnd = () => {
    held = false;
    kick();
  };
  controls.addEventListener('start', onStart);
  controls.addEventListener('end', onEnd);
  el.addEventListener('wheel', kick, { passive: true });

  let last: { t: number; x: number; y: number } | null = null;
  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || !down) return;
    // A tap, not a drag.
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) return (last = null);
    const now = performance.now();
    if (last && now - last.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_TAP_PX) {
      last = null;
      opts.onDoubleTap();
    } else last = { t: now, x: e.clientX, y: e.clientY };
  };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  return {
    kick,
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
      el.removeEventListener('wheel', kick);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    },
  };
}
