/**
 * 020 — the run's triangle data (geometry package, `runMeshData`) as three.js
 * objects. Everything numeric was decided by the engine; this file only picks
 * materials and copies arrays into buffers.
 */
import * as THREE from 'three';
import type { Bucket, MeshBucket, RunMesh, Solid } from '@tileflow/geometry';
import { BUCKETS } from '@tileflow/geometry';

// The flat view's palette (TileCanvas / WallRunView), so the two views match.
export const CUT_COLOURS: Record<Bucket, number> = {
  full: 0x8fb3d9,
  cut: 0xe0a074,
  'full-dark': 0x4e7299,
  'cut-dark': 0xb0703f,
};
// Finish: one tile colour (two for a checkerboard), as the wall will look.
export const FINISH_COLOURS: Record<Bucket, number> = {
  full: 0xf2efe9,
  cut: 0xf2efe9,
  'full-dark': 0x5f6368,
  'cut-dark': 0x5f6368,
};
const GROUT = 0x8a8680;
const NICHE = 0x6b665e;
const PANE = 0xcfe6ff;
const PLATE = 0xc9ccd1;
const REFUSED = 0xf87171;
const LEDGER = 0x34d399;

export interface RunObject {
  group: THREE.Group;
  /** The tile face meshes, for picking (R7): mesh → bucket */
  faceMeshes: Map<THREE.Mesh, Bucket>;
  /** Repaint the tiles for Cuts or Finish without rebuilding */
  setMode: (mode: 'cuts' | 'finish') => void;
  setLedger: (on: boolean) => void;
  dispose: () => void;
}

function geometryOf(b: Pick<MeshBucket, 'positions' | 'indices'> | Solid): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
  g.setIndex(new THREE.BufferAttribute(b.indices, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * The run as one group. Tiles and the backing cull back faces: seen from
 * behind, a wall is cut away (a dollhouse view), so a camera outside the room
 * still sees the walls facing it.
 */
export function buildRunObject(mesh: RunMesh, mode: 'cuts' | 'finish', ledgerOn: boolean): RunObject {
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
  const palette = mode === 'cuts' ? CUT_COLOURS : FINISH_COLOURS;
  for (const b of BUCKETS) {
    const face = mesh.faces[b];
    if (face.indices.length) {
      const m = own(new THREE.MeshLambertMaterial({ color: palette[b], side: THREE.FrontSide }));
      faceMats.set(b, m);
      const obj = new THREE.Mesh(geo(face), m);
      obj.name = `tiles-${b}`;
      faceMeshes.set(obj, b);
      group.add(obj);
    }
    const side = mesh.sides[b];
    if (side.indices.length) {
      // Edges a shade darker, and drawn from both sides: their winding follows the piece outline.
      const m = own(new THREE.MeshLambertMaterial({ color: new THREE.Color(palette[b]).multiplyScalar(0.8), side: THREE.DoubleSide }));
      sideMats.set(b, m);
      const obj = new THREE.Mesh(geo(side), m);
      obj.name = `edges-${b}`;
      group.add(obj);
    }
  }

  if (mesh.backing.indices.length) {
    const obj = new THREE.Mesh(geo(mesh.backing), own(new THREE.MeshLambertMaterial({ color: GROUT, side: THREE.FrontSide })));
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
    setMode(m) {
      const pal = m === 'cuts' ? CUT_COLOURS : FINISH_COLOURS;
      for (const [b, mat] of faceMats) mat.color.setHex(pal[b]);
      for (const [b, mat] of sideMats) mat.color.setHex(pal[b]).multiplyScalar(0.8);
    },
    setLedger(on) {
      ledger.visible = on;
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      group.clear();
    },
  };
}
