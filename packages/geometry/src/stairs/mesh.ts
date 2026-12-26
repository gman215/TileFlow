/**
 * 042 — a flight of stairs standing: its treads and risers from the faces as
 * laid (one step's, on every step), the stair under them and the floors it
 * joins. World: x across, y up from the lower floor, z toward you as you face
 * it, so it climbs away. Drawing only; nothing is counted here.
 */
import { BUCKETS, Builder, bucketOf, easeSize, type Bucket, type MeshBucket, type Solid } from '../walls/mesh';
import { DEFAULT_FLOOR_OPTIONS, type FloorTiles } from '../scene3d/floor';
import { textureFrame, textureUV } from '../finish/texture';
import type { Vec3 } from '../walls/fold';
import type { Polygon } from '../types';
import { stairAt, type StairFace, type StairFlight, type StairLayout } from './layout';

export interface StairScene {
  /** What is tiled, each with what shows in its joints */
  parts: { kind: 'tread' | 'riser'; tiles: FloorTiles; grout: Solid }[];
  /** The stair itself, and any step that is not tiled */
  body: Solid;
  /** The front of each step: its trim, or the tile's own edge */
  noses: Solid;
  /** The floors below and above */
  floors: Solid;
  bounds: { min: Vec3; max: Vec3 };
}

const UP: Vec3 = { x: 0, y: 1, z: 0 };
const OUT: Vec3 = { x: 0, y: 0, z: 1 };
const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => ({ vertices: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] });

export function stairScene(f: StairFlight, l: StairLayout): StairScene {
  const g = DEFAULT_FLOOR_OPTIONS.groutRecess;
  const W = f.width;
  const depth = f.run + f.nosing;
  // Drawn at least this thick, so that a nose is seen.
  const slab = Math.max(f.thickness, 4);
  const body = new Builder();
  const noses = new Builder();
  const floors = new Builder();
  const face = (kind: 'tread' | 'riser', i: number): StairFace | undefined => (kind === 'riser' && i === 0 ? l.faces.find((x) => x.id === 'first') : undefined) ?? l.faces.find((x) => x.id === kind);

  const build = (kind: 'tread' | 'riser', times: number): StairScene['parts'][number] | null => {
    if (!l[kind]) return null;
    const faces = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
    const sides = Object.fromEntries(BUCKETS.map((b) => [b, new Builder()])) as Record<Bucket, Builder>;
    const grout = new Builder();
    const tiles: FloorTiles['tiles'] = [];
    const n = kind === 'tread' ? UP : OUT;
    for (let i = 0; i < times; i++) {
      const at = stairAt(f, kind, i);
      const x = face(kind, i)!;
      // A tread's layout has its nose at the bottom; a riser's its top at the top.
      const place = (px: number, py: number, off: number): Vec3 =>
        kind === 'tread' ? { x: px, y: at.y + off, z: -(at.z + depth - py) } : { x: px, y: at.y + at.height - py, z: -at.z + off };
      for (const t of x.result.tiles) {
        if (t.isOutside) continue;
        const b = bucketOf(t.isFull, t.variant);
        const tf = textureFrame(t.original);
        (t.pieces?.length ? t.pieces : [t.clipped]).forEach((poly, piece) => {
          const tag = tiles.length;
          if (poly.vertices.length < 3 || !faces[b].polygon(poly, (a, c) => place(a, c, 0), n, tag, (a, c) => textureUV(tf, { x: a, y: c }), easeSize(t.original, tf))) return;
          // Its own number on every step, so that shades differ from step to step.
          tiles.push({ tileId: i * 10_000 + t.id, piece });
          poly.vertices.forEach((p, k) => {
            const q = poly.vertices[(k + 1) % poly.vertices.length];
            sides[b].quad(place(p.x, p.y, -g), place(q.x, q.y, -g), place(q.x, q.y, 0), place(p.x, p.y, 0), tag);
          });
        });
      }
      grout.polygon(rect(0, 0, W, x.height), (a, c) => place(a, c, -g), n);
    }
    const pack = (m: Record<Bucket, Builder>) => Object.fromEntries(BUCKETS.map((k) => [k, m[k].bucket()])) as Record<Bucket, MeshBucket>;
    return { kind, tiles: { faces: pack(faces), sides: pack(sides), tiles }, grout: grout.solid() };
  };
  const parts = [build('tread', l.treads), build('riser', l.risers)].filter((p): p is StairScene['parts'][number] => p !== null);

  const end = f.risers * f.run + f.nosing;
  for (let i = 0; i < f.risers; i++) {
    const t = stairAt(f, 'tread', i);
    const r = stairAt(f, 'riser', i);
    const own = i < l.treads;
    const under = t.y - slab;
    // The block under the step, seen from its sides, and its bare faces.
    for (const [x, dir] of [[0, -1], [W, 1]] as const) {
      body.polygon(rect(r.z + g, 0, i === f.risers - 1 ? end : r.z + f.run + g, under), (z, y) => ({ x, y, z: -z }), { x: dir, y: 0, z: 0 });
      noses.polygon(rect(t.z, under, t.z + depth, t.y - g), (z, y) => ({ x, y, z: -z }), { x: dir, y: 0, z: 0 });
    }
    if (!l.riser) body.polygon(rect(0, r.y, W, t.y - slab), (x, y) => ({ x, y, z: -r.z }), OUT);
    if (own && !l.tread) body.polygon(rect(0, t.z, W, t.z + depth), (x, z) => ({ x, y: t.y, z: -z }), UP);
    noses.polygon(rect(0, under, W, t.y - g), (x, y) => ({ x, y, z: -t.z }), OUT);
    // Under the overhang.
    if (f.nosing > 0) body.polygon(rect(0, t.z, W, t.z + f.nosing), (x, z) => ({ x, y: under, z: -z }), { x: 0, y: -1, z: 0 });
  }
  const last = stairAt(f, 'tread', f.risers - 1);
  const back = l.treads < f.risers ? last.z + Math.max(900, 3 * f.run) : end;
  body.polygon(rect(0, 0, W, l.total - slab), (x, y) => ({ x, y, z: -end }), { x: 0, y: 0, z: -1 });
  const round = Math.max(300, W * 0.4);
  floors.polygon(rect(-round, -Math.max(700, 2.5 * f.run), W + round, end), (x, z) => ({ x, y: 0, z: -z }), UP);
  if (l.treads < f.risers) floors.polygon(rect(0, last.z, W, back), (x, z) => ({ x, y: l.total, z: -z }), UP);
  return { parts, body: body.solid(), noses: noses.solid(), floors: floors.solid(), bounds: { min: { x: 0, y: 0, z: -back }, max: { x: W, y: l.total, z: 0 } } };
}

/** Where to stand: `from` is a direction from the middle of the flight. From its left, so that the foot is clear of the figures at the bottom left. */
export const STAIR_VIEWS: { id: 'corner' | 'front' | 'side' | 'above'; label: string; from: Vec3 }[] = [
  { id: 'corner', label: 'Corner', from: { x: -0.75, y: 0.5, z: 1 } },
  { id: 'front', label: 'Front', from: { x: 0, y: 0.35, z: 1 } },
  { id: 'side', label: 'Side', from: { x: -1, y: 0.12, z: 0.12 } },
  { id: 'above', label: 'Above', from: { x: 0, y: 1, z: 0.35 } },
];

/** The camera for a view: far enough back for all eight corners to be seen, in a picture `aspect` wide for its height. */
export function stairCamera(b: StairScene['bounds'], from: Vec3, fovDeg: number, aspect: number): { position: Vec3; target: Vec3 } {
  const len = Math.hypot(from.x, from.y, from.z);
  const d = { x: from.x / len, y: from.y / len, z: from.z / len };
  const target = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 };
  // Right and up of the picture, looking along −d.
  const flat = Math.hypot(d.x, d.z) || 1;
  const right = { x: d.z / flat, y: 0, z: -d.x / flat };
  const up = { x: -right.z * d.y, y: right.z * d.x - right.x * d.z, z: right.x * d.y };
  const tan = Math.tan((fovDeg * Math.PI) / 360) * 0.88;
  let far = 0;
  for (const x of [b.min.x, b.max.x])
    for (const y of [b.min.y, b.max.y])
      for (const z of [b.min.z, b.max.z]) {
        const p = { x: x - target.x, y: y - target.y, z: z - target.z };
        const dot = (v: Vec3) => p.x * v.x + p.y * v.y + p.z * v.z;
        far = Math.max(far, dot(d) + Math.abs(dot(right)) / (tan * aspect), dot(d) + Math.abs(dot(up)) / tan);
      }
  return { target, position: { x: target.x + d.x * far, y: target.y + d.y * far, z: target.z + d.z * far } };
}
