import type { Polygon } from '@tileflow/geometry';

/** An outline as an SVG `points` attribute. */
export const polygonPoints = (p: Polygon) => p.vertices.map((v) => `${v.x},${v.y}`).join(' ');

/** The same from [x, y, x, y, …]. */
export const flatPoints = (flat: number[]) => {
  let s = '';
  for (let i = 0; i < flat.length; i += 2) s += `${flat[i]},${flat[i + 1]} `;
  return s;
};
