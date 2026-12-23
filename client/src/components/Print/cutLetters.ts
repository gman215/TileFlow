import { pointInPolygon, type CutPiece, type Polygon, type Vec2 } from '@tileflow/geometry';
import type { CutList, RegionCutList } from '../../hooks/useCutList';
import { pieceKey } from '../../hooks/useCutList';

/** A cut's letter on the set-out drawing, in layout mm. */
export interface SheetLetter {
  key: string;
  label: string;
  at: Vec2;
  size: number;
  /** Standing off its piece: a line leads there */
  from?: Vec2;
}

/** A point `off` outside `outline` (inside, when negative), square to its side nearest `p`, moved `along` it. */
function beside(p: Vec2, outline: Polygon, off: number, along = 0): Vec2 {
  const v = outline.vertices;
  let best = { d: Infinity, x: p.x, y: p.y };
  v.forEach((a, i) => {
    const b = v[(i + 1) % v.length];
    const e = { x: b.x - a.x, y: b.y - a.y };
    const len = Math.hypot(e.x, e.y) || 1;
    const s = Math.max(0, Math.min(1, ((p.x - a.x) * e.x + (p.y - a.y) * e.y) / (len * len)));
    const q = { x: a.x + e.x * s, y: a.y + e.y * s };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d >= best.d) return;
    let n = { x: -e.y / len, y: e.x / len };
    if (pointInPolygon({ x: a.x + e.x / 2 + n.x, y: a.y + e.y / 2 + n.y }, outline)) n = { x: -n.x, y: -n.y };
    best = { d, x: q.x + n.x * off - n.y * along, y: q.y + n.y * off + n.x * along };
  });
  return { x: best.x, y: best.y };
}

/**
 * The sheet's cut letters, a floor's or (038) a banded run's. The field's: fitted to the piece, never under
 * `min`. 034 — a border's, rug's and frame's follow the same rule, and where
 * the piece is too small for `min`: a band's letter stands off the band on a
 * leader (a mitred corner has two slivers against the wall), clear of the
 * field's letters, and one that would cover another is left out and counted, by region, so the sheet can say so.
 */
export function sheetLetters(
  field: CutList['groups'],
  regions: { id: RegionCutList['id'] | 'band'; name: string; groups: CutList['groups'] }[],
  laid: { id: string; outline: Polygon[] }[] | undefined,
  min: number,
  max: number
): { letters: SheetLetter[]; left: string[] } {
  const letters: SheetLetter[] = [];
  const left = new Set<string>();
  const key = (id: string, p: CutPiece) => `${id}:${pieceKey(p.tileId, p.piece)}`;
  for (const g of field) for (const p of g.pieces) letters.push({ key: key('', p), label: g.label, at: p.labelAt, size: Math.max(min, Math.min(p.labelSize * 0.7, max)) });
  const own: SheetLetter[] = [];
  /** With the places it may stand, best first */
  const small: { region: string; label: string; key: string; spots: SheetLetter[] }[] = [];
  for (const x of regions) {
    const [outer, inner] = x.id === 'inlay' ? [] : laid?.find((q) => q.id === x.id)?.outline ?? [];
    for (const g of x.groups)
      for (const p of g.pieces) {
        // b12 is wider than A: fitted by its length too.
        const fit = p.labelSize * Math.min(0.7, 1.7 / g.label.length);
        const at = { key: key(x.id, p), label: g.label, at: p.labelAt };
        if (fit >= min) own.push({ ...at, size: Math.min(fit, max) });
        else {
          const off = (n: number, along = 0) => beside(p.labelAt, outer, min * n, min * along);
          const spots = outer ? [off(1.15), off(2.3), off(1.15, 1.5), off(1.15, -1.5), ...(inner ? [beside(p.labelAt, inner, -min * 1.15)] : []), off(2.3, 1.5), off(2.3, -1.5), off(3.4)] : [];
          small.push({ region: x.name, label: g.label, key: at.key, spots: spots.length ? spots.map((q) => ({ ...at, size: min, at: q, from: p.labelAt })) : [{ ...at, size: min }] });
        }
      }
  }
  const wide = (l: SheetLetter) => l.size * 0.65 * l.label.length;
  const covers = (l: SheetLetter) => [...letters, ...own].some((o) => Math.abs(o.at.x - l.at.x) < (wide(o) + wide(l)) / 2 && Math.abs(o.at.y - l.at.y) < (o.size + l.size) * 0.45);
  // Each letter once before any twice, so as few as can be are missing altogether.
  const seen = new Set(own.map((l) => l.label));
  const placed = new Set<string>();
  const put = (l: SheetLetter) => {
    own.push(l);
    placed.add(l.key);
    seen.add(l.label);
  };
  for (const s of small) {
    const l = seen.has(s.label) ? undefined : s.spots.find((q) => !covers(q));
    if (l) put(l);
  }
  for (const s of small) {
    if (placed.has(s.key)) continue;
    const l = s.spots.find((q) => !covers(q));
    if (l) put(l);
    else left.add(s.region);
  }
  return { letters: [...letters, ...own], left: [...left] };
}
