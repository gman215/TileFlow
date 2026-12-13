/**
 * 020 — the run's triangle data (geometry package, `runMeshData`) as three.js
 * objects. Everything numeric was decided by the engine; this file only picks
 * materials and copies arrays into buffers.
 */
import * as THREE from 'three';
import type { Bucket, MeshBucket, PanelFrame, RunMesh, Solid } from '@tileflow/geometry';
import { BUCKETS } from '@tileflow/geometry';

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
}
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
  get(img: HTMLImageElement): THREE.Texture {
    let t = this.map.get(img);
    if (!t) {
      t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      if ((img.naturalHeight || img.height) > (img.naturalWidth || img.width)) {
        t.center.set(0.5, 0.5);
        t.rotation = Math.PI / 2;
      }
      t.needsUpdate = true;
      this.map.set(img, t);
    }
    return t;
  }
  dispose() {
    this.map.forEach((t) => t.dispose());
    this.map.clear();
  }
}

/** Paint a tile face (or edge) material for a look: Cuts colours, or the Finish colour/photo. */
function paintTile(mat: THREE.MeshLambertMaterial, b: Bucket, look: 'cuts' | 'finish', pal: Palette3D, tex: Textures | null, shade = 1) {
  const l = isDark(b) ? pal.dark : pal.light;
  const map = look === 'finish' && tex && l.image ? tex.get(l.image) : null;
  // A photo is shown as it is, not tinted by the colour.
  if (map) mat.color.set(0xffffff);
  else if (look === 'cuts') mat.color.setHex(CUT_COLOURS[b]);
  else mat.color.set(l.color);
  if (shade !== 1) mat.color.multiplyScalar(shade);
  if (mat.map !== map) {
    mat.map = map;
    mat.needsUpdate = true;
  }
}
const NICHE = 0x6b665e;
const PANE = 0xcfe6ff;
const PLATE = 0xc9ccd1;
const REFUSED = 0xf87171;
const LEDGER = 0x34d399;

export interface RunObject {
  group: THREE.Group;
  /** The tile face meshes, for picking (R7): mesh → its bucket and its wall's mesh data */
  faceMeshes: Map<THREE.Mesh, { bucket: Bucket; mesh: RunMesh }>;
  /** Repaint the tiles for Cuts or Finish (and a new look) without rebuilding */
  setLook: (look: 'cuts' | 'finish', palette: Palette3D) => void;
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
export function buildRunObject(walls: WallMesh[], look: 'cuts' | 'finish', palette: Palette3D, ledgerOn: boolean): RunObject {
  const group = new THREE.Group();
  const textures = new Textures();
  const parts = walls.map((w) => {
    const part = buildWallObject(w.mesh, look, palette, textures, ledgerOn);
    part.group.name = `wall-${w.frame.panelId}`;
    group.add(part.group);
    return { part, frame: w.frame, mesh: w.mesh };
  });
  const faceMeshes = new Map<THREE.Mesh, { bucket: Bucket; mesh: RunMesh }>();
  for (const { part, mesh } of parts) for (const [m, bucket] of part.faceMeshes) faceMeshes.set(m, { bucket, mesh });
  const eye = new THREE.Vector3();
  return {
    group,
    faceMeshes,
    setLook: (l, pal) => parts.forEach(({ part }) => part.setLook(l, pal)),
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

function geometryOf(b: (Pick<MeshBucket, 'positions' | 'indices'> | Solid) & { uvs?: Float32Array }): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
  g.setIndex(new THREE.BufferAttribute(b.indices, 1));
  // 019 — tile faces carry where their photo falls.
  if (b.uvs) g.setAttribute('uv', new THREE.BufferAttribute(b.uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** One wall's triangles as a group (tiles, edges, backing, features, ledger). */
function buildWallObject(mesh: RunMesh, look: 'cuts' | 'finish', palette: Palette3D, textures: Textures, ledgerOn: boolean) {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const own = <T extends THREE.Material>(m: T) => (materials.push(m), m);
  const geo = (b: Parameters<typeof geometryOf>[0]) => {
    const g = geometryOf(b);
    geometries.push(g);
    return g;
  };

  const faceMats = new Map<Bucket, THREE.MeshLambertMaterial>();
  const sideMats = new Map<Bucket, THREE.MeshLambertMaterial>();
  const faceMeshes = new Map<THREE.Mesh, Bucket>();
  for (const b of BUCKETS) {
    const face = mesh.faces[b];
    if (face.indices.length) {
      const m = own(new THREE.MeshLambertMaterial({ side: THREE.FrontSide }));
      paintTile(m, b, look, palette, textures);
      faceMats.set(b, m);
      const obj = new THREE.Mesh(geo(face), m);
      obj.name = `tiles-${b}`;
      faceMeshes.set(obj, b);
      group.add(obj);
    }
    const side = mesh.sides[b];
    if (side.indices.length) {
      // Edges a shade darker, and drawn from both sides: their winding follows the piece outline.
      const m = own(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
      paintTile(m, b, look, palette, null, 0.8);
      sideMats.set(b, m);
      const obj = new THREE.Mesh(geo(side), m);
      obj.name = `edges-${b}`;
      group.add(obj);
    }
  }

  // The wall behind the tiles is what shows in the joints: the grout colour in Finish.
  let backingMat: THREE.MeshLambertMaterial | null = null;
  if (mesh.backing.indices.length) {
    backingMat = own(new THREE.MeshLambertMaterial({ color: look === 'finish' ? palette.grout : GROUT, side: THREE.FrontSide }));
    const obj = new THREE.Mesh(geo(mesh.backing), backingMat);
    obj.name = 'backing';
    group.add(obj);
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
    const mat =
      f.role === 'niche'
        ? new THREE.MeshLambertMaterial({ color: NICHE, side: THREE.DoubleSide })
        : f.role === 'jamb'
          ? new THREE.MeshLambertMaterial({ color: GROUT, side: THREE.DoubleSide })
        : f.role === 'plate'
          ? new THREE.MeshStandardMaterial({ color: PLATE, metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide })
          : new THREE.MeshLambertMaterial({ color: PANE, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    const obj = new THREE.Mesh(geo(f.solid), own(mat));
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

  return {
    group,
    faceMeshes,
    setLook(l: 'cuts' | 'finish', pal: Palette3D) {
      for (const [b, mat] of faceMats) paintTile(mat, b, l, pal, textures);
      for (const [b, mat] of sideMats) paintTile(mat, b, l, pal, null, 0.8);
      if (backingMat) {
        if (l === 'finish') backingMat.color.set(pal.grout);
        else backingMat.color.setHex(GROUT);
      }
    },
    setLedger(on: boolean) {
      ledger.visible = on;
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      group.clear();
    },
  };
}

// ─── Floor and labels (020 R5, AC-6.3) ───────────────────────────────────────

const PLAIN_FLOOR = 0x3a3833;

export interface FloorObject {
  group: THREE.Group;
  setLook: (look: 'cuts' | 'finish', palette: Palette3D) => void;
  dispose: () => void;
}

/**
 * The floor: a linked run's plan room with its own tiles, or a plain plane
 * under a free-standing run. Either way it is for orientation; its figures
 * belong to the floor's own card.
 */
export function buildFloorObject(
  floor: { faces: Record<Bucket, MeshBucket> } | null,
  plain: Solid | null,
  look: 'cuts' | 'finish',
  palette: Palette3D = DEFAULT_PALETTE
): FloorObject {
  const group = new THREE.Group();
  group.name = 'floor';
  const geometries: THREE.BufferGeometry[] = [];
  const mats = new Map<Bucket, THREE.MeshLambertMaterial>();
  const extra: THREE.Material[] = [];
  const textures = new Textures();
  if (floor) {
    for (const b of BUCKETS) {
      const f = floor.faces[b];
      if (!f.indices.length) continue;
      const g = geometryOf(f);
      geometries.push(g);
      const m = new THREE.MeshLambertMaterial();
      paintTile(m, b, look, palette, textures);
      mats.set(b, m);
      const obj = new THREE.Mesh(g, m);
      obj.name = `floor-${b}`;
      group.add(obj);
    }
  }
  if (plain && plain.indices.length) {
    const g = geometryOf(plain);
    geometries.push(g);
    const m = new THREE.MeshLambertMaterial({ color: PLAIN_FLOOR, side: THREE.DoubleSide });
    extra.push(m);
    const obj = new THREE.Mesh(g, m);
    obj.name = 'floor-plain';
    group.add(obj);
  }
  return {
    group,
    setLook(l, pal) {
      for (const [b, mat] of mats) paintTile(mat, b, l, pal, textures);
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      extra.forEach((m) => m.dispose());
      textures.dispose();
      group.clear();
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
