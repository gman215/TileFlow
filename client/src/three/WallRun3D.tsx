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
import { runSurfaces, foldRun, runMeshData, cameraPresets, CAMERA_FOV } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { buildRunObject, type RunObject } from './scene';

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

  const boxRef = useRef<HTMLDivElement>(null);
  const three = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    render: () => void;
    run?: RunObject;
    framed?: string;
  } | null>(null);

  // The engine's part: folded frames and triangles, only when the layout changes.
  const built = useMemo(() => {
    const surfaces = runSurfaces(run);
    const frames = foldRun(run, surfaces, plan, derived);
    return { frames, mesh: runMeshData(run, layout, surfaces, frames), presets: cameraPresets(frames) };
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
    const render = () => renderer.render(scene, camera);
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
    const obj = buildRunObject(built.mesh, useTileFlowStore.getState().wall3d.mode, useTileFlowStore.getState().wall3d.ledger);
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

  // Cuts / Finish and the ledger repaint in place.
  useEffect(() => {
    const t = three.current;
    if (!t?.run) return;
    t.run.setMode(mode);
    t.run.setLedger(ledgerOn);
    t.render();
  }, [mode, ledgerOn]);

  return <div ref={boxRef} className="absolute inset-0" data-testid="wall-3d" />;
}
