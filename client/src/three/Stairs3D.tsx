/// <reference types="vite/client" />
/**
 * 042 — the open flight in 3D: the faces as laid, on every step. Lazy, in the
 * 3D chunk. A view only: letters and sizes are in the flat view and the cut list.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA_FOV, stairCamera, STAIR_VIEWS, type StairFlight, type StairLayout } from '@tileflow/geometry';
import { useStairLooks } from '../components/Stairs/looks';
import { useTextureImages } from '../hooks/useTextureImages';
import { useTileFlowStore } from '../store/tileFlowStore';
import type { ResolvedFinish } from '../utils/finish';
import { driveControls } from './controls';
import { createRenderer, download, QUALITY, saveView, Stage, type FinishOpts } from './look';
import { useQuality } from './quality';
import QualityPicker from './QualityPicker';
import { DEFAULT_PALETTE, type Palette3D } from './scene';
import { aimAtStairs, buildStairObject, type StairObject, type StairPalettes } from './stairs';

export default function Stairs3D({ f, l }: { f: StairFlight; l: StairLayout }) {
  const mode = useTileFlowStore((s) => s.look);
  const looks = useStairLooks(f, true);
  const images = useTextureImages([looks.tread, looks.riser].flatMap((x) => (x ? [x.light.image, x.dark.image] : [])));
  const palettes = useMemo<StairPalettes>(() => {
    const of = (x: ResolvedFinish | null): Palette3D => {
      const one = (s: ResolvedFinish['light']) => ({ color: s.color, image: s.image ? images.get(s.image) : undefined });
      return x ? { light: one(x.light), dark: one(x.dark), grout: x.grout, sheen: 'matte' } : DEFAULT_PALETTE;
    };
    return { tread: of(looks.tread), riser: of(looks.riser) };
  }, [looks, images]);
  const q = useQuality();
  const opts = useMemo<FinishOpts>(() => ({ sheen: 'matte', quality: q.quality }), [q.quality]);
  const live = useRef({ mode, palettes, opts });
  live.current = { mode, palettes, opts };

  const boxRef = useRef<HTMLDivElement>(null);
  const three = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; stage: Stage; render: () => void; flight?: StairObject; framed?: string } | null>(null);

  function goTo(v = STAIR_VIEWS[0]) {
    const t = three.current;
    if (!t?.flight) return;
    const c = stairCamera(t.flight.scene.bounds, v.from, CAMERA_FOV, t.camera.aspect);
    t.camera.position.set(c.position.x, c.position.y, c.position.z);
    t.controls.target.set(c.target.x, c.target.y, c.target.z);
    t.controls.update();
    t.render();
  }

  // Renderer, camera, light and controls: once per mount.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const renderer = createRenderer();
    q.detect(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[q.quality].pixelRatio));
    renderer.domElement.setAttribute('data-testid', 'stairs-3d-canvas');
    box.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const stage = new Stage(renderer, scene);
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 20, 100_000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    const render = () => renderer.render(scene, camera);
    controls.addEventListener('change', render);
    const drive = driveControls(controls, { onDoubleTap: () => goTo(), onFrame: q.onFrame });
    const onDouble = () => goTo();
    renderer.domElement.addEventListener('dblclick', onDouble);
    three.current = { renderer, scene, camera, controls, stage, render };
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = box;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      const first = camera.aspect === 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (first) goTo();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    resize();
    return () => {
      drive.dispose();
      ro.disconnect();
      renderer.domElement.removeEventListener('dblclick', onDouble);
      controls.removeEventListener('change', render);
      controls.dispose();
      three.current?.flight?.dispose();
      stage.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      three.current = null;
    };
  }, []);

  // The flight, built again when it changes; the camera stays unless its size did.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.flight?.dispose();
    const now = live.current;
    t.flight = buildStairObject(f, l, now.mode, now.palettes, now.opts);
    t.scene.add(t.flight.group);
    t.stage.setLook(now.mode);
    aimAtStairs(t.stage, t.flight);
    const { max, min } = t.flight.scene.bounds;
    const size = [f.id, max.x, max.y, min.z].map((v) => (typeof v === 'number' ? Math.round(v / 100) : v)).join();
    if (t.framed !== size) {
      goTo();
      t.framed = size;
    }
    t.render();
  }, [f, l]);
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.stage.setLook(mode);
    t.flight?.setLook(mode, palettes, opts);
    t.render();
  }, [mode, palettes, opts]);
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[q.quality].pixelRatio));
    t.stage.setQuality(q.quality);
    t.render();
  }, [q.quality]);

  const save = () => {
    const t = three.current;
    if (t) download(saveView(t.renderer, t.render, live.current.mode), `${useTileFlowStore.getState().projectName || 'stairs'}-stairs`);
  };
  const button = 'rounded-full px-2.5 py-0.5 text-[11px] text-white/85 hover:bg-white/10 coarse:min-h-12 coarse:px-3.5';
  return (
    <div ref={boxRef} className="absolute inset-0" data-testid="stairs-3d">
      <div className="pointer-events-none absolute inset-x-3 top-2 z-10 flex justify-end">
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1 rounded-2xl bg-[rgba(36,35,33,.86)] p-1" role="group" aria-label="Camera">
          <button onClick={save} className={`${button} hidden sm:block`} title="Download this view as a PNG">
            Save image
          </button>
          <span className="hidden sm:inline">
            <QualityPicker q={q} testId="stairs-3d-quality" />
          </span>
          {STAIR_VIEWS.map((v) => (
            <button key={v.id} onClick={() => goTo(v)} className={button}>
              {v.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
