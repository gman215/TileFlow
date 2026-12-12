/**
 * 020 AC-8.2 — a small 3D picture of a run for its set-out sheet page, drawn
 * off-screen from Front and returned as a PNG data URL. Lives in the lazy 3D
 * chunk; the sheet imports it only when WebGL is there.
 */
import * as THREE from 'three';
import type { DerivedFloors, LayoutResult, Plan, RunLayout, Vec2, WallRun } from '@tileflow/geometry';
import { runSurfaces, foldRun, runMeshData, cameraPresets, floorMeshData, footprintSolid, CAMERA_FOV } from '@tileflow/geometry';
import { buildRunObject, buildFloorObject, DEFAULT_PALETTE, type Palette3D } from './scene';

export function renderThumbnail(
  run: WallRun,
  layout: RunLayout,
  plan: Plan | null,
  derived: DerivedFloors | null,
  floor: { layout: LayoutResult; origin: Vec2 } | null,
  size = { width: 900, height: 600 },
  /** 019 AC-4.1 — drawn in the sheet's look: Cuts, or Finish with the run's and the floor's palettes */
  look: { mode: 'cuts' | 'finish'; wall: Palette3D; floor: Palette3D } = { mode: 'cuts', wall: DEFAULT_PALETTE, floor: DEFAULT_PALETTE }
): string | null {
  const canvas = document.createElement('canvas');
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(size.width, size.height, false);
    renderer.setClearColor(0xffffff);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444038, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(3000, 6000, 5000);
    scene.add(sun);

    const surfaces = runSurfaces(run);
    const frames = foldRun(run, surfaces, plan, derived);
    const walls = frames.map((frame) => ({
      frame,
      mesh: runMeshData(run, { ...layout, panels: layout.panels.filter((p) => p.panelId === frame.panelId) }, surfaces, [frame]),
    }));
    // The sheet's look (cut colours unless it prints the finish); the ledger is printed beside it.
    const obj = buildRunObject(walls, look.mode, look.wall, false);
    scene.add(obj.group);
    const fl = buildFloorObject(floor ? floorMeshData(floor.layout, floor.origin) : null, floor ? null : footprintSolid(frames), look.mode, look.floor);
    scene.add(fl.group);

    const front = cameraPresets(frames)[0];
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, size.width / size.height, 10, 100_000);
    if (front) {
      camera.position.set(front.position.x, front.position.y, front.position.z);
      camera.lookAt(front.target.x, front.target.y, front.target.z);
    }
    obj.cutaway(camera);
    renderer.render(scene, camera);
    const url = canvas.toDataURL('image/png');
    obj.dispose();
    fl.dispose();
    return url;
  } catch {
    return null;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
