/**
 * 020 — the run's triangle data (geometry package, `runMeshData`) as three.js
 * objects. Everything numeric was decided by the engine; this file only picks
 * materials and copies arrays into buffers.
 */
import * as THREE from 'three';
import type { Bucket, LayoutResult, Vec2, MeshBucket, PanelFrame, RunMesh, Solid, RunBase } from '@tileflow/geometry';
import { BUCKETS, curbTiles, floorTiles, BASE_HEIGHT, CEILING, upperWall, baseFixture } from '@tileflow/geometry';
import { finishKey } from '../utils/finish';
import { easeEdges, paint, tileTone, QUALITY, ROUGHNESS, DEFAULT_FINISH_OPTS, type FinishOpts, type Sheen } from './look';

// The flat view's palette (TileCanvas / WallRunView), so the two views match.
export const CUT_COLOURS: Record<Bucket, number> = {
  full: 0x8fb3d9,
  cut: 0xe0a074,
  'full-dark': 0x4e7299,
  'cut-dark': 0xb0703f,
};
const GROUT = 0x8a8680;

/**
 * 019 — the Finish look for one surface: the light and dark tiles' colour (and
 * photo, already decoded) and the grout colour, from `resolveFinish`.
 */
export interface Palette3D {
  light: { color: string; image?: HTMLImageElement };
  dark: { color: string; image?: HTMLImageElement };
  grout: string;
  /** 024 — glazed or honed; absent = the view's default (walls gloss, floors matte) */
  sheen?: Sheen;
}
/** 032 — the looks of niches in a tile of their own, by finish key; the wall's look stands in for one not given. */
export type NichePalettes = Map<string, Palette3D>;
/** 031 — by region: border, inlay, frame */
export type RegionPalettes = Map<string, Palette3D>;
/** 020's Finish palette, for callers with no look (and the default look, 019 AC-1.6). */
export const DEFAULT_PALETTE: Palette3D = { light: { color: '#F2EFE9' }, dark: { color: '#5F6368' }, grout: '#8E8C88' };
const isDark = (b: Bucket) => b === 'full-dark' || b === 'cut-dark';

/**
 * Photos as textures, one per image for the object's life, disposed with it
 * (so `renderer.info.memory` returns to zero on close, 020 AC-9.3). A portrait
 * photo turns a quarter so its long side runs along the tile's (`textureFrame`
 * puts u on the tile's long side).
 */
class Textures {
  private map = new Map<HTMLImageElement, THREE.Texture>();
  get(img: HTMLImageElement, anisotropy = 1): THREE.Texture {
    let t = this.map.get(img);
    if (!t) {
      t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = anisotropy;
      if ((img.naturalHeight || img.height) > (img.naturalWidth || img.width)) {
        t.center.set(0.5, 0.5);
        t.rotation = Math.PI / 2;
      }
      t.needsUpdate = true;
      this.map.set(img, t);
    } else if (t.anisotropy !== anisotropy) {
      // Fast ↔ Nice: the sampler setting changes, the upload is kept.
      t.anisotropy = anisotropy;
      t.needsUpdate = true;
    }
    return t;
  }
  dispose() {
    this.map.forEach((t) => t.dispose());
    this.map.clear();
  }
}

/** 020's Cuts paint for a tile face (or edge): the flat view's colours, lit plainly, untoned. */
function cutsTile(b: Bucket, shade = 1, side: THREE.Side = THREE.FrontSide): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ side, toneMapped: false });
  m.color.setHex(CUT_COLOURS[b]);
  if (shade !== 1) m.color.multiplyScalar(shade);
  return m;
}

/** 024 D1 — the Finish material for a tile face: the look's colour or photo, glossy or matte. */
function paintFinish(mat: THREE.MeshStandardMaterial, b: Bucket, pal: Palette3D, tex: Textures | null, opts: FinishOpts, face: boolean) {
  const l = isDark(b) ? pal.dark : pal.light;
  const map = face && tex && l.image ? tex.get(l.image, QUALITY[opts.quality].anisotropy) : null;
  // A photo is shown as it is, not tinted by the colour.
  if (map) mat.color.set(0xffffff);
  else mat.color.set(l.color);
  // An edge band is the tile's body: the same colour, a touch darker, never shiny.
  if (!face) mat.color.multiplyScalar(0.86);
  mat.roughness = face ? ROUGHNESS[pal.sheen ?? opts.sheen] : 0.7;
  const tone = face && QUALITY[opts.quality].variation;
  if (mat.map !== map || mat.vertexColors !== tone) {
    mat.map = map;
    mat.vertexColors = tone;
    mat.needsUpdate = true;
  }
}

/**
 * One colour bucket's tiles: the face mesh and the edge mesh, each with a
 * Cuts and a Finish material, swapped in place by `setLook`.
 */
class TileBucket {
  readonly face: THREE.Mesh | null = null;
  readonly side: THREE.Mesh | null = null;
  private cuts: THREE.Material[] = [];
  private finish: THREE.MeshStandardMaterial[] = [];
  constructor(
    private b: Bucket,
    faceGeo: THREE.BufferGeometry | null,
    sideGeo: THREE.BufferGeometry | null,
    name: string
  ) {
    if (faceGeo) {
      const cut = cutsTile(b);
      const fin = new THREE.MeshStandardMaterial({ metalness: 0 });
      easeEdges(fin);
      this.cuts.push(cut);
      this.finish.push(fin);
      this.face = shadowed(new THREE.Mesh(faceGeo, cut));
      this.face.name = `${name}-${b}`;
    }
    if (sideGeo) {
      // Edges drawn from both sides: their winding follows the piece outline.
      const cut = cutsTile(b, 0.8, THREE.DoubleSide);
      const fin = new THREE.MeshStandardMaterial({ metalness: 0, side: THREE.DoubleSide });
      this.cuts.push(cut);
      this.finish.push(fin);
      this.side = shadowed(new THREE.Mesh(sideGeo, cut));
      this.side.name = `edges-${b}`;
    }
  }
  setLook(look: 'cuts' | 'finish', pal: Palette3D, tex: Textures, opts: FinishOpts) {
    const meshes = [this.face, this.side].filter(Boolean) as THREE.Mesh[];
    meshes.forEach((m, i) => {
      if (look === 'cuts') m.material = this.cuts[i];
      else {
        paintFinish(this.finish[i], this.b, pal, m === this.face ? tex : null, opts, m === this.face);
        m.material = this.finish[i];
      }
    });
  }
  dispose() {
    [...this.cuts, ...this.finish].forEach((m) => m.dispose());
  }
}

/** Everything casts and takes shadow; the renderer only draws them in Finish + Nice. */
function shadowed<T extends THREE.Object3D>(o: T): T {
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

/**
 * 024 D4 — a fixed tone per tile as vertex colours (used in Finish + Nice):
 * each triangle's piece is looked up by its tag, so every vertex of a piece
 * gets the same tone.
 */
function addTones(g: THREE.BufferGeometry, b: Pick<MeshBucket, 'indices' | 'triTile'>, keyOf: (tag: number) => string) {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3).fill(1);
  const cache = new Map<number, number>();
  for (let t = 0; t < b.triTile.length; t++) {
    const tag = b.triTile[t];
    let k = cache.get(tag);
    if (k === undefined) cache.set(tag, (k = tileTone(keyOf(tag))));
    for (let j = 0; j < 3; j++) {
      const v = b.indices[t * 3 + j] * 3;
      c[v] = c[v + 1] = c[v + 2] = k;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

const NICHE = 0x6b665e;
/** 039 — a bench's solid slab top */
const SLAB = 0xd6d3d1;
const PANE = 0xcfe6ff;
const PLATE = 0xc9ccd1;
const REFUSED = 0xf87171;
const LEDGER = 0x34d399;
/** Finish: a painted wall, jambs and niche inside — a warm off-white, matte. */
export const WALL_PAINT = 0xe9e5de;

export interface RunObject {
  group: THREE.Group;
  /** The tile face meshes, for picking (R7): mesh → its bucket and its wall's mesh data */
  faceMeshes: Map<THREE.Mesh, { bucket: Bucket; mesh: RunMesh; faces: RunMesh['faces'] }>;
  /** Repaint the tiles for Cuts or Finish (and a new look) without rebuilding */
  setLook: (look: 'cuts' | 'finish', palette: Palette3D, opts?: FinishOpts, niches?: NichePalettes) => void;
  setLedger: (on: boolean) => void;
  /**
   * Hide every wall the camera is behind — tiles, edges, backing, features —
   * so the view is a clean cutaway. Culling back faces alone left the tile
   * edges (drawn both sides) as a ghost web over the wall.
   */
  cutaway: (camera: THREE.Camera) => void;
  dispose: () => void;
}

/** One wall's mesh data, built per wall so a wall can be cut away whole. */
export interface WallMesh {
  frame: PanelFrame;
  mesh: RunMesh;
}

/** Every wall of a run, each its own group (see `cutaway`). */
export function buildRunObject(
  walls: WallMesh[],
  look: 'cuts' | 'finish',
  palette: Palette3D,
  ledgerOn: boolean,
  ctx: { env: THREE.Texture | null; opts?: FinishOpts; niches?: NichePalettes } = { env: null }
): RunObject {
  const group = new THREE.Group();
  const textures = new Textures();
  const opts = ctx.opts ?? DEFAULT_FINISH_OPTS;
  const parts = walls.map((w) => {
    const part = buildWallObject(w.mesh, look, palette, textures, ledgerOn, ctx.env, opts, ctx.niches);
    part.group.name = `wall-${w.frame.panelId}`;
    group.add(part.group);
    return { part, frame: w.frame, mesh: w.mesh };
  });
  const faceMeshes = new Map<THREE.Mesh, { bucket: Bucket; mesh: RunMesh; faces: RunMesh['faces'] }>();
  for (const { part, mesh } of parts) for (const [m, at] of part.faceMeshes) faceMeshes.set(m, { ...at, mesh });
  const eye = new THREE.Vector3();
  return {
    group,
    faceMeshes,
    setLook: (l, pal, o = opts, niches) => parts.forEach(({ part }) => part.setLook(l, pal, o, niches)),
    setLedger: (on) => parts.forEach(({ part }) => part.setLedger(on)),
    cutaway(camera) {
      camera.getWorldPosition(eye);
      for (const { part, frame: f } of parts) {
        // The wall's middle, and which side of it the eye is on.
        const cx = f.origin.x + f.along.x * (f.width / 2);
        const cz = f.origin.z + f.along.z * (f.width / 2);
        part.group.visible = (eye.x - cx) * f.normal.x + (eye.z - cz) * f.normal.z > 0;
      }
    },
    dispose: () => {
      parts.forEach(({ part }) => part.dispose());
      textures.dispose();
    },
  };
}

function geometryOf(b: (Pick<MeshBucket, 'positions' | 'indices'> | Solid) & { uvs?: Float32Array; sizes?: Float32Array }): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
  g.setIndex(new THREE.BufferAttribute(b.indices, 1));
  // 019 — tile faces carry where their photo falls; 024 — and their tile's size (eased edges).
  if (b.uvs) g.setAttribute('uv', new THREE.BufferAttribute(b.uvs, 2));
  if (b.sizes) g.setAttribute('sizes', new THREE.BufferAttribute(b.sizes, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * A plain surface with a Cuts and a Finish material (the backing/grout, the
 * floor plane): Lambert untoned in Cuts, matte PBR in Finish.
 */
class Plain {
  readonly mesh: THREE.Mesh;
  private cuts: THREE.MeshLambertMaterial;
  readonly finish: THREE.MeshStandardMaterial;
  constructor(geo: THREE.BufferGeometry, cutsColour: THREE.ColorRepresentation, side: THREE.Side = THREE.FrontSide) {
    this.cuts = new THREE.MeshLambertMaterial({ color: cutsColour, side, toneMapped: false });
    this.finish = paint(WALL_PAINT, 0.9, { side });
    this.mesh = shadowed(new THREE.Mesh(geo, this.cuts));
  }
  setLook(look: 'cuts' | 'finish', finishColour: THREE.ColorRepresentation) {
    if (look === 'finish') this.finish.color.set(finishColour);
    this.mesh.material = look === 'finish' ? this.finish : this.cuts;
  }
  dispose() {
    this.cuts.dispose();
    this.finish.dispose();
  }
}

/** One wall's triangles as a group (tiles, edges, backing, features, ledger). */
function buildWallObject(mesh: RunMesh, look: 'cuts' | 'finish', palette: Palette3D, textures: Textures, ledgerOn: boolean, env: THREE.Texture | null, opts: FinishOpts, niches?: NichePalettes) {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const own = <T extends THREE.Material>(m: T) => (materials.push(m), m);
  const geo = (b: Parameters<typeof geometryOf>[0]) => {
    const g = geometryOf(b);
    geometries.push(g);
    return g;
  };

  const faceMeshes = new Map<THREE.Mesh, { bucket: Bucket; faces: RunMesh['faces'] }>();
  const keyOf = (tag: number) => {
    const t = mesh.tiles[tag];
    return `${t.panelId}:${t.band ? 'band:' : ''}${t.interior ? `${t.interior.featureId}:${t.interior.faceId}:` : ''}${t.tileId}`;
  };
  /** A set of tiles in one look: the wall's, or a niche's own tile (032). */
  const tilesOf = (set: Pick<RunMesh, 'faces' | 'sides'>, name: string) =>
    BUCKETS.map((b) => {
      const face = set.faces[b];
      const side = set.sides[b];
      const fg = face.indices.length ? geo(face) : null;
      if (fg) addTones(fg, face, keyOf);
      const tb = new TileBucket(b, fg, side.indices.length ? geo(side) : null, name);
      if (tb.face) {
        faceMeshes.set(tb.face, { bucket: b, faces: set.faces });
        group.add(tb.face);
      }
      if (tb.side) group.add(tb.side);
      return tb;
    });
  const buckets = tilesOf(mesh, 'tiles');
  const nicheSets = mesh.niches.map((n) => {
    const back = new Plain(geo(n.backing), GROUT);
    back.mesh.name = `backing-${n.featureId}`;
    group.add(back.mesh);
    return { key: finishKey(n.tileConfig, 'wall'), buckets: tilesOf(n, `niche-${n.featureId}`), back };
  });

  const plains: Plain[] = [];
  const slabs = mesh.slabs ? new Plain(geo(mesh.slabs), SLAB, THREE.DoubleSide) : null;
  if (slabs) {
    slabs.mesh.name = 'bench-slab';
    slabs.finish.roughness = 0.35;
    group.add(slabs.mesh);
  }
  // The wall behind the tiles is what shows in the joints: the grout colour in Finish.
  let backing: Plain | null = null;
  if (mesh.backing.indices.length) {
    backing = new Plain(geo(mesh.backing), GROUT);
    backing.mesh.name = 'backing';
    group.add(backing.mesh);
  }

  for (const f of mesh.features) {
    if (f.role === 'refused') {
      const g = new THREE.BufferGeometry().setFromPoints(f.outline.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
      geometries.push(g);
      const line = new THREE.LineLoop(g, own(new THREE.LineBasicMaterial({ color: REFUSED })));
      line.name = `refused-${f.featureId}`;
      group.add(line);
      continue;
    }
    if (!f.solid.indices.length) continue;
    // The niche and the jambs are plain wall: 020's colours in Cuts, paint in Finish.
    if (f.role === 'niche' || f.role === 'jamb') {
      const p = new Plain(geo(f.solid), f.role === 'niche' ? NICHE : GROUT, THREE.DoubleSide);
      p.mesh.name = `${f.role}-${f.featureId}`;
      plains.push(p);
      group.add(p.mesh);
      continue;
    }
    // Trim and glass: one look for both modes, lit by the environment
    // directly (`envMap`), so the metal reads as metal in Cuts too.
    const mat =
      f.role === 'plate'
            ? new THREE.MeshStandardMaterial({ color: PLATE, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide, envMap: env })
            : new THREE.MeshStandardMaterial({ color: PANE, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, envMap: env });
    const obj = new THREE.Mesh(geo(f.solid), own(mat));
    if (f.role !== 'pane') shadowed(obj);
    obj.name = `${f.role}-${f.featureId}`;
    group.add(obj);
  }

  const ledger = new THREE.Group();
  ledger.name = 'ledger';
  for (const [a, b] of mesh.ledger) {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)]);
    geometries.push(g);
    ledger.add(new THREE.Line(g, own(new THREE.LineDashedMaterial({ color: LEDGER, dashSize: 60, gapSize: 30 }))).computeLineDistances());
  }
  ledger.visible = ledgerOn;
  group.add(ledger);

  const setLook = (l: 'cuts' | 'finish', pal: Palette3D, o: FinishOpts, own?: NichePalettes) => {
    buckets.forEach((b) => b.setLook(l, pal, textures, o));
    backing?.setLook(l, pal.grout);
    for (const n of nicheSets) {
      const look = own?.get(n.key) ?? pal;
      n.buckets.forEach((b) => b.setLook(l, look, textures, o));
      n.back.setLook(l, look.grout);
    }
    plains.forEach((p) => p.setLook(l, WALL_PAINT));
    slabs?.setLook(l, SLAB);
  };
  setLook(look, palette, opts, niches);

  return {
    group,
    faceMeshes,
    setLook,
    setLedger(on: boolean) {
      ledger.visible = on;
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      buckets.forEach((b) => b.dispose());
      backing?.dispose();
      nicheSets.forEach((n) => {
        n.buckets.forEach((b) => b.dispose());
        n.back.dispose();
      });
      plains.forEach((p) => p.dispose());
      slabs?.dispose();
      group.clear();
    },
  };
}

// ─── Floor and labels (020 R5, AC-6.3) ───────────────────────────────────────

const PLAIN_FLOOR = 0x3a3833;
/** Finish: the floor round a free-standing run — a pale neutral, so it reads as floor, not a hole. */
const PLAIN_FLOOR_FINISH = 0xcfc9bf;

export interface FloorObject {
  group: THREE.Group;
  /** 024 — the tile face meshes and their bucket, for picking a floor tile */
  faceMeshes: Map<THREE.Mesh, Bucket>;
  setLook: (look: 'cuts' | 'finish', palette: Palette3D, opts?: FinishOpts) => void;
  dispose: () => void;
}

/**
 * The floor: a linked run's plan room with its own tiles, or a plain plane
 * under a free-standing run. Either way it is for orientation; its figures
 * belong to the floor's own card.
 */
export function buildFloorObject(
  floor: { faces: Record<Bucket, MeshBucket>; sides?: Record<Bucket, MeshBucket>; tiles?: { tileId: number; piece: number }[] } | null,
  plain: Solid | null,
  look: 'cuts' | 'finish',
  palette: Palette3D = DEFAULT_PALETTE,
  opts: FinishOpts = { ...DEFAULT_FINISH_OPTS, sheen: 'matte' },
  /** 024 — the grout's surface under a tiled floor (shows in the joints) */
  grout: Solid | null = null
): FloorObject {
  const group = new THREE.Group();
  group.name = 'floor';
  const geometries: THREE.BufferGeometry[] = [];
  const buckets: TileBucket[] = [];
  const faceMeshes = new Map<THREE.Mesh, Bucket>();
  const textures = new Textures();
  let plane: Plain | null = null;
  if (floor) {
    for (const b of BUCKETS) {
      const f = floor.faces[b];
      const sd = floor.sides?.[b];
      if (!f.indices.length) continue;
      const g = geometryOf(f);
      geometries.push(g);
      if (floor.tiles) addTones(g, f, (tag) => `f:${floor.tiles![tag]?.tileId}`);
      const sg = sd && sd.indices.length ? geometryOf(sd) : null;
      if (sg) geometries.push(sg);
      const tb = new TileBucket(b, g, sg, 'floor');
      buckets.push(tb);
      if (tb.face) {
        group.add(tb.face);
        faceMeshes.set(tb.face, b);
      }
      if (tb.side) group.add(tb.side);
    }
  }
  if (plain && plain.indices.length) {
    const g = geometryOf(plain);
    geometries.push(g);
    plane = new Plain(g, PLAIN_FLOOR, THREE.DoubleSide);
    plane.mesh.name = 'floor-plain';
    group.add(plane.mesh);
  }
  let groutPlane: Plain | null = null;
  if (grout && grout.indices.length) {
    const g = geometryOf(grout);
    geometries.push(g);
    groutPlane = new Plain(g, GROUT);
    groutPlane.mesh.name = 'floor-grout';
    group.add(groutPlane.mesh);
  }
  const setLook = (l: 'cuts' | 'finish', pal: Palette3D, o: FinishOpts = opts) => {
    buckets.forEach((b) => b.setLook(l, pal, textures, o));
    plane?.setLook(l, PLAIN_FLOOR_FINISH);
    groutPlane?.setLook(l, pal.grout);
  };
  setLook(look, palette);
  return {
    group,
    faceMeshes,
    setLook,
    dispose() {
      geometries.forEach((g) => g.dispose());
      buckets.forEach((b) => b.dispose());
      plane?.dispose();
      groutPlane?.dispose();
      textures.dispose();
      group.clear();
    },
  };
}

/**
 * The floor under a run: the linked room's field with its border, rug and frame
 * (031), each in its own look, or the plain plane when there is no room.
 */
export function buildRunFloor(
  room: { layout: LayoutResult; origin: Vec2 } | null,
  plain: Solid,
  look: 'cuts' | 'finish',
  palette: Palette3D,
  opts: FinishOpts,
  grout: Solid | null,
  regions?: RegionPalettes
): { group: THREE.Group; setLook: (look: 'cuts' | 'finish', palette: Palette3D, opts: FinishOpts, regions?: RegionPalettes) => void; dispose: () => void } {
  const field = buildFloorObject(room ? floorTiles(room.layout, room.origin) : null, room ? null : plain, look, palette, opts, room ? grout : null);
  const parts = (room?.layout.regions ?? []).map((r) => ({ id: r.id, obj: buildFloorObject(floorTiles(r.result, room!.origin), null, look, regions?.get(r.id) ?? palette, opts) }));
  // 039 — its tiled curb, standing at its edge.
  const curb = room?.layout.curb;
  if (curb) {
    const c = curbTiles(curb, room!.origin);
    parts.push({ id: 'curb', obj: buildFloorObject(c.tiles, null, look, regions?.get('curb') ?? palette, opts, c.grout) });
  }
  for (const { id, obj } of parts) {
    obj.group.name = `floor-${id}`;
    field.group.add(obj.group);
  }
  return {
    group: field.group,
    setLook(l, pal, o, own) {
      field.setLook(l, pal, o);
      parts.forEach(({ id, obj }) => obj.setLook(l, own?.get(id) ?? pal, o));
    },
    dispose() {
      parts.forEach(({ obj }) => obj.dispose());
      field.dispose();
    },
  };
}

// ─── The room round a run (024 R3) ───────────────────────────────────────────

const ROOM_CUTS = 0x4a4843;
const TUB = 0xf7f6f2;
const CABINET = 0xd9d2c5;
const COUNTER_TOP = 0x8c8984;

export interface RoomObject {
  group: THREE.Group;
  /** How far the run is lifted: it stands on the tub or the counter */
  lift: number;
  setLook: (look: 'cuts' | 'finish') => void;
  dispose: () => void;
}

/**
 * Painted wall above the tile to the ceiling, and the tub or counter the run
 * stands on (024 AC-3.1, 3.2). Drawing only — no figure comes from here.
 */
export function buildRoomObject(frames: PanelFrame[], base: RunBase): RoomObject {
  const group = new THREE.Group();
  group.name = 'room';
  const lift = BASE_HEIGHT[base];
  const geometries: THREE.BufferGeometry[] = [];
  const parts: { p: Plain; finish: number }[] = [];
  const add = (solid: Solid | null | undefined, cuts: number, finish: number, name: string, side: THREE.Side = THREE.FrontSide, roughness?: number) => {
    if (!solid || !solid.indices.length) return;
    const g = geometryOf(solid);
    geometries.push(g);
    const p = new Plain(g, cuts, side);
    if (roughness !== undefined) p.finish.roughness = roughness;
    p.mesh.name = name;
    group.add(p.mesh);
    parts.push({ p, finish });
  };
  const ceiling = Math.max(CEILING, ...frames.map((f) => f.height + lift));
  add(upperWall(frames, ceiling, lift), ROOM_CUTS, WALL_PAINT, 'upper-wall');
  const fx = baseFixture(frames, base);
  if (fx && base === 'tub') {
    add(fx.body, 0x8a8680, TUB, 'tub', THREE.DoubleSide, 0.18);
    add(fx.top, 0x6f6b65, TUB, 'tub-basin', THREE.DoubleSide, 0.18);
  } else if (fx) {
    add(fx.body, 0x6f6b65, CABINET, 'cabinet', THREE.DoubleSide, 0.6);
    add(fx.top, 0x8a8680, COUNTER_TOP, 'counter-top', THREE.DoubleSide, 0.3);
  }
  return {
    group,
    lift,
    setLook: (l) => parts.forEach(({ p, finish }) => p.setLook(l, finish)),
    dispose() {
      geometries.forEach((g) => g.dispose());
      parts.forEach(({ p }) => p.dispose());
      group.clear();
    },
  };
}

/** 024 — a plain solid (walls round a floor, cut-out blocks, the subfloor) with a Cuts and a Finish colour. */
export function buildSolidObject(solid: Solid, cuts: THREE.ColorRepresentation, finish: THREE.ColorRepresentation, name: string, roughness = 0.85) {
  const g = geometryOf(solid);
  const p = new Plain(g, cuts, THREE.DoubleSide);
  p.finish.roughness = roughness;
  p.mesh.name = name;
  return {
    mesh: p.mesh,
    setLook: (l: 'cuts' | 'finish') => p.setLook(l, finish),
    dispose() {
      g.dispose();
      p.dispose();
    },
  };
}

/** "Wall 1", "Wall 2"… floating just above each wall's top middle, as in the sidebar. */
export function buildLabels(points: { text: string; at: { x: number; y: number; z: number } }[]): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'labels';
  const owned: { dispose: () => void }[] = [];
  for (const { text, at } of points) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const g = canvas.getContext('2d')!;
    g.fillStyle = 'rgba(36,35,33,0.85)';
    g.beginPath();
    g.roundRect(4, 8, 248, 48, 24);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '600 30px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 33);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.name = `label-${text}`;
    sprite.userData.label = text;
    // About 400 × 100 mm, 180 mm above the wall.
    sprite.scale.set(400, 100, 1);
    sprite.position.set(at.x, at.y + 180, at.z);
    sprite.renderOrder = 10;
    group.add(sprite);
    owned.push(tex, mat);
  }
  return {
    group,
    dispose() {
      owned.forEach((o) => o.dispose());
      // Sprites share one quad geometry; free it too (three.js re-creates the
      // GPU copy on next use), or the renderer still counts it after closing.
      (group.children[0] as THREE.Sprite | undefined)?.geometry.dispose();
      group.clear();
    },
  };
}
