/**
 * 020 AC-8.2 — a small 3D picture of a run for its set-out sheet page, drawn
 * off-screen from Front and returned as a PNG data URL. Lives in the lazy 3D
 * chunk; the sheet imports it only when WebGL is there.
 */
import * as THREE from 'three';
import type { DerivedFloors, LayoutResult, Plan, Room, RoomTileSettings, RunLayout, TileConfig, Vec2, WallRun } from '@tileflow/geometry';
import { runSurfaces, foldRun, runMeshData, cameraPresets, flatSolid, footprintSolid, openingDirection, planFloorScene, singleRoomScene, DEFAULT_FLOOR_OPTIONS, CAMERA_FOV } from '@tileflow/geometry';
import { buildRunObject, buildFloorObject, buildRunFloor, buildRoomObject, buildSolidObject, DEFAULT_PALETTE, WALL_PAINT, type NichePalettes, type RegionPalettes, type Palette3D } from './scene';
import { runBase, sheenOf } from '../utils/prefs3d';
import { finishKey } from '../utils/finish';
import { createRenderer, Stage } from './look';

export function renderThumbnail(
  run: WallRun,
  layout: RunLayout,
  plan: Plan | null,
  derived: DerivedFloors | null,
  floor: { layout: LayoutResult; origin: Vec2 } | null,
  size = { width: 900, height: 600 },
  /** 019 AC-4.1 — drawn in the sheet's look: Cuts, or Finish with the run's and the floor's palettes */
  look: { mode: 'cuts' | 'finish'; wall: Palette3D; floor: Palette3D; niches?: NichePalettes; regions?: RegionPalettes } = { mode: 'cuts', wall: DEFAULT_PALETTE, floor: DEFAULT_PALETTE }
): string | null {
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
    // 024 — the same light and materials as the 3D view, in the sheet's look.
    const stage = new Stage(renderer, scene);
    stage.setLook(look.mode);
    // A sheet or a proposal prints on white.
    renderer.setClearColor(0xffffff);

    const surfaces = runSurfaces(run);
    const frames = foldRun(run, surfaces, plan, derived);
    const walls = frames.map((frame) => ({
      frame,
      mesh: runMeshData(run, { ...layout, panels: layout.panels.filter((p) => p.panelId === frame.panelId) }, surfaces, [frame]),
    }));
    // The sheet's look (cut colours unless it prints the finish); the ledger is printed beside it.
    // 024 — as the 3D view draws it: on its tub or counter, glazed or honed, the room round it.
    const opts = { sheen: sheenOf(finishKey(run.tileConfig, 'wall'), 'wall'), quality: 'nice' as const };
    const obj = buildRunObject(walls, look.mode, look.wall, false, { env: stage.env, opts, niches: look.niches });
    const room = buildRoomObject(frames, runBase(run.id));
    obj.group.position.y = room.lift;
    room.setLook(look.mode);
    scene.add(obj.group, room.group);
    const roomId = run.panels.find((p) => p.source)?.source?.roomId;
    const outline = roomId ? derived?.rooms.get(roomId)?.tileBoundary : undefined;
    const g = DEFAULT_FLOOR_OPTIONS.tileThickness - DEFAULT_FLOOR_OPTIONS.groutRecess;
    const fl = buildRunFloor(
      floor,
      footprintSolid(frames),
      look.mode,
      look.floor,
      { ...opts, sheen: 'matte' },
      floor && outline ? flatSolid([outline], g) : null,
      look.regions
    );
    scene.add(fl.group);
    const o = openingDirection(frames);
    stage.aim(new THREE.Box3().setFromObject(obj.group).expandByObject(room.group), new THREE.Vector3(o.x, 0, o.z));

    const front = cameraPresets(frames)[0];
    if (front) {
      front.position.y += room.lift;
      front.target.y += room.lift;
    }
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
    room.dispose();
    stage.dispose();
    return url;
  } catch {
    return null;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

/** Which floor a proposal picture shows: a plan room, or the single room. */
export type FloorPictureInput =
  | { kind: 'plan'; plan: Plan; derived: DerivedFloors; roomLayouts: Record<string, LayoutResult>; roomOrigins: Record<string, Vec2>; roomId: string }
  | { kind: 'room'; room: Room; layout: LayoutResult; tileConfig: TileConfig; settings: Omit<RoomTileSettings, 'tileConfig'> };

/**
 * 024 AC-7.3 — one floor room in 3D for a proposal: Finish, the Corner view
 * (the whole floor standing in its walls), on white, off-screen. The same
 * scene the floor view builds; null when it cannot be drawn.
 */
export function renderFloorThumbnail(input: FloorPictureInput, palette: Palette3D, size = { width: 900, height: 600 }, /** 017 — the border's, rug's and frame's own looks, by region */ regions: Record<string, Palette3D> = {}): string | null {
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
    const fs =
      input.kind === 'plan'
        ? planFloorScene(input.plan, input.derived, input.roomLayouts, input.roomOrigins, [input.roomId])
        : singleRoomScene(input.room, input.layout, input.tileConfig, input.settings);
    const r0 = fs.rooms[0];
    if (!r0) return null;
    const scene = new THREE.Scene();
    const stage = new Stage(renderer, scene);
    stage.setLook('finish');
    renderer.setClearColor(0xffffff);
    const fl = buildFloorObject(r0.tiles, null, 'finish', palette, { sheen: palette.sheen ?? 'matte', quality: 'nice' }, r0.grout);
    const bands = fs.rooms.slice(1).map((r) => {
      const p = regions[r.key.split(':').pop() ?? ''] ?? palette;
      return buildFloorObject(r.tiles, null, 'finish', p, { sheen: p.sheen ?? 'matte', quality: 'nice' }, r.grout);
    });
    const solids = [
      buildSolidObject(fs.shell, WALL_PAINT, WALL_PAINT, 'floor-walls'),
      buildSolidObject(fs.blocks, 0xdcd7ce, 0xdcd7ce, 'cutout-blocks', 0.6),
    ];
    solids.forEach((x) => (x.setLook('finish'), scene.add(x.mesh)));
    scene.add(fl.group, ...bands.map((x) => x.group));
    const view = fs.presets.find((p) => p.id === 'corner') ?? fs.presets[0];
    const box = new THREE.Box3().setFromObject(fl.group).expandByObject(solids[0].mesh);
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    stage.aim(box, new THREE.Vector3(view.position.x - view.target.x, 0, view.position.z - view.target.z).normalize());
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, size.width / size.height, Math.min(100, Math.max(10, radius / 100)), Math.max(50_000, radius * 30));
    camera.position.set(view.position.x, view.position.y, view.position.z);
    camera.lookAt(view.target.x, view.target.y, view.target.z);
    renderer.render(scene, camera);
    const url = canvas.toDataURL('image/png');
    fl.dispose();
    bands.forEach((x) => x.dispose());
    solids.forEach((x) => x.dispose());
    stage.dispose();
    return url;
  } catch {
    return null;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
