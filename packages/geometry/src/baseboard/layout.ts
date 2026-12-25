/**
 * 041 — a tile baseboard laid: stretches between corners and gaps, the pieces
 * on each, and the tiles they come out of. The rules, with their sources, are
 * in the spec's design.md.
 *
 * Positions run along a wall from its left end as you face it. Lengths are
 * taken at the face of the baseboard, so a mitred piece's is to its long point.
 */
import type { BaseEdge, BaseIssue, BaseLayout, BasePiece, BaseRun, BaseWall, LayoutResult, PlacedTile, RoomBase, TileConfig, Vec2 } from '../types';
import type { CutGroup, CutPiece } from '../cuts';
import { SLIVER_FRACTION } from '../cuts/quality';
import { DEFAULT_KERF_MM } from '../cuts/reuse';
import { defaultThickness } from '../materials';

const TOL = 0.5;
/** A stretch shorter than this is a reveal, not a wall, mm. */
const MIN_RUN = 10;
/** Edges within a degree of one line are one wall. */
const STRAIGHT = Math.PI / 180;
/** Patterns whose tile is not one rectangle: no strips from them. */
const NO_STRIPS: TileConfig['pattern'][] = ['hexagon', 'chevron', 'windmill', 'versailles'];

/** Can strips `height` high be cut from this tile, and how many of each? */
export function baseStrips(tile: TileConfig, height: number, cutEdges = false): { issue: BaseIssue } | { length: number; perTile: number; whole: boolean } {
  if (NO_STRIPS.includes(tile.pattern)) return { issue: 'pattern' };
  const length = Math.max(tile.width, tile.height);
  const depth = Math.min(tile.width, tile.height);
  if (height > depth + TOL) return { issue: 'height' };
  const fit = Math.max(1, Math.floor((depth + DEFAULT_KERF_MM + 1e-6) / (height + DEFAULT_KERF_MM)));
  // Only the strips along the tile's two edges have a factory edge to show on top.
  return { length, perTile: cutEdges ? fit : Math.min(2, fit), whole: depth - height <= TOL };
}

interface Wall {
  edges: BaseEdge[];
  a: Vec2;
  b: Vec2;
  u: Vec2;
  /** Into the room */
  n: Vec2;
  length: number;
  gaps: [number, number][];
}

const angleOf = (e: { a: Vec2; b: Vec2 }) => Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x);
/** Right (an inside corner) is positive, −π to π. */
function turnBetween(p: { a: Vec2; b: Vec2 }, q: { a: Vec2; b: Vec2 }): number {
  let d = angleOf(q) - angleOf(p);
  while (d <= -Math.PI) d += 2 * Math.PI;
  while (d > Math.PI) d -= 2 * Math.PI;
  return d;
}

/** Edges in one line are one wall; a wall left out is one long gap. */
function wallsOf(edges: BaseEdge[]): Wall[] {
  const real = edges.filter((e) => Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) > 1e-6);
  // Begin at a corner, so a wall is not split where the outline happens to start.
  const start = Math.max(0, real.findIndex((e, i) => Math.abs(turnBetween(real[(i + real.length - 1) % real.length], e)) > STRAIGHT));
  const groups: BaseEdge[][] = [];
  for (let k = 0; k < real.length; k++) {
    const e = real[(start + k) % real.length];
    const last = groups[groups.length - 1];
    if (last && Math.abs(turnBetween(last[last.length - 1], e)) <= STRAIGHT) last.push(e);
    else groups.push([e]);
  }
  return groups.map((g) => {
    const a = g[0].a;
    const b = g[g.length - 1].b;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
    const along = (p: Vec2) => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
    const raw = g.flatMap((e): [number, number][] => {
      const at = along(e.a);
      return e.skip ? [[at, along(e.b)]] : e.gaps.map(([lo, hi]) => [at + lo, at + hi]);
    });
    const gaps: [number, number][] = [];
    for (const [lo, hi] of raw.sort((p, q) => p[0] - q[0])) {
      const last = gaps[gaps.length - 1];
      if (last && lo <= last[1] + MIN_RUN) last[1] = Math.max(last[1], hi);
      else gaps.push([lo, hi]);
    }
    return { edges: g, a, b, u, n: { x: -u.y, y: u.x }, length, gaps };
  });
}

/**
 * Where a tile of the floor begins along a wall, when its joints there come at
 * an even `pitch`: null when they do not (herringbone, a diagonal, another
 * size). Read from the tiles as laid, so a turned or linked floor needs no
 * special case.
 */
function floorPhase(w: Wall, layout: LayoutResult, pitch: number, joint: number): number | null {
  const near: { d: number; lo: number; ok: boolean }[] = [];
  for (const t of [...layout.tiles, ...(layout.regions ?? []).flatMap((r) => r.result.tiles)]) {
    if (t.isOutside) continue;
    const off = (p: Vec2) => (p.x - w.a.x) * w.n.x + (p.y - w.a.y) * w.n.y;
    const along = (p: Vec2) => (p.x - w.a.x) * w.u.x + (p.y - w.a.y) * w.u.y;
    let d = Infinity, far = -Infinity, s0 = Infinity, s1 = -Infinity;
    for (const poly of t.pieces?.length ? t.pieces : [t.clipped]) for (const p of poly.vertices) {
      d = Math.min(d, off(p));
      far = Math.max(far, off(p));
      s0 = Math.min(s0, along(p));
      s1 = Math.max(s1, along(p));
    }
    // Beyond the wall is a doorway's floor; it says nothing about this wall's joints.
    if (d > 60 || far < 1 || s1 < 1 || s0 > w.length - 1) continue;
    const v = t.original.vertices;
    const ss = v.map(along);
    const lo = Math.min(...ss), hi = Math.max(...ss);
    // A rectangle square to the wall: every corner at one end or the other.
    const square = v.length === 4 && ss.every((s) => s - lo < TOL || hi - s < TOL);
    near.push({ d: Math.max(0, d), lo, ok: square && Math.abs(hi - lo + joint - pitch) < TOL });
  }
  if (!near.length) return null;
  const first = Math.min(...near.map((x) => x.d));
  const row = near.filter((x) => x.d <= first + 2);
  const phase = (s: number) => ((s % pitch) + pitch) % pitch;
  const p0 = phase(row[0].lo);
  const same = (s: number) => {
    const d = Math.abs(phase(s) - p0);
    return Math.min(d, pitch - d) < TOL;
  };
  return row.every((x) => x.ok && same(x.lo)) ? p0 : null;
}

type Span = [number, number];

/** Pieces on the floor's joints. */
function onFloor([s, e]: Span, L: number, pitch: number, phase: number): Span[] {
  const out: Span[] = [];
  for (let k = Math.floor((s - phase) / pitch); phase + k * pitch < e; k++) {
    const lo = Math.max(s, phase + k * pitch);
    const hi = Math.min(e, phase + k * pitch + L);
    if (hi - lo > 1) out.push([lo, hi]);
  }
  return out;
}

/** Full pieces from one end, the last cut to fit; a sliver shared as two equal end cuts. */
function fromEnd([s, e]: Span, L: number, joint: number, cutLeft: boolean): Span[] {
  const pitch = L + joint;
  const X = e - s;
  let full = Math.floor((X + joint + TOL) / pitch);
  let rest = X - full * pitch;
  const at = (from: number, lengths: number[]) => {
    const out: Span[] = [];
    for (const l of lengths) {
      out.push([from, Math.min(e, from + l)]);
      from += l + joint;
    }
    return out;
  };
  const fulls = (n: number) => Array<number>(n).fill(L);
  if (rest <= TOL) return at(s, fulls(full));
  if (rest < L * SLIVER_FRACTION && full > 0) {
    full--;
    rest = (L + rest) / 2;
    return at(s, [rest, ...fulls(full), rest]);
  }
  return at(s, cutLeft ? [rest, ...fulls(full)] : [...fulls(full), rest]);
}

const smallest = (spans: Span[]) => Math.min(...spans.map(([a, b]) => b - a));

function layRun(span: Span, ends: { left: boolean; right: boolean; cutLeft: boolean }, L: number, joint: number, phase: number | null, whole: boolean): BaseRun {
  const [from, to] = span;
  let setOut: BaseRun['setOut'] = 'own';
  let sliver = false;
  let spans: Span[];
  if (to - from <= L + joint) {
    setOut = 'single';
    spans = [[from, Math.min(to, from + L)]];
  } else {
    const own = fromEnd(span, L, joint, ends.cutLeft);
    spans = own;
    if (phase !== null) {
      const lined = onFloor(span, L, L + joint, phase);
      const limit = L * SLIVER_FRACTION;
      if (smallest(lined) < limit - TOL && smallest(own) >= limit - TOL) sliver = true;
      else {
        spans = lined;
        setOut = 'floor';
      }
    }
  }
  const pieces = spans.map(([a, b], i): BasePiece => {
    const left = ends.left && i === 0;
    const right = ends.right && i === spans.length - 1;
    const mitre = left && right ? 'both' : left ? 'left' : right ? 'right' : undefined;
    return { from: a, to: b, ...(mitre ? { mitre } : {}), full: whole && !mitre && Math.abs(b - a - L) <= TOL };
  });
  return { from, to, setOut, ...(sliver ? { sliver: true as const } : {}), pieces };
}

/** The room's baseboard, set out against the floor as laid. */
export function layoutBaseboard(base: RoomBase, layout: LayoutResult, floor: TileConfig): BaseLayout {
  const own = base.source === 'own' && base.tile ? base.tile : null;
  const tileConfig: TileConfig = own ? { width: own.width, height: own.height, grout: floor.grout, pattern: 'grid' } : floor;
  const strips = own ? { length: own.width, perTile: 1, whole: true } : baseStrips(floor, base.height, base.cutEdges);
  const height = own ? own.height : base.height;
  const thickness = defaultThickness(tileConfig);
  const joint = floor.grout;
  const issue = 'issue' in strips ? strips.issue : undefined;
  const L = 'issue' in strips ? 0 : strips.length;
  const perTile = 'issue' in strips ? 1 : strips.perTile;
  const whole = 'issue' in strips ? false : strips.whole;

  const walls: BaseWall[] = [];
  const tiles: PlacedTile[] = [];
  let island = 0;
  for (const ring of issue ? [] : base.rings) {
    if (ring.island) island++;
    const all = wallsOf(ring.edges);
    // Does the baseboard reach this wall's left or right end?
    const reaches = (w: Wall, end: 'left' | 'right') =>
      !w.gaps.some(([lo, hi]) => (end === 'left' ? lo < MIN_RUN : hi > w.length - MIN_RUN));
    const corner = (p: Wall, q: Wall) => {
      const turn = turnBetween(p, q);
      const met = reaches(p, 'right') && reaches(q, 'left');
      const past = Math.min(3, Math.tan(Math.min(Math.abs(turn), 2.8) / 2)) * thickness;
      if (!met) return { before: 0, after: 0, mitre: false, outside: turn < 0 };
      // Inside: the first wall runs to the corner, the next stops at its face.
      if (turn > 0) return { before: 0, after: -(past + joint), mitre: false, outside: false };
      return base.corner === 'mitre'
        ? { before: past - joint / 2, after: past - joint / 2, mitre: true, outside: true }
        : { before: past, after: -joint, mitre: false, outside: true };
    };
    const corners = all.map((w, i) => corner(w, all[(i + 1) % all.length]));
    all.forEach((w, i) => {
      const left = corners[(i + all.length - 1) % all.length];
      const right = corners[i];
      const cuts: Span[] = [];
      let at = 0;
      for (const [lo, hi] of w.gaps) {
        cuts.push([at, lo]);
        at = hi;
      }
      cuts.push([at, w.length]);
      const phase = floorPhase(w, layout, L + joint, joint);
      const runs: BaseRun[] = [];
      for (const [lo, hi] of cuts) {
        if (hi - lo < MIN_RUN) continue;
        const first = lo === 0, last = hi === w.length;
        const span: Span = [lo - (first ? left.after : 0), hi + (last ? right.before : 0)];
        if (span[1] - span[0] < MIN_RUN) continue;
        // The full piece goes where it is seen: an outside corner or a door before an inside corner.
        const open = { left: !first || left.outside, right: !last || right.outside };
        runs.push(layRun(span, { left: first && left.mitre, right: last && right.mitre, cutLeft: open.right && !open.left }, L, joint, phase, whole));
      }
      walls.push({ walls: w.edges.map((e) => e.wall), ...(ring.island ? { island: island - 1 } : {}), a: w.a, b: w.b, length: w.length, runs });
      for (const p of runs.flatMap((r) => r.pieces)) {
        const pt = (s: number, d: number) => ({ x: w.a.x + w.u.x * s + w.n.x * d, y: w.a.y + w.u.y * s + w.n.y * d });
        const poly = { vertices: [pt(p.from, 0), pt(p.to, 0), pt(p.to, height), pt(p.from, height)] };
        const area = (p.to - p.from) * height;
        tiles.push({ id: tiles.length, original: poly, clipped: poly, pieces: [poly], clippedArea: area, originalArea: L * height, isFull: p.full, isOutside: false, coverageRatio: area / (L * height) });
      }
    });
  }

  const area = tiles.reduce((a, t) => a + t.clippedArea, 0);
  const full = tiles.filter((t) => t.isFull).length;
  const bought = Math.ceil(tiles.length / perTile);
  const cut = bought - full;
  const face = bought * tileConfig.width * tileConfig.height;
  return {
    source: own ? 'own' : 'floor',
    ...(issue ? { issue } : {}),
    tileConfig,
    piece: { width: L, height },
    thickness,
    perTile,
    length: tiles.reduce((a, t) => a + t.clippedArea, 0) / (height || 1),
    walls,
    result: {
      tiles,
      fullTileCount: full,
      cutTileCount: cut,
      totalTileArea: area,
      roomArea: area,
      wastePercentage: face > 0 ? Math.max(0, 1 - area / face) * 100 : 0,
      smallestCutPiece: 0,
      optimizationScore: 0,
      offsetX: 0,
      offsetY: 0,
      // A checkerboard's baseboard is cut from the light tile.
      ...(!own && layout.variantCounts ? { variantCounts: [{ full, cut }, { full: 0, cut: 0 }] as LayoutResult['variantCounts'] } : {}),
    },
  };
}

/** A baseboard's cut: its length along the wall by its height, and where it is mitred. */
export type BaseCutGroup = CutGroup & {
  mitre?: BasePiece['mitre'];
  /** Which of the baseboard's walls its pieces are on, by index */
  walls: number[];
};

/** The baseboard's cut list: "s1", "s2" …, the commonest first. Pieces laid whole are not cuts. */
export function baseCuts(base: BaseLayout, stepMM: number): BaseCutGroup[] {
  const step = stepMM > 0 ? stepMM : 1;
  const height = Math.round(base.piece.height / step) * step;
  const by = new Map<string, BaseCutGroup>();
  let id = 0;
  base.walls.forEach((w, at) => {
    for (const p of w.runs.flatMap((r) => r.pieces)) {
      const tile = base.result.tiles[id++];
      if (p.full) continue;
      const length = p.to - p.from;
      const key = `${Math.round(length / step)}|${p.mitre ?? ''}`;
      const [a, , c] = tile.clipped.vertices;
      const piece: CutPiece = {
        tileId: tile.id,
        piece: 0,
        kind: p.mitre ? 'angled' : 'straight',
        width: length,
        height: base.piece.height,
        area: tile.clippedArea,
        labelAt: { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 },
        labelSize: Math.min(length, base.piece.height),
      };
      const g = by.get(key) ?? { label: '', kind: piece.kind, ...(p.mitre ? { mitre: p.mitre } : {}), width: Math.round(length / step) * step, height, count: 0, tiles: 0, pieces: [], walls: [] };
      g.pieces.push(piece);
      g.count = g.tiles = g.pieces.length;
      if (!g.walls.includes(at)) g.walls.push(at);
      by.set(key, g);
    }
  });
  const groups = [...by.values()].sort((p, q) => q.count - p.count || q.width - p.width || (p.mitre ?? '').localeCompare(q.mitre ?? ''));
  groups.forEach((g, i) => (g.label = `s${i + 1}`));
  return groups;
}
