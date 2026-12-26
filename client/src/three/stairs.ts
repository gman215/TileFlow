/** 042 — a flight of stairs as three.js objects, for its 3D view and for a proposal's picture. */
import * as THREE from 'three';
import { CAMERA_FOV, stairCamera, stairScene, STAIR_VIEWS, type StairFlight, type StairLayout, type StairScene } from '@tileflow/geometry';
import { buildFloorObject, buildSolidObject, type Palette3D } from './scene';
import { createRenderer, Stage, type FinishOpts, type Look } from './look';

export type StairPalettes = { tread: Palette3D; riser: Palette3D };

export interface StairObject {
  scene: StairScene;
  group: THREE.Group;
  setLook: (look: Look, pal: StairPalettes, opts: FinishOpts) => void;
  dispose: () => void;
}

export function buildStairObject(f: StairFlight, l: StairLayout, look: Look, pal: StairPalettes, opts: FinishOpts): StairObject {
  const scene = stairScene(f, l);
  const group = new THREE.Group();
  const parts = scene.parts.map((p) => ({ kind: p.kind, obj: buildFloorObject(p.tiles, null, look, pal[p.kind], opts, p.grout) }));
  parts.forEach(({ kind, obj }) => {
    obj.group.name = `stair-${kind}s`;
    group.add(obj.group);
  });
  // The trim is metal grey; a finished tile edge is the tile's own colour, a little darker.
  const edge = f.edge === 'trim' ? '#A3A3A0' : `#${new THREE.Color(pal.tread.light.color).multiplyScalar(0.86).getHexString()}`;
  const solids = [
    buildSolidObject(scene.body, 0x4a4843, 0xe3ddd2, 'stair-body', 0.9),
    buildSolidObject(scene.noses, 0x34d399, edge, 'stair-noses', 0.4),
    buildSolidObject(scene.floors, 0x2a2926, 0xcfc9bf, 'stair-floors', 0.95),
  ];
  solids.forEach((s) => group.add(s.mesh));
  const setLook = (k: Look, p: StairPalettes, o: FinishOpts) => {
    parts.forEach(({ kind, obj }) => obj.setLook(k, p[kind], o));
    solids.forEach((s) => s.setLook(k));
  };
  setLook(look, pal, opts);
  return {
    scene,
    group,
    setLook,
    dispose() {
      parts.forEach(({ obj }) => obj.dispose());
      solids.forEach((s) => s.dispose());
      group.removeFromParent();
    },
  };
}

/** Light it from where it is looked at first. */
export const aimAtStairs = (stage: Stage, o: StairObject) => stage.aim(new THREE.Box3().setFromObject(o.group), new THREE.Vector3(-0.75, 0, 1).normalize());

/** A proposal's picture of a flight: Finish, from the corner, on white; null when it cannot be drawn. */
export function renderStairThumbnail(f: StairFlight, l: StairLayout, pal: StairPalettes, size = { width: 900, height: 600 }): string | null {
  const canvas = document.createElement('canvas');
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = createRenderer({ canvas, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(size.width, size.height, false);
    const scene = new THREE.Scene();
    const stage = new Stage(renderer, scene);
    stage.setLook('finish');
    renderer.setClearColor(0xffffff);
    const o = buildStairObject(f, l, 'finish', pal, { sheen: 'matte', quality: 'nice' });
    scene.add(o.group);
    aimAtStairs(stage, o);
    const cam = stairCamera(o.scene.bounds, STAIR_VIEWS[0].from, CAMERA_FOV, size.width / size.height);
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, size.width / size.height, 20, 100_000);
    camera.position.set(cam.position.x, cam.position.y, cam.position.z);
    camera.lookAt(cam.target.x, cam.target.y, cam.target.z);
    renderer.render(scene, camera);
    const url = canvas.toDataURL('image/png');
    o.dispose();
    stage.dispose();
    return url;
  } catch {
    return null;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
