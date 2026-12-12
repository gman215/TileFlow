/**
 * 019 AC-1.2 — a photo of a tile, made small enough to keep in the project.
 *
 * A tile photo is only ever seen at tile size, so 256 px on its long side is
 * plenty (crisp up to ~1 m on screen) and a JPEG of it is ~10–30 KB. The
 * decode/downscale ladder is 002's (`downscaleToJpeg`); only the sizes and the
 * wording differ. Browser-only.
 */

import { downscaleToJpeg, ImageError } from './image';
import { MAX_TEXTURE_CHARS, averageHex } from './finish';

export interface TilePhoto {
  /** 'data:image/jpeg;base64,…' */
  dataUrl: string;
  /** The photo's average colour — the tile colour, and its flat stand-in when zoomed out */
  average: string;
  width: number;
  height: number;
}

const PREFIX = 'data:image/jpeg;base64,';

export async function prepareTilePhoto(file: File): Promise<TilePhoto> {
  if (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new ImageError('Choose a photo of the tile — JPEG, PNG or WEBP.');
  }
  let img;
  try {
    img = await downscaleToJpeg(file, 256, 0.8, MAX_TEXTURE_CHARS - PREFIX.length);
  } catch {
    throw new ImageError("That photo couldn't be read. Try a JPEG or PNG of the tile.");
  }
  const dataUrl = PREFIX + img.base64;
  return { dataUrl, average: await averageOf(dataUrl), width: img.width, height: img.height };
}

/** Draw the photo at 16 × 16 and average it. */
async function averageOf(dataUrl: string): Promise<string> {
  const el = new Image();
  el.src = dataUrl;
  await el.decode();
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const g = c.getContext('2d');
  if (!g) return '#F2EFE9';
  g.drawImage(el, 0, 0, 16, 16);
  return averageHex(g.getImageData(0, 0, 16, 16).data);
}
