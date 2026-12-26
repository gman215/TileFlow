/**
 * A laid wall run as triangle arrays for a 3D view (020 T2). Pure: no GPU, no
 * three.js — the client only copies these into buffers. Every piece drawn is a
 * piece of the run's existing layout, so the 3D view can never show a tile the
 * cut list does not have (Constitution I).
 */

import { bandOutline } from './band';
import { panelOutline, spanAbove } from './top';
import type { LayoutResult, NicheFaceKind, Polygon, RunLayout, TileConfig, WallFeatureKind, WallRun } from '../types';
import type { RunSurfaces } from './surface';
import { featureOutline } from './surface';
import { toWorld, type PanelFrame, type Vec3 } from './fold';
import { bandsOf, triangulate } from './triangulate';
import { nichePoint } from './niche';
import { benchPoint } from './bench';
import { textureFrame, textureUV } from '../finish/texture';

export type Bucket = 'full' | 'cut' | 'full-dark' | 'cut-dark';
export const BUCKETS: Bucket[] = ['full', 'cut', 'full-dark', 'cut-dark'];

export interface MeshBucket {
  /** xyz per vertex, world mm */
  positions: Float32Array;
  /** Three per triangle */
  indices: Uint32Array;
  /** Per triangle: index into `RunMesh.tiles` (picking, R7) */
  triTile: Uint32Array;
  /**
   * 019 — two per vertex, where the tile's photo falls: (0,0)…(1,1) across the
   * uncut tile in its own frame (`textureFrame`). Tile faces only.
   */
  uvs?: Float32Array;
  /**
   * 024 — two per vertex: the uncut tile's extent in mm along the photo's u
   * and v (`textureFrame` w, h), so a shader can tell how far a point is from
   * the tile's *factory* edge (eased) as opposed to a cut edge (sharp). 0, 0
   * for a tile that is not four-sided (a hexagon's UV box is not its edges).
   */
  sizes?: Float32Array;
}

/** Plain triangles, for things that are not tiles. */
export interface Solid {
  positions: Float32Array;
  indices: Uint32Array;
}

/**
 * `jamb` (024): the returns round an opening (window, door, cut-out), so a
 * wall shows its thickness instead of a cardboard edge.
 */
export type FeatureRole = 'pane' | 'niche' | 'plate' | 'refused' | 'jamb';

export interface FeatureSolid {
  panelId: string;
  featureId: string;
  kind: WallFeatureKind;
  role: FeatureRole;
  /** Triangles; empty for `refused`, which is an outline only */
  solid: Solid;
  /** Closed outline, for `refused` (drawn red) and as an edge for the rest */
  outline: Vec3[];
}

/** A drawn piece; `interior` when it is inside a niche, or on a bench (039; `featureId` is `BENCH_MESH`), where tile ids start again on every face (032). */
export interface MeshTile {
  panelId: string;
  tileId: number;
  piece: number;
  interior?: { featureId: string; faceId: string };
  /** 038 — a tile of the accent band: its ids are the band's own */
  band?: true;
}

/** 039 — the `featureId` of a bench's tiles: a wall has one bench at most */
export const BENCH_MESH = 'bench';
/** 043 — and that of a cap's */
export const CAP_MESH = 'cap';

/** A set of tiles in a look of its own: a niche's inside (032), one wall's band (038), or a bench (039). */
export interface NicheMesh {
  panelId: string;
  /** The niche; `band` for the band, `bench` for a bench */
  featureId: string;
  tileConfig: TileConfig;
  faces: Record<Bucket, MeshBucket>;
  sides: Record<Bucket, MeshBucket>;
  /** What shows in its joints */
  backing: Solid;
}

export interface RunMesh {
  /** The tiles' faces, by colour */
  faces: Record<Bucket, MeshBucket>;
  /** The tiles' edges — the thin band from the wall to the face that makes a joint read as a joint */
  sides: Record<Bucket, MeshBucket>;
  /** One per drawn piece */
  tiles: MeshTile[];
  /** 032 — the insides of niches in a tile of their own, and 038's band, each with its own look; the run's tile is in `faces` */
  niches: NicheMesh[];
  /** The wall behind the tiles (the grout colour), with windows, doors and niches open */
  backing: Solid;
  features: FeatureSolid[];
  /** 039 — the solid slab tops of benches; absent without one */
  slabs?: Solid;
  /** The ledger across each wall tall enough for it, as segments */
  ledger: [Vec3, Vec3][];
  bounds: { min: Vec3; max: Vec3 };
}

export interface MeshOptions {
  /** How far a tile's face stands off the wall, mm (drawing only) */
  tileThickness: number;
  /** Depth of a niche that has none of its own (032), mm */
  nicheDepth: number;
  /**
   * 024 — how far the grout's surface sits below the tile face, mm. The
   * backing (what shows in the joints) is drawn at `tileThickness − groutRecess`,
   * so a joint shows the grout colour square on and a small lip from an angle.
   */
  groutRecess: number;
  /** 024 — depth of the returns round an opening (an interior wall), mm */
  jambDepth: number;
}

export const DEFAULT_MESH_OPTIONS: MeshOptions = { tileThickness: 8, nicheDepth: 89, groutRecess: 1.5, jambDepth: 100 };

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const crossV = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/** 032 — how far a niche's tile faces stand proud of its finished size, mm (drawing only) */
const SKIN = 0.3;
/** Out of each face, into the opening: panel x, panel y (down), off the wall */
const INWARD: Record<NicheFaceKind, { x: number; y: number; out: number }> = {
  back: { x: 0, y: 0, out: 1 },
  'shelf-front': { x: 0, y: 0, out: 1 },
  left: { x: 1, y: 0, out: 0 },
  right: { x: -1, y: 0, out: 0 },
  sill: { x: 0, y: -1, out: 0 },
  'shelf-top': { x: 0, y: -1, out: 0 },
  top: { x: 0, y: 1, out: 0 },
  'shelf-under': { x: 0, y: 1, out: 0 },
};
const rectangle = (r: { x: number; y: number; width: number; height: number }): Polygon => ({
  vertices: [{ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y }, { x: r.x + r.width, y: r.y + r.height }, { x: r.x, y: r.y + r.height }],
});

/** Growable typed arrays; one per bucket and per solid. */
export class Builder {
  pos: number[] = [];
  idx: number[] = [];
  tri: number[] = [];
  uv: number[] = [];
  size: number[] = [];
  vertex(p: Vec3): number {
    this.pos.push(p.x, p.y, p.z);
    return this.pos.length / 3 - 1;
  }
  /**
   * A flat polygon in some 2D frame, mapped to 3D by `map`, every triangle
   * wound to face `facing` (so a renderer can cull back faces). Input rings
   * come wound either way — polygon-clipping does not promise one — so the
   * winding is checked in 3D rather than assumed. Returns triangles added.
   */
  polygon(
    poly: Polygon,
    map: (x: number, y: number) => Vec3,
    facing: Vec3,
    tag?: number,
    uvOf?: (x: number, y: number) => [number, number],
    size?: [number, number]
  ): number {
    const tris = triangulate(poly);
    if (!tris.length) return 0;
    const base = this.pos.length / 3;
    const pts = poly.vertices.map((v) => map(v.x, v.y));
    for (const p of pts) this.vertex(p);
    if (uvOf) for (const v of poly.vertices) this.uv.push(...uvOf(v.x, v.y));
    if (size) for (let i = 0; i < poly.vertices.length; i++) this.size.push(size[0], size[1]);
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [pts[tris[t]], pts[tris[t + 1]], pts[tris[t + 2]]];
      const n = crossV(sub(b, a), sub(c, a));
      if (n.x * facing.x + n.y * facing.y + n.z * facing.z >= 0) this.idx.push(base + tris[t], base + tris[t + 1], base + tris[t + 2]);
      else this.idx.push(base + tris[t], base + tris[t + 2], base + tris[t + 1]);
      if (tag !== undefined) this.tri.push(tag);
    }
    return tris.length / 3;
  }
  /** A quad a-b-c-d (as two triangles). */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, tag?: number) {
    const i = this.vertex(a), j = this.vertex(b), k = this.vertex(c), l = this.vertex(d);
    this.idx.push(i, j, k, i, k, l);
    if (tag !== undefined) this.tri.push(tag, tag);
  }
  bucket(): MeshBucket {
    const b: MeshBucket = { positions: new Float32Array(this.pos), indices: new Uint32Array(this.idx), triTile: new Uint32Array(this.tri) };
    // Only a builder that gave every vertex a UV (the tile faces) carries them.
    if (this.uv.length && this.uv.length * 3 === this.pos.length * 2) b.uvs = new Float32Array(this.uv);
    if (this.size.length && this.size.length * 3 === this.pos.length * 2) b.sizes = new Float32Array(this.size);
    return b;
  }
  solid(): Solid {
    return { positions: new Float32Array(this.pos), indices: new Uint32Array(this.idx) };
  }
}

/** The colour bucket of a placed tile, as the flat view colours it. */
export const bucketOf = (isFull: boolean, variant?: 0 | 1): Bucket =>
  variant === 1 ? (isFull ? 'full-dark' : 'cut-dark') : isFull ? 'full' : 'cut';

/** 024 — the uncut tile's extent for edge easing (see `MeshBucket.sizes`). */
export const easeSize = (original: Polygon | undefined, tf: { w: number; h: number }): [number, number] =>
  original && original.vertices.length === 4 ? [tf.w, tf.h] : [0, 0];

/**
 * Triangles for a laid run. `run` is the resolved run (014 `resolveRun`) the
 * layout was made from; `frames` from `foldRun`.
 */
export function runMeshData(
  run: WallRun,
  layout: RunLayout,
  surfaces: RunSurfaces,
  frames: PanelFrame[],
  opts: MeshOptions = DEFAULT_MESH_OPTIONS
): RunMesh {
  const t = opts.tileThickness;
  // The grout's surface: the backing, and where the tiles' edges start.
  const g = t - opts.groutRecess;
  const frameOf = new Map(frames.map((f) => [f.panelId, f]));
  const faces = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const sides = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const tiles: RunMesh['tiles'] = [];
  // Which features are drilled is the layout's answer (014 re-lays a panel
  // with them left in), not the surfaces' — a caller's `runSurfaces(run)` has
  // none drilled, and the backing would show a hole behind a whole tile.
  const drilledIds = new Set(layout.holes.map((h) => h.featureId));

  const insides = layout.interiors ?? [];

  // ── Tiles: every piece of every tile, face out at the tile thickness ──
  const newSet = () => Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const done = (s: Record<Bucket, Builder>) => Object.fromEntries(BUCKETS.map((b) => [b, s[b].bucket()])) as Record<Bucket, MeshBucket>;
  const draw = (panelId: string, f: PanelFrame, list: LayoutResult['tiles'], into: { faces: Record<Bucket, Builder>; sides: Record<Bucket, Builder> }, band?: true) => {
    // 032 — a niche within one tile is drilled out of it: open the tile, so the inside shows.
    const cutOut = insides
      .filter((n) => n.panelId === panelId && drilledIds.has(n.featureId))
      .map((n) => ({ hole: layout.holes.find((h) => h.featureId === n.featureId)!, poly: rectangle(n.box) }))
      .filter((c) => c.hole.band === band);
    for (const tile of list) {
      const b = bucketOf(tile.isFull, tile.variant);
      const pieces = tile.pieces?.length ? tile.pieces : [tile.clipped];
      const tf = textureFrame(tile.original);
      const uvOf = (x: number, y: number) => textureUV(tf, { x, y });
      const size = easeSize(tile.original, tf);
      pieces.forEach((poly, piece) => {
        if (poly.vertices.length < 3) return;
        const tag = tiles.length;
        tiles.push({ panelId, tileId: tile.id, piece, ...(band ? { band } : {}) });
        const gone = cutOut.filter((c) => c.hole.tileId === tile.id).map((c) => c.poly);
        let n = 0;
        for (const part of gone.length ? bandsOf(poly, gone) : [poly]) n += into.faces[b].polygon(part, (x, y) => toWorld(f, x, y, t), f.normal, tag, uvOf, size);
        if (n === 0) {
          tiles.pop();
          return;
        }
        const v = poly.vertices;
        for (let i = 0; i < v.length; i++) {
          const p = v[i];
          const q = v[(i + 1) % v.length];
          into.sides[b].quad(toWorld(f, p.x, p.y, g), toWorld(f, q.x, q.y, g), toWorld(f, q.x, q.y, t), toWorld(f, p.x, p.y, t), tag);
        }
      });
    }
  };
  for (const entry of layout.panels) {
    const f = frameOf.get(entry.panelId);
    if (f) draw(entry.panelId, f, entry.result.tiles, { faces, sides });
  }

  // ── The wall behind: each panel less its openings (drilled features stay whole) ──
  const backing = new Builder();
  const tiledInside = new Set(insides.map((n) => n.featureId));
  const niches: NicheMesh[] = [];
  for (const s of surfaces.panels) {
    const f = frameOf.get(s.panelId);
    if (!f) continue;
    const rect = panelOutline(s);
    const open = s.features.filter((x) => !drilledIds.has(x.id) || tiledInside.has(x.id)).map((x) => x.polygon);
    // 038 — the band is a set of its own, with its own grout behind it: the wall's stops for it.
    const b = layout.band?.panels.find((x) => x.panelId === s.panelId);
    const strip = b && bandOutline(s, b);
    for (const part of bandsOf(rect, strip ? [...open, strip] : open)) backing.polygon(part, (x, y) => toWorld(f, x, y, g), f.normal);
    if (!b || !strip) continue;
    const own = { faces: newSet(), sides: newSet() };
    const behind = new Builder();
    draw(s.panelId, f, b.result.tiles, own, true);
    for (const part of bandsOf(strip, open)) behind.polygon(part, (x, y) => toWorld(f, x, y, g), f.normal);
    niches.push({ panelId: s.panelId, featureId: 'band', tileConfig: layout.band!.tileConfig, faces: done(own.faces), sides: done(own.sides), backing: behind.solid() });
  }

  // ── Inside the niches (032): the run's tile joins the wall's, another keeps apart ──
  for (const n of insides) {
    const f = frameOf.get(n.panelId);
    if (!f) continue;
    const into = n.ownTile ? { faces: newSet(), sides: newSet(), backing: new Builder() } : { faces, sides, backing };
    for (const face of n.faces) {
      const q = INWARD[face.kind];
      /** A point `off` mm into the opening from the face's finished surface */
      const at = (x: number, y: number, off: number, front = 0): Vec3 => {
        const p = nichePoint(face, n.depth, x, y);
        return toWorld(f, p.x + q.x * off, p.y + q.y * off, t - Math.max(p.depth, front) + q.out * off);
      };
      const facing = sub(at(0, 0, 1), at(0, 0, 0));
      for (const tile of face.result.tiles) {
        const b = bucketOf(tile.isFull, tile.variant);
        const tf = textureFrame(tile.original);
        const uvOf = (x: number, y: number) => textureUV(tf, { x, y });
        const size = easeSize(tile.original, tf);
        (tile.pieces?.length ? tile.pieces : [tile.clipped]).forEach((poly, piece) => {
          if (poly.vertices.length < 3) return;
          const tag = tiles.length;
          // A hair proud, so a return never fights the wall tiles' edges beside it.
          if (!into.faces[b].polygon(poly, (x, y) => at(x, y, SKIN), facing, tag, uvOf, size)) return;
          tiles.push({ panelId: n.panelId, tileId: tile.id, piece, interior: { featureId: n.featureId, faceId: face.id } });
          poly.vertices.forEach((p, i) => {
            const r = poly.vertices[(i + 1) % poly.vertices.length];
            into.sides[b].quad(at(p.x, p.y, -opts.groutRecess), at(r.x, r.y, -opts.groutRecess), at(r.x, r.y, SKIN), at(p.x, p.y, SKIN), tag);
          });
        });
      }
      // The joints: just behind, and into the corners so nothing shows through them.
      const k = opts.groutRecess;
      const ky = face.kind === 'shelf-front' ? 0 : k;
      const front = face.kind === 'shelf-front' ? 0 : k;
      into.backing.polygon(rectangle({ x: -k, y: -ky, width: face.width + 2 * k, height: face.height + 2 * ky }), (x, y) => at(x, y, -k, front), facing);
    }
    if (n.ownTile) {
      niches.push({ panelId: n.panelId, featureId: n.featureId, tileConfig: n.tileConfig, faces: done(into.faces), sides: done(into.sides), backing: into.backing.solid() });
    }
  }

  // ── Benches (039): standing off the wall, each with its own wall so it is cut away with it ──
  const slabs = new Builder();
  for (const n of layout.benches ?? []) {
    const f = frameOf.get(n.panelId);
    if (!f) continue;
    const into = n.ownTile ? { faces: newSet(), sides: newSet(), backing: new Builder() } : { faces, sides, backing };
    const outward = { top: { x: 0, y: -1, out: 0 }, front: { x: 0, y: 0, out: 1 }, left: { x: -1, y: 0, out: 0 }, right: { x: 1, y: 0, out: 0 } };
    for (const face of n.faces) {
      const q = outward[face.id];
      const at = (x: number, y: number, off: number): Vec3 => {
        const p = benchPoint(n, face.id, x, y);
        return toWorld(f, p.x + q.x * off, p.y + q.y * off, t + p.out + q.out * off);
      };
      const facing = sub(at(0, 0, 1), at(0, 0, 0));
      for (const tile of face.result.tiles) {
        const b = bucketOf(tile.isFull, tile.variant);
        const tf = textureFrame(tile.original);
        (tile.pieces?.length ? tile.pieces : [tile.clipped]).forEach((poly, piece) => {
          if (poly.vertices.length < 3) return;
          const tag = tiles.length;
          if (!into.faces[b].polygon(poly, (x, y) => at(x, y, 0), facing, tag, (x, y) => textureUV(tf, { x, y }), easeSize(tile.original, tf))) return;
          tiles.push({ panelId: n.panelId, tileId: tile.id, piece, interior: { featureId: BENCH_MESH, faceId: face.id } });
          poly.vertices.forEach((p, i) => {
            const r = poly.vertices[(i + 1) % poly.vertices.length];
            into.sides[b].quad(at(p.x, p.y, -opts.groutRecess), at(r.x, r.y, -opts.groutRecess), at(r.x, r.y, 0), at(p.x, p.y, 0), tag);
          });
        });
      }
      into.backing.polygon(rectangle({ x: 0, y: 0, width: face.width, height: face.height }), (x, y) => at(x, y, -opts.groutRecess), facing);
    }
    if (n.slab) {
      const { x, y, width: w } = n.box;
      const p = (px: number, py: number, out: number) => toWorld(f, x + px, y + py, t + out);
      const [s, d] = [n.slab, n.depth];
      slabs.quad(p(0, 0, 0), p(w, 0, 0), p(w, 0, d), p(0, 0, d));
      slabs.quad(p(0, 0, d), p(w, 0, d), p(w, s, d), p(0, s, d));
      slabs.quad(p(0, 0, 0), p(0, 0, d), p(0, s, d), p(0, s, 0));
      slabs.quad(p(w, 0, 0), p(w, 0, d), p(w, s, d), p(w, s, 0));
    }
    if (n.ownTile) niches.push({ panelId: n.panelId, featureId: BENCH_MESH, tileConfig: n.tileConfig, faces: done(into.faces), sides: done(into.sides), backing: into.backing.solid() });
  }

  // ── Caps (043): on the wall's top, back from its tiled face; the wall's plain ends and back under them ──
  for (const c of layout.caps ?? []) {
    const f = frameOf.get(c.panelId);
    if (!f) continue;
    const into = c.ownTile ? { faces: newSet(), sides: newSet(), backing: new Builder() } : { faces, sides, backing };
    const at = (x: number, y: number, off: number): Vec3 => toWorld(f, c.x + x, -off, t + y - c.depth);
    const up = sub(at(0, 0, 1), at(0, 0, 0));
    for (const tile of c.result.tiles) {
      const b = bucketOf(tile.isFull, tile.variant);
      const tf = textureFrame(tile.original);
      (tile.pieces?.length ? tile.pieces : [tile.clipped]).forEach((poly, piece) => {
        if (poly.vertices.length < 3) return;
        const tag = tiles.length;
        if (!into.faces[b].polygon(poly, (x, y) => at(x, y, 0), up, tag, (x, y) => textureUV(tf, { x, y }), easeSize(tile.original, tf))) return;
        tiles.push({ panelId: c.panelId, tileId: tile.id, piece, interior: { featureId: CAP_MESH, faceId: 'top' } });
        poly.vertices.forEach((p, i) => {
          const r = poly.vertices[(i + 1) % poly.vertices.length];
          into.sides[b].quad(at(p.x, p.y, -opts.groutRecess), at(r.x, r.y, -opts.groutRecess), at(r.x, r.y, 0), at(p.x, p.y, 0), tag);
        });
      });
    }
    into.backing.polygon(rectangle({ x: 0, y: 0, width: c.width, height: c.depth }), (x, y) => at(x, y, -opts.groutRecess), up);
    const low = f.height - opts.groutRecess;
    const upright = (a: [number, number], b: [number, number]) => backing.quad(at(...a, -f.height), at(...b, -f.height), at(...b, low - f.height), at(...a, low - f.height));
    upright([0, 0], [c.width, 0]);
    upright([0, 0], [0, c.depth - t]);
    upright([c.width, 0], [c.width, c.depth - t]);
    if (c.ownTile) niches.push({ panelId: c.panelId, featureId: CAP_MESH, tileConfig: c.tileConfig, faces: done(into.faces), sides: done(into.sides), backing: into.backing.solid() });
  }

  // ── Features ──
  const features: FeatureSolid[] = [];
  const refused = new Set((layout.issues ?? []).map((i) => i.featureId).filter(Boolean) as string[]);
  run.panels.forEach((panel, pi) => {
    const s = surfaces.panels[pi];
    const f = s && frameOf.get(s.panelId);
    if (!s || !f) return;
    for (const feat of panel.features) {
      const laid = s.features.find((x) => x.id === feat.id);
      const drilled = drilledIds.has(feat.id);
      if (!laid || refused.has(feat.id)) {
        // Elevation outline (y up) → panel-local engine (y down).
        const o = featureOutline(feat.round ? { ...feat, height: feat.width } : feat).vertices.map((p) => toWorld(f, p.x, s.height - p.y, t + 1));
        features.push({ panelId: s.panelId, featureId: feat.id, kind: feat.kind, role: 'refused', solid: { positions: new Float32Array(), indices: new Uint32Array() }, outline: o });
        continue;
      }
      const poly = laid.polygon;
      const outline = poly.vertices.map((p) => toWorld(f, p.x, p.y, g));
      const b = new Builder();
      let role: FeatureRole;
      if (feat.kind === 'niche') {
        // Tiled inside: drawn above.
        if (tiledInside.has(feat.id)) continue;
        // A box into the wall: the back, then a return along every edge —
        // from the grout's surface, so no gap opens at the niche's edge.
        role = 'niche';
        const d = feat.interior ? t - feat.interior.depth : -opts.nicheDepth;
        b.polygon(poly, (x, y) => toWorld(f, x, y, d), f.normal);
        returns(b, poly, f, g, d);
      } else if (feat.kind === 'window') {
        // A pale pane set back in the opening.
        role = 'pane';
        b.polygon(poly, (x, y) => toWorld(f, x, y, -40), f.normal);
      } else if (feat.kind === 'valve' || feat.kind === 'outlet' || drilled) {
        // A trim or cover plate standing just proud of the tile.
        role = 'plate';
        b.polygon(poly, (x, y) => toWorld(f, x, y, t + (feat.kind === 'valve' ? 6 : 4)), f.normal);
      } else {
        // A door or cut-out: only the opening (already left out of the backing).
        role = 'pane';
      }
      features.push({ panelId: s.panelId, featureId: feat.id, kind: feat.kind, role, solid: b.solid(), outline });
      // 024 — an opening through the wall shows the wall's thickness.
      if (!drilled && (feat.kind === 'window' || feat.kind === 'cut-out')) {
        const j = new Builder();
        returns(j, poly, f, g, -opts.jambDepth);
        features.push({ panelId: s.panelId, featureId: feat.id, kind: feat.kind, role: 'jamb', solid: j.solid(), outline });
      }
    }
  });

  // ── Ledger ──
  const ledger: [Vec3, Vec3][] = [];
  if (layout.ledger) {
    const h = layout.ledger.height;
    for (const f of frames) {
      const on = spanAbove(f, h);
      if (on) ledger.push([toWorld(f, on.x0, f.height - h, t + 0.5), toWorld(f, on.x1, f.height - h, t + 0.5)]);
    }
  }

  // ── Bounds: every wall's corners and the niches' depth ──
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  const grow = (p: Vec3) => {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
  };
  for (const f of frames) for (const [x, y] of [[0, 0], [f.width, 0], [0, f.height], [f.width, f.height]]) grow(toWorld(f, x, y, t));

  return {
    faces: Object.fromEntries(BUCKETS.map((k) => [k, faces[k].bucket()])) as Record<Bucket, MeshBucket>,
    sides: Object.fromEntries(BUCKETS.map((k) => [k, sides[k].bucket()])) as Record<Bucket, MeshBucket>,
    tiles,
    niches,
    backing: backing.solid(),
    features,
    ...(slabs.idx.length ? { slabs: slabs.solid() } : {}),
    ledger,
    bounds: { min, max },
  };
}

/** A return along every edge of `poly`, from `from` to `to` off the wall (niche sides, jambs). */
function returns(b: Builder, poly: Polygon, f: PanelFrame, from: number, to: number) {
  const v = poly.vertices;
  for (let i = 0; i < v.length; i++) {
    const p = v[i];
    const q = v[(i + 1) % v.length];
    b.quad(toWorld(f, p.x, p.y, from), toWorld(f, q.x, q.y, from), toWorld(f, q.x, q.y, to), toWorld(f, p.x, p.y, to));
  }
}

// ─── The floor under a run (020 R5) ───────────────────────────────────────────

const UP_Y: Vec3 = { x: 0, y: 1, z: 0 };

/**
 * A floor's tiles in world space, facing up: a plan room's own layout
 * (room-local coordinates) placed at its plan origin — plan (x, y) is world
 * (x, 0, y) — lifted `lift` mm so it never fights the floor plane.
 */
export function floorMeshData(
  result: { tiles: { id: number; isFull: boolean; variant?: 0 | 1; pieces?: Polygon[]; clipped: Polygon; original?: Polygon }[] },
  origin: { x: number; y: number },
  lift = 1
): { faces: Record<Bucket, MeshBucket>; tiles: { tileId: number; piece: number }[] } {
  const faces = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
  const tiles: { tileId: number; piece: number }[] = [];
  for (const t of result.tiles) {
    const b = bucketOf(t.isFull, t.variant);
    const tf = textureFrame(t.original ?? t.clipped);
    const uvOf = (x: number, y: number) => textureUV(tf, { x, y });
    const size = easeSize(t.original, tf);
    (t.pieces?.length ? t.pieces : [t.clipped]).forEach((poly, piece) => {
      if (poly.vertices.length < 3) return;
      const tag = tiles.length;
      if (faces[b].polygon(poly, (x, y) => ({ x: x + origin.x, y: lift, z: y + origin.y }), UP_Y, tag, uvOf, size)) tiles.push({ tileId: t.id, piece });
    });
  }
  return { faces: Object.fromEntries(BUCKETS.map((k) => [k, faces[k].bucket()])) as Record<Bucket, MeshBucket>, tiles };
}

/**
 * The plain floor under a free-standing run: the area its walls enclose (a
 * shower's U closes across its opening), or — for one wall, or walls that
 * enclose nothing — a strip 1 m deep in front of them.
 */
export function footprintSolid(frames: PanelFrame[]): Solid {
  const b = new Builder();
  if (frames.length === 0) return b.solid();
  const ring = [toWorld(frames[0], 0, frames[0].height), ...frames.map((f) => toWorld(f, f.width, f.height))];
  const flat: Polygon = { vertices: ring.map((p) => ({ x: p.x, y: p.z })) };
  let area = 0;
  for (let i = 0; i < flat.vertices.length; i++) {
    const p = flat.vertices[i];
    const q = flat.vertices[(i + 1) % flat.vertices.length];
    area += p.x * q.y - q.x * p.y;
  }
  if (Math.abs(area / 2) > 0.05 * Math.max(...frames.map((f) => f.width)) ** 2) {
    b.polygon(flat, (x, y) => ({ x, y: 0, z: y }), UP_Y);
    return b.solid();
  }
  // A strip 1 m deep in front of each wall.
  for (const f of frames) {
    const a = toWorld(f, 0, f.height);
    const c = toWorld(f, f.width, f.height);
    const out = (p: Vec3): Vec3 => ({ x: p.x + f.normal.x * 1000, y: 0, z: p.z + f.normal.z * 1000 });
    const strip: Polygon = { vertices: [a, c, out(c), out(a)].map((p) => ({ x: p.x, y: p.z })) };
    b.polygon(strip, (x, y) => ({ x, y: 0, z: y }), UP_Y);
  }
  return b.solid();
}
