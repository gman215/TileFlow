/// <reference types="vite/client" />
/**
 * 020 — the open wall run folded into 3D. Loaded lazily (its own chunk, with
 * three.js) the first time the wall view is switched to 3D (AC-1.3, 9.2).
 *
 * A view of the run's existing layout: the engine folds it (`foldRun`) and
 * turns it into triangles (`runMeshData`); this component owns the renderer,
 * the camera and the controls, and nothing else.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RunLayout, WallRun } from '@tileflow/geometry';
import { runSurfaces, foldRun, runMeshData, cameraPresets, floorMeshData, footprintSolid, toWorld, CAMERA_FOV } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { buildRunObject, buildFloorObject, buildLabels, type RunObject, type FloorObject } from './scene';

const BG = 0x1b1a18;

/** Dev-only handle for the browser checks: the renderer's counters and the scene. */
declare global {
  interface Window {
    __tileflow3d?: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; render: () => void } | null;
  }
}

export default function WallRun3D({ run, layout }: { run: WallRun; layout: RunLayout }) {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const mode = useTileFlowStore((s) => s.wall3d.mode);
  const ledgerOn = useTileFlowStore((s) => s.wall3d.ledger);
  const floorOn = useTileFlowStore((s) => s.wall3d.floor);
  const setWall3d = useTileFlowStore((s) => s.setWall3d);
  // A run linked to a plan room stands on that room's floor, with its tiles (R5).
  const roomId = run.panels.find((p) => p.source)?.source?.roomId ?? null;
  const roomLayout = useTileFlowStore((s) => (roomId ? s.roomLayouts[roomId] : undefined));
  const roomOrigin = useTileFlowStore((s) => (roomId ? s.roomOrigins[roomId] : undefined));

  const boxRef = useRef<HTMLDivElement>(null);
  const three = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    render: () => void;
    run?: RunObject;
    floor?: FloorObject;
    labels?: { group: THREE.Group; dispose: () => void };
    framed?: string;
  } | null>(null);

  // The engine's part: folded frames and triangles, only when the layout changes.
  // Built wall by wall, so each wall can be cut away whole (see `cutaway`).
  const built = useMemo(() => {
    const surfaces = runSurfaces(run);
    const frames = foldRun(run, surfaces, plan, derived);
    const walls = frames.map((frame) => ({
      frame,
      mesh: runMeshData(run, { ...layout, panels: layout.panels.filter((p) => p.panelId === frame.panelId) }, surfaces, [frame]),
    }));
    return { frames, walls, presets: cameraPresets(frames) };
  }, [run, layout, plan, derived]);

  // Renderer, camera, lights and controls: once per mount.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(BG);
    box.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('data-testid', 'wall-3d-canvas');

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444038, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(3000, 6000, 5000);
    scene.add(sun);

    // Millimetres: near 10 mm, far 100 m.
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 10, 100_000);
    const controls = new OrbitControls(camera, renderer.domElement);
    // Keep above the floor (AC-6.1).
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.screenSpacePanning = true;

    // On demand only (AC-6.4): a camera move or a new layout, never a loop.
    const render = () => {
      const t = three.current;
      if (t?.run) {
        t.run.cutaway(camera);
        // A wall's label goes with it (labels are built in wall order).
        const walls = t.run.group.children;
        t.labels?.group.children.forEach((l, i) => (l.visible = walls[i]?.visible ?? true));
      }
      renderer.render(scene, camera);
    };
    controls.addEventListener('change', render);

    const resize = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    three.current = { renderer, scene, camera, controls, render };
    if (import.meta.env.DEV) window.__tileflow3d = three.current;
    resize();

    return () => {
      // Free the GPU when the view closes (AC-9.3).
      ro.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      three.current?.run?.dispose();
      three.current?.floor?.dispose();
      three.current?.labels?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      three.current = null;
      if (import.meta.env.DEV) window.__tileflow3d = null;
    };
  }, []);

  // The run itself: rebuilt when the engine's triangles change.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.run?.group.removeFromParent();
    t.run?.dispose();
    const obj = buildRunObject(built.walls, useTileFlowStore.getState().wall3d.mode, useTileFlowStore.getState().wall3d.ledger);
    t.scene.add(obj.group);
    t.run = obj;
    // Frame the run on first show, or when it becomes a different run; an
    // edit keeps the camera where the user put it.
    if (t.framed !== run.id) {
      const front = built.presets[0];
      if (front) {
        t.camera.position.set(front.position.x, front.position.y, front.position.z);
        t.controls.target.set(front.target.x, front.target.y, front.target.z);
        t.controls.update();
      }
      t.framed = run.id;
    }
    t.render();
  }, [built, run.id]);

  // The floor: the linked room's tiles, else a plain plane under the run.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.floor?.group.removeFromParent();
    t.floor?.dispose();
    const tiled = roomLayout && roomOrigin ? floorMeshData(roomLayout, roomOrigin) : null;
    const obj = buildFloorObject(tiled, tiled ? null : footprintSolid(built.frames), useTileFlowStore.getState().wall3d.mode);
    obj.group.visible = useTileFlowStore.getState().wall3d.floor;
    t.scene.add(obj.group);
    t.floor = obj;
    // Wall labels ride with the frames.
    t.labels?.group.removeFromParent();
    t.labels?.dispose();
    const labels = buildLabels(built.frames.map((f, i) => ({ text: `Wall ${i + 1}`, at: toWorld(f, f.width / 2, 0) })));
    t.scene.add(labels.group);
    t.labels = labels;
    t.render();
  }, [built, roomLayout, roomOrigin]);

  // Cuts / Finish, the ledger and the floor change in place — no rebuild.
  useEffect(() => {
    const t = three.current;
    if (!t?.run) return;
    t.run.setMode(mode);
    t.run.setLedger(ledgerOn);
    t.floor?.setMode(mode);
    if (t.floor) t.floor.group.visible = floorOn;
    t.render();
  }, [mode, ledgerOn, floorOn]);

  const chip = (on: boolean) =>
    `rounded-full px-2.5 py-0.5 text-[11px] ${on ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10'}`;
  return (
    <div ref={boxRef} className="absolute inset-0" data-testid="wall-3d">
      {/* 020 AC-3.2, 3.4, 5.3 — what the view shows */}
      <div className="absolute left-3 top-2 z-10 flex items-center gap-1 rounded-full bg-[rgba(36,35,33,.86)] p-1" data-testid="wall-3d-toggles">
        <button className={chip(mode === 'cuts')} onClick={() => setWall3d({ mode: 'cuts' })} title="Full and cut tiles in the flat view's colours">
          Cuts
        </button>
        <button className={chip(mode === 'finish')} onClick={() => setWall3d({ mode: 'finish' })} title="One tile colour, as the wall will look">
          Finish
        </button>
        <span className="mx-1 h-4 w-px bg-white/15" />
        <button className={chip(floorOn)} onClick={() => setWall3d({ floor: !floorOn })} aria-pressed={floorOn}>
          Floor
        </button>
        <button className={chip(ledgerOn)} onClick={() => setWall3d({ ledger: !ledgerOn })} aria-pressed={ledgerOn} title="The ledger line, when a start height is set">
          Ledger
        </button>
      </div>
    </div>
  );
}
