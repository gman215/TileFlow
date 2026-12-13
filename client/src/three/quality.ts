/**
 * 024 R6 — Fast / Nice, and what Auto picks (design D10).
 *
 * Auto starts at Nice on a desktop and at Fast on a touch device (coarse
 * pointer), without WebGL2, or without float render targets; then, while the
 * camera moves, a second of frames averaging over 33 ms (under 30 fps) drops
 * it to Fast once — never back up by itself. A choice made by hand wins and
 * is remembered per browser (`prefs3d`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import { qualityPref, setQualityPref, type QualityPref } from '../utils/prefs3d';
import type { Quality } from './look';

export const SLOW_FRAME_MS = 33;
const WINDOW_MS = 1000;

/** What Auto starts at, for this device and this renderer. */
export function detectQuality(r: THREE.WebGLRenderer): Quality {
  if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return 'fast';
  if (!r.capabilities.isWebGL2) return 'fast';
  if (!r.extensions.has('OES_texture_float_linear') || !r.extensions.has('EXT_color_buffer_float')) return 'fast';
  return 'nice';
}

/**
 * Frame times while the camera moves; `true` once a full second of them
 * averages slower than 30 fps. `driveControls` only reports frames of one
 * running loop; a gap over a second (a background tab) starts a new window.
 */
export class FrameWatch {
  private sum = 0;
  private n = 0;
  note(ms: number): boolean {
    if (ms > 1000) {
      this.sum = this.n = 0;
      return false;
    }
    this.sum += ms;
    this.n++;
    if (this.sum < WINDOW_MS) return false;
    const slow = this.sum / this.n > SLOW_FRAME_MS;
    this.sum = this.n = 0;
    return slow;
  }
}

export interface QualityState {
  /** What the person chose: auto, fast or nice */
  pref: QualityPref;
  /** What is drawn */
  quality: Quality;
  choose: (p: QualityPref) => void;
  /** Once the renderer exists: what Auto starts at */
  detect: (r: THREE.WebGLRenderer) => void;
  /** From `driveControls`' `onFrame` */
  onFrame: (ms: number) => void;
}

export function useQuality(): QualityState {
  const [pref, setPref] = useState<QualityPref>(qualityPref);
  // Before the renderer is there, the pointer alone decides.
  const [auto, setAuto] = useState<Quality>(() =>
    typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'fast' : 'nice'
  );
  const watch = useRef(new FrameWatch());
  const live = useRef({ pref, auto });
  useEffect(() => {
    live.current = { pref, auto };
  }, [pref, auto]);
  const choose = useCallback((p: QualityPref) => {
    setQualityPref(p);
    setPref(p);
  }, []);
  const detect = useCallback((r: THREE.WebGLRenderer) => setAuto(detectQuality(r)), []);
  const onFrame = useCallback((ms: number) => {
    const { pref, auto } = live.current;
    if (pref !== 'auto' || auto === 'fast') return;
    if (watch.current.note(ms)) {
      live.current = { pref, auto: 'fast' };
      setAuto('fast');
    }
  }, []);
  return { pref, quality: pref === 'auto' ? auto : pref, choose, detect, onFrame };
}
