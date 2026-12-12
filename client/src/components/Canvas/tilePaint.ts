/**
 * 019 — how a tile is filled on a Konva canvas in the Finish look: its
 * colour, or its photo laid in the tile's own frame (AC-1.3). Shared by the
 * floor canvas and the wall elevation.
 */
import { textureFrame, type Polygon } from '@tileflow/geometry';
import type { ResolvedFinish } from '../../utils/finish';

export interface LookPaint {
  color: string;
  /** Set only when photos are drawn at this zoom (see `TEXTURE_MIN_PX`) */
  image?: HTMLImageElement;
}

/** Everything a tile needs to paint itself in Finish; one object per room/run, stable across renders. */
export interface FinishPaint {
  light: LookPaint;
  dark: LookPaint;
  grout: string;
}

/**
 * Below this many screen pixels on its short side a tile is drawn in its flat
 * colour (the photo's average): a photo that small reads as its average anyway,
 * and pattern fills cost per pixel and per shape (AC-6.4).
 */
export const TEXTURE_MIN_PX = 14;
/** Above this many tiles in view, flat colours — a whole-house plan zoomed to fit. */
export const MAX_TEXTURED_TILES = 4000;

export function finishPaint(f: ResolvedFinish, images: Map<string, HTMLImageElement>, textured: boolean): FinishPaint {
  const look = (l: ResolvedFinish['light']): LookPaint => {
    const image = textured && l.image ? images.get(l.image) : undefined;
    return image ? { color: l.color, image } : { color: l.color };
  };
  return { light: look(f.light), dark: look(f.dark), grout: f.grout };
}

/**
 * Konva fill-pattern props that lay `img` across one tile, its long side along
 * the tile's long side. `k`, `dx`, `dy` map tile coordinates to the shape's
 * (the elevation draws in screen pixels: x' = dx + k·x).
 */
export function patternProps(original: Polygon, img: HTMLImageElement, k = 1, dx = 0, dy = 0) {
  const f = textureFrame(original);
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const deg = (Math.atan2(f.u.y, f.u.x) * 180) / Math.PI;
  const at = (x: number, y: number) => ({ x: dx + k * x, y: dy + k * y });
  if (iw >= ih) {
    const o = at(f.origin.x, f.origin.y);
    return {
      fillPatternImage: img,
      fillPatternX: o.x,
      fillPatternY: o.y,
      fillPatternRotation: deg,
      fillPatternScaleX: (k * f.w) / iw,
      fillPatternScaleY: (k * f.h) / ih,
      fillPriority: 'pattern' as const,
    };
  }
  // A portrait photo turns a quarter so its long side still follows the tile's:
  // its x runs along v and its y back along u, from the far end of u.
  const o = at(f.origin.x + f.u.x * f.w, f.origin.y + f.u.y * f.w);
  return {
    fillPatternImage: img,
    fillPatternX: o.x,
    fillPatternY: o.y,
    fillPatternRotation: deg + 90,
    fillPatternScaleX: (k * f.h) / iw,
    fillPatternScaleY: (k * f.w) / ih,
    fillPriority: 'pattern' as const,
  };
}
