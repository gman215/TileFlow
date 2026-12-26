import { stairAt, stairCuts, type StairCutGroup, type StairFace, type StairFlight, type StairLayout, type Vec2 } from '@tileflow/geometry';
import { cutStepMM } from '../../hooks/useCutList';
import { faceText } from '../../utils/stairText';
import type { MeasurementSystem } from '../../utils/measurements';
import type { Net } from '../Unfolded';

export const stairCutList = (l: StairLayout, system: MeasurementSystem): StairCutGroup[] => stairCuts(l, cutStepMM(system));

/** One step as you face it: the tread lying back at the top, its riser under the nose, another bottom riser below. */
export function placeFaces(l: StairLayout, gap: number): { face: StairFace; at: Vec2 }[] {
  let y = 0;
  let last: StairFace | null = null;
  return l.faces.map((face) => {
    if (last) y += last.height + (face.id === 'first' ? gap : last.kind === 'tread' ? 0 : gap);
    last = face;
    return { face, at: { x: 0, y } };
  });
}

export function stairNet(l: StairLayout, cuts: StairCutGroup[], system: MeasurementSystem): Net {
  const placed = placeFaces(l, 60);
  return {
    laid: placed.map(({ face, at }) => ({ at, result: face.result })),
    faces: placed.map(({ face, at }) => ({ id: face.id, name: faceText(face, system).split(' · ')[0] + ` × ${face.times}`, x: 0, y: at.y, width: face.width, height: face.height, side: 'left' })),
    letters: cuts.flatMap((g) => {
      const at = placed.find((p) => p.face.id === g.face)!.at;
      return g.pieces.map((p) => ({ key: `${g.face}:${p.tileId}:${p.piece}`, label: g.label, at: { x: p.labelAt.x, y: p.labelAt.y + at.y }, size: p.labelSize }));
    }),
  };
}

/** The flight from the side, going up to the right: mm, y up from the lower floor. */
export function stairProfile(f: StairFlight, l: StairLayout) {
  const t = Math.max(f.thickness, l.total / 120);
  const depth = f.run + f.nosing;
  const body: Vec2[] = [{ x: f.nosing, y: 0 }];
  const treads: { x: number; y: number; w: number; h: number }[] = [];
  const risers: typeof treads = [];
  for (let i = 0; i < f.risers; i++) {
    const { z, y } = stairAt(f, 'tread', i);
    body.push({ x: z + f.nosing, y: y - t }, { x: z + f.run + f.nosing, y: y - t });
    const own = i < l.treads;
    treads.push({ x: z, y: y - t, w: depth, h: t });
    if (!own) treads.pop();
    const r = stairAt(f, 'riser', i);
    risers.push({ x: r.z, y: r.y, w: t, h: r.height });
  }
  const end = f.risers * f.run + f.nosing;
  body.push({ x: end, y: l.total - t - f.rise * 1.2 }, { x: f.nosing + f.run * 1.4, y: 0 });
  // The upper floor, or what the top tread leads to.
  const last = stairAt(f, 'tread', f.risers - 1);
  return { width: end, height: l.total, body, treads, risers, upper: l.treads < f.risers ? { x: last.z, y: last.y - t, w: depth, h: t } : null };
}
