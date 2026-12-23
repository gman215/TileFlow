/// <reference types="vite/client" />
/**
 * 020 — the open wall run folded into 3D. Loaded lazily (its own chunk, with
 * three.js) the first time the wall view is switched to 3D (AC-1.3, 9.2).
 *
 * A view of the run's existing layout: the engine folds it (`foldRun`) and
 * turns it into triangles (`runMeshData`); this component owns the renderer,
 * the camera and the controls, and nothing else.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RunLayout, WallRun } from '@tileflow/geometry';
import { runSurfaces, foldRun, runMeshData, cameraPresets, flatSolid, footprintSolid, toWorld, openingDirection, DEFAULT_FLOOR_OPTIONS, BASE_HEIGHT, CAMERA_FOV } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { useGuideStore } from '../store/guideStore';
import { buildRunObject, buildRunFloor, buildLabels, buildRoomObject, type RunObject, type RoomObject, type Palette3D } from './scene';
import { runBase, setRunBase, sheenOf, setSheen, type RunBase, type Sheen } from '../utils/prefs3d';
import { createRenderer, download, QUALITY, saveView, Stage, type FinishOpts } from './look';
import { driveControls } from './controls';
import { useQuality } from './quality';
import QualityPicker from './QualityPicker';
import { finishKey, nicheLooks, regionLooks, resolveFinish, type ResolvedFinish } from '../utils/finish';
import { useTextureImages } from '../hooks/useTextureImages';
import { settingsOf } from '../store/planHelpers';
import { describeHit, highlightMesh, labelIndex, type TileHit } from './interact';
import { buildRunCutList } from '../components/Controls/RunStatsPanel';
import type { CameraPreset } from '@tileflow/geometry';

/** Dev-only handle for the browser checks: the renderer's counters and the scene. */
declare global {
  interface Window {
    __tileflow3d?: {
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      render: () => void;
      hover?: TileHit | null;
      highlighted?: number;
      /** 024 — frames drawn, for the render-on-demand check */
      frames?: number;
    } | null;
  }
}

export default function WallRun3D({ run, layout }: { run: WallRun; layout: RunLayout }) {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const mode = useTileFlowStore((s) => s.look);
  const setLook = useTileFlowStore((s) => s.setLook);
  const ledgerOn = useTileFlowStore((s) => s.wall3d.ledger);
  const floorOn = useTileFlowStore((s) => s.wall3d.floor);
  const setWall3d = useTileFlowStore((s) => s.setWall3d);
  // A run linked to a plan room stands on that room's floor, with its tiles (R5).
  const roomId = run.panels.find((p) => p.source)?.source?.roomId ?? null;
  const roomLayout = useTileFlowStore((s) => (roomId ? s.roomLayouts[roomId] : undefined));
  const roomOrigin = useTileFlowStore((s) => (roomId ? s.roomOrigins[roomId] : undefined));
  const system = useTileFlowStore((s) => s.system);
  // 019 — the run's own (wall) look, and the floor's: the room's product on a floor.
  const finishes = useTileFlowStore((s) => s.finishes);
  const looks = useMemo(() => {
    const room = roomId && plan ? plan.rooms.find((r) => r.id === roomId) : undefined;
    return {
      wall: resolveFinish(finishes, finishKey(run.tileConfig, 'wall')),
      floor: room && plan ? resolveFinish(finishes, finishKey(settingsOf(plan, room).tileConfig, 'floor')) : null,
      niches: nicheLooks(layout, finishes),
      regions: regionLooks(roomLayout, finishes),
    };
  }, [finishes, run.tileConfig, roomId, plan, layout, roomLayout]);
  const images = useTextureImages([looks.wall.light.image, looks.wall.dark.image, looks.floor?.light.image, looks.floor?.dark.image, ...[...looks.niches.values(), ...looks.regions.values()].flatMap((l) => [l.light.image, l.dark.image])]);
  const palettes = useMemo(() => {
    const pal = (f: ResolvedFinish): Palette3D => ({
      light: { color: f.light.color, image: f.light.image ? images.get(f.light.image) : undefined },
      dark: { color: f.dark.color, image: f.dark.image ? images.get(f.dark.image) : undefined },
      grout: f.grout,
    });
    const wall = pal(looks.wall);
    return { wall, floor: looks.floor ? pal(looks.floor) : wall, niches: new Map([...looks.niches].map(([k, l]) => [k, pal(l)])), regions: new Map([...looks.regions].map(([k, l]) => [k, pal(l)])) };
  }, [looks, images]);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  // 028 R3 — a clicked piece whose wall row is not on screen: what it is, and a way there.
  const [card, setCard] = useState<{ x: number; y: number; text: string; wall: number } | null>(null);
  // 024 — what the run stands on, and gloss or matte: per browser (D9).
  const [base, setBaseState] = useState<RunBase>(() => runBase(run.id));
  useEffect(() => setBaseState(runBase(run.id)), [run.id]);
  const setBase = (b: RunBase) => {
    setRunBase(run.id, b);
    setBaseState(b);
  };
  const wallKey = finishKey(run.tileConfig, 'wall');
  const [sheen, setSheenState] = useState<Sheen>(() => sheenOf(wallKey, 'wall'));
  useEffect(() => setSheenState(sheenOf(wallKey, 'wall')), [wallKey]);
  const chooseSheen = (v: Sheen) => {
    setSheen(wallKey, v);
    setSheenState(v);
  };
  const derivedRoom = useTileFlowStore((s) => (roomId ? s.derived?.rooms.get(roomId) : undefined));

  const boxRef = useRef<HTMLDivElement>(null);
  const three = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    render: () => void;
    stage: Stage;
    run?: RunObject;
    floor?: ReturnType<typeof buildRunFloor>;
    room?: RoomObject;
    labels?: { group: THREE.Group; dispose: () => void };
    framed?: string;
    highlight?: { label: string; mesh: THREE.Mesh };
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

  // 014's cut list for this run: the letters the tip and the highlight use (R7).
  const cuts = useMemo(() => buildRunCutList(layout, run, system), [layout, run, system]);
  const labels = useMemo(() => labelIndex(cuts), [cuts]);
  // Latest values for the canvas listeners, which are bound once.
  // 024 — gloss or matte, Fast or Nice (T5/T8 make these choosable).
  // 024 R6 — Fast / Nice (Auto by device, and down a step if the view gets slow).
  const q = useQuality();
  const finishOpts = useMemo<FinishOpts>(() => ({ sheen, quality: q.quality }), [sheen, q.quality]);
  // A run on a tub or a counter is lifted whole; its presets with it.
  const lift = BASE_HEIGHT[base];
  const presets = useMemo(
    () => built.presets.map((p) => ({ ...p, position: { ...p.position, y: p.position.y + lift }, target: { ...p.target, y: p.target.y + lift } })),
    [built, lift]
  );
  const live = useRef({ built, presets, cuts, labels, layout, run, system, mode, palettes, finishOpts, lift });
  live.current = { built, presets, cuts, labels, layout, run, system, mode, palettes, finishOpts, lift };

  // 028 AC-3.3 — the card goes on Esc and after a while.
  useEffect(() => {
    if (!card) return;
    const t = window.setTimeout(() => setCard(null), 8000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCard(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [card]);

  /** Put the camera on a preset (AC-6.2). */
  function goTo(id: CameraPreset['id']) {
    const t = three.current;
    const p = live.current.presets.find((q) => q.id === id);
    if (!t || !p) return;
    t.camera.position.set(p.position.x, p.position.y, p.position.z);
    t.controls.target.set(p.target.x, p.target.y, p.target.z);
    t.controls.update();
    t.render();
  }

  /**
   * AC-8.1, 024 AC-7.1 — the view as a PNG: Finish at 3× (≤ 4096 px), Cuts at
   * 2×, without the same-cut highlight; the tip is HTML and never in it.
   */
  function saveImage() {
    const t = three.current;
    if (!t) return;
    const url = saveView(t.renderer, t.render, live.current.mode, [t.highlight?.mesh]);
    download(url, live.current.run.name || 'walls');
  }

  // Keys 1–9 face that wall, 0 is Front — not while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || !/^[0-9]$/.test(e.key)) return;
      const n = Number(e.key);
      if (n === 0) goTo('front');
      else if (n <= live.current.run.panels.length) goTo(`wall-${n}`);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Renderer, camera, lights and controls: once per mount.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const renderer = createRenderer();
    q.detect(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[q.quality].pixelRatio));
    box.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('data-testid', 'wall-3d-canvas');

    const scene = new THREE.Scene();
    // 024 — the light rig and environment, per look (Cuts as 020, Finish lit like a room).
    const stage = new Stage(renderer, scene);
    stage.setLook(useTileFlowStore.getState().look);

    // Millimetres: near 10 mm, far 100 m.
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 10, 100_000);
    const controls = new OrbitControls(camera, renderer.domElement);
    // Never look up from below: at most level (90°), so the eye is never
    // lower than the target — which is kept on or above the floor (AC-6.1).
    // Exactly 90°, not less: a square-on wall view is level, and a tighter
    // cap made the controls nudge the camera off the preset.
    controls.maxPolarAngle = Math.PI / 2;
    controls.screenSpacePanning = true;

    // On demand only (AC-6.4): a camera move or a new layout, never a loop.
    const render = () => {
      const t = three.current;
      // Panning never takes the view under the floor (AC-6.1): lift the target
      // and the eye together, so the angle of view is kept.
      if (controls.target.y < 0) {
        camera.position.y -= controls.target.y;
        controls.target.y = 0;
      }
      // …and the eye at least 100 mm up, not skimming the floor.
      if (camera.position.y < 100) {
        const lift = 100 - camera.position.y;
        camera.position.y += lift;
        controls.target.y += lift;
      }
      if (t?.run) {
        t.run.cutaway(camera);
        // A wall's label goes with it (labels are built in wall order); none in Finish (024 AC-3.4).
        const walls = t.run.group.children;
        const labelled = live.current.mode === 'cuts';
        t.labels?.group.children.forEach((l, i) => (l.visible = labelled && (walls[i]?.visible ?? true)));
      }
      renderer.render(scene, camera);
      if (import.meta.env.DEV && window.__tileflow3d) window.__tileflow3d.frames = (window.__tileflow3d.frames ?? 0) + 1;
    };
    controls.addEventListener('change', render);
    // 024 R5 — damping that stops when the camera settles; double tap = Front.
    const drive = driveControls(controls, { onDoubleTap: () => goTo('front'), onFrame: q.onFrame });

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
    three.current = { renderer, scene, camera, controls, render, stage };
    if (import.meta.env.DEV) window.__tileflow3d = three.current;
    resize();

    // ── R7: hover tips, the same-cut highlight, click → the wall's row ──
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pick = (e: PointerEvent | MouseEvent): TileHit | null => {
      const t = three.current;
      if (!t?.run) return null;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const visible = [...t.run.faceMeshes.keys()].filter((m) => m.parent?.visible);
      const [hit] = ray.intersectObjects(visible, false);
      if (!hit) return null;
      const { cuts: c, labels: l, layout: lay, run: rn, system: sys } = live.current;
      return describeHit(hit, t.run, c, l, lay, sys, (id) => rn.panels.findIndex((p) => p.id === id) + 1);
    };
    const setHighlight = (label: string | null) => {
      const t = three.current;
      if (!t?.run || t.highlight?.label === label) return;
      if (t.highlight) {
        t.highlight.mesh.removeFromParent();
        t.highlight.mesh.geometry.dispose();
        (t.highlight.mesh.material as THREE.Material).dispose();
        t.highlight = undefined;
      }
      let pieces = 0;
      if (label) {
        const h = highlightMesh(t.run, live.current.labels, label);
        if (h) {
          // In the run's group, so it rides with a lifted run.
          t.run.group.add(h.mesh);
          t.highlight = { label, mesh: h.mesh };
          pieces = h.pieces;
        }
      }
      if (import.meta.env.DEV && window.__tileflow3d) window.__tileflow3d.highlighted = pieces;
      render();
    };
    let dragging = false;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      if (dragging || e.buttons) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Tips in Cuts mode only: in Finish the wall is judged as it will look (AC-7.1).
        const hit = live.current.mode === 'cuts' ? pick(e) : null;
        if (import.meta.env.DEV && window.__tileflow3d) window.__tileflow3d.hover = hit;
        const r = box.getBoundingClientRect();
        setTip(hit ? { x: e.clientX - r.left, y: e.clientY - r.top, text: hit.text } : null);
        setHighlight(hit?.label ?? null);
      });
    };
    const onLeave = (e: PointerEvent) => {
      // A finger lifting also "leaves": keep a tapped tip (024 AC-5.2).
      if (e.pointerType !== 'mouse') return;
      setTip(null);
      setHighlight(null);
    };
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      setCard(null);
      down = { x: e.clientX, y: e.clientY };
      dragging = false;
    };
    let tapTimer = 0;
    const onUp = (e: PointerEvent) => {
      // A click, not the end of an orbit: select that wall's row (AC-7.3).
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < (e.pointerType === 'mouse' ? 4 : 10)) {
        const hit = pick(e);
        // 024 AC-5.2 — on touch there is no hover: a tap shows the tip for a while.
        if (e.pointerType !== 'mouse' && live.current.mode === 'cuts') {
          const r = box.getBoundingClientRect();
          setTip(hit ? { x: e.clientX - r.left, y: e.clientY - r.top, text: hit.text } : null);
          setHighlight(hit?.label ?? null);
          window.clearTimeout(tapTimer);
          tapTimer = window.setTimeout(() => {
            setTip(null);
            setHighlight(null);
          }, 3000);
        }
        const i = hit ? live.current.run.panels.findIndex((p) => p.id === hit.panelId) + 1 : 0;
        const row = i ? wallRow(i) : null;
        if (row && rowShown(row)) markRow(row);
        else if (hit && i) {
          // 028 R3 — off step 2, or the panels closed: say what it is, offer the way
          // there, and move nothing until asked.
          const r = box.getBoundingClientRect();
          setTip(null);
          setCard({ x: e.clientX - r.left, y: e.clientY - r.top, text: live.current.mode === 'cuts' ? hit.text : `Wall ${i}`, wall: i });
        }
      }
      down = null;
    };
    const onStart = () => {
      dragging = true;
      setCard(null);
      setTip(null);
      setHighlight(null);
    };
    const onEnd = () => {
      dragging = false;
    };
    // Double-click: back to Front (AC-6.2).
    const onDouble = () => goTo('front');
    const el = renderer.domElement;
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('dblclick', onDouble);
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);

    return () => {
      // Free the GPU when the view closes (AC-9.3).
      cancelAnimationFrame(frame);
      window.clearTimeout(tapTimer);
      drive.dispose();
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('dblclick', onDouble);
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
      setHighlight(null);
      ro.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      three.current?.run?.dispose();
      three.current?.floor?.dispose();
      three.current?.labels?.dispose();
      three.current?.room?.dispose();
      stage.dispose();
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
    // A highlight belongs to the layout it was drawn from.
    if (t.highlight) {
      t.highlight.mesh.removeFromParent();
      t.highlight.mesh.geometry.dispose();
      (t.highlight.mesh.material as THREE.Material).dispose();
      t.highlight = undefined;
    }
    const obj = buildRunObject(built.walls, useTileFlowStore.getState().look, live.current.palettes.wall, useTileFlowStore.getState().wall3d.ledger, {
      env: t.stage.env,
      opts: live.current.finishOpts,
      niches: live.current.palettes.niches,
    });
    obj.group.position.y = live.current.lift;
    t.scene.add(obj.group);
    t.run = obj;
    // The key light from where the run opens, over the whole run (024 D1).
    const o = openingDirection(built.frames);
    t.stage.aim(new THREE.Box3().setFromObject(obj.group), new THREE.Vector3(o.x, 0, o.z));
    // Frame the run on first show, or when it becomes a different run; an
    // edit keeps the camera where the user put it.
    if (t.framed !== run.id) {
      const front = live.current.presets[0];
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
    // 024 — the linked room's floor with its joints: tiles with edges over the grout's surface.
    const tiled = roomLayout && roomOrigin ? { layout: roomLayout, origin: roomOrigin } : null;
    const grout = tiled && derivedRoom?.tileBoundary ? flatSolid([derivedRoom.tileBoundary], DEFAULT_FLOOR_OPTIONS.tileThickness - DEFAULT_FLOOR_OPTIONS.groutRecess) : null;
    const obj = buildRunFloor(tiled, footprintSolid(built.frames), useTileFlowStore.getState().look, live.current.palettes.floor, { ...live.current.finishOpts, sheen: 'matte' }, grout, live.current.palettes.regions);
    obj.group.visible = useTileFlowStore.getState().wall3d.floor;
    t.scene.add(obj.group);
    t.floor = obj;
    // Wall labels ride with the frames.
    t.labels?.group.removeFromParent();
    t.labels?.dispose();
    const labels = buildLabels(built.frames.map((f, i) => ({ text: `Wall ${i + 1}`, at: toWorld(f, f.width / 2, 0) })));
    labels.group.position.y = live.current.lift;
    t.scene.add(labels.group);
    t.labels = labels;
    t.render();
  }, [built, roomLayout, roomOrigin, derivedRoom]);

  // 024 R3 — the room round the run: painted wall above, the tub or counter under it.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.room?.group.removeFromParent();
    t.room?.dispose();
    const room = buildRoomObject(built.frames, base);
    room.setLook(useTileFlowStore.getState().look);
    t.scene.add(room.group);
    t.room = room;
    if (t.run) t.run.group.position.y = room.lift;
    if (t.labels) t.labels.group.position.y = room.lift;
    // Keep the view: move the camera with the run.
    const dy = room.lift - (t.camera.userData.lift ?? room.lift);
    t.camera.userData.lift = room.lift;
    if (dy) {
      t.camera.position.y += dy;
      t.controls.target.y += dy;
      t.controls.update();
    }
    const o = openingDirection(built.frames);
    const box = new THREE.Box3();
    if (t.run) box.expandByObject(t.run.group);
    box.expandByObject(room.group);
    t.stage.aim(box, new THREE.Vector3(o.x, 0, o.z));
    t.render();
  }, [built, base]);

  // Cuts / Finish, the ledger and the floor change in place — no rebuild.
  useEffect(() => {
    const t = three.current;
    if (!t?.run) return;
    t.stage.setLook(mode);
    t.run.setLook(mode, palettes.wall, finishOpts, palettes.niches);
    t.run.setLedger(ledgerOn);
    t.floor?.setLook(mode, palettes.floor, { ...finishOpts, sheen: 'matte' }, palettes.regions);
    t.room?.setLook(mode);
    if (t.floor) t.floor.group.visible = floorOn;
    t.render();
  }, [mode, ledgerOn, floorOn, palettes, finishOpts]);

  // AC-6.2 — pixel ratio and shadow map per quality; the materials follow through finishOpts.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[q.quality].pixelRatio));
    t.stage.setQuality(q.quality);
    t.render();
    if (import.meta.env.DEV) {
      const w = window as unknown as Record<string, { quality?: string } | null | undefined>;
      const h = w['__tileflow3d'];
      if (h) h.quality = q.quality;
    }
  }, [q.quality]);

  const chip = (on: boolean) =>
    `rounded-full px-2.5 py-0.5 text-[11px] ${on ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10'}`;
  return (
    <div ref={boxRef} className="absolute inset-0" data-testid="wall-3d">
      <div className="pointer-events-none absolute inset-x-3 top-2 z-10 flex flex-wrap items-start justify-between gap-2" data-testid="wall-3d-bars">
        {/* 020 AC-3.2, 3.4, 5.3 — what the view shows */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full bg-[rgba(36,35,33,.86)] p-1" data-testid="wall-3d-toggles">
          <button className={chip(mode === 'cuts')} onClick={() => setLook('cuts')} title="Full and cut tiles in the flat view's colours">
            Cuts
          </button>
          <button className={chip(mode === 'finish')} onClick={() => setLook('finish')} title="The tile colour or photo and the grout colour, as the wall will look">
            Finish
          </button>
          <span className="mx-1 h-4 w-px bg-white/15" />
          <button className={chip(floorOn)} onClick={() => setWall3d({ floor: !floorOn })} aria-pressed={floorOn}>
            Floor
          </button>
          <button className={chip(ledgerOn)} onClick={() => setWall3d({ ledger: !ledgerOn })} aria-pressed={ledgerOn} title="The ledger line, when a start height is set">
            Ledger
          </button>
          {/* 024 AC-3.2 — what the run stands on (drawing only; the walls keep their sizes) */}
          <span className="mx-1 h-4 w-px bg-white/15" />
          <label className="flex items-center gap-1 pl-1 text-[11px] text-white/70" title="What the walls stand on in 3D — the walls keep their own sizes">
            On
            <select
              value={base}
              onChange={(e) => setBase(e.target.value as RunBase)}
              className="rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] text-white coarse:min-h-12"
              data-testid="wall-3d-base"
              aria-label="Stands on"
            >
              <option value="floor">Floor</option>
              <option value="tub">Tub</option>
              <option value="counter">Counter</option>
            </select>
          </label>
          {/* 024 AC-1.3 — glazed or honed, Finish only */}
          {mode === 'finish' && (
            <>
              <span className="mx-1 h-4 w-px bg-white/15" />
              {(['gloss', 'matte'] as const).map((v) => (
                <button key={v} className={chip(sheen === v)} onClick={() => chooseSheen(v)} aria-pressed={sheen === v} data-testid={`wall-3d-sheen-${v}`}>
                  {v === 'gloss' ? 'Gloss' : 'Matte'}
                </button>
              ))}
            </>
          )}
        </div>
        {/* AC-6.2 — where to look from */}
        <div className="pointer-events-auto ml-auto flex flex-wrap items-center justify-end gap-1 rounded-2xl bg-[rgba(36,35,33,.86)] p-1 sm:rounded-full" role="group" aria-label="Camera">
          <button onClick={saveImage} className="rounded-full px-2.5 py-0.5 text-[11px] text-white/80 hover:bg-white/10" title="Download this view as a PNG">
            Save image
          </button>
          <QualityPicker q={q} testId="wall-3d-quality" />
          <span className="mx-0.5 h-4 w-px bg-white/15" />
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => goTo(p.id)}
              className="rounded-full px-2.5 py-0.5 text-[11px] text-white/80 hover:bg-white/10"
              title={p.id === 'front' ? 'From the opening (0, or double-click)' : p.id.startsWith('wall-') ? `Square on to ${p.label} (${p.id.slice(5)})` : p.label}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {card && (
        <div
          role="dialog"
          aria-label={`Wall ${card.wall}`}
          className="pointer-events-auto absolute z-30 flex w-[260px] max-w-[calc(100%-16px)] flex-col gap-2 rounded-lg bg-white p-2.5 text-[12px] text-ink shadow-xl"
          style={{
            left: Math.max(8, Math.min(card.x - 130, (boxRef.current?.clientWidth ?? 0) - 268)),
            top: Math.max(8, card.y - 12),
            transform: card.y > 140 ? 'translateY(-100%)' : 'translateY(24px)',
          }}
          data-testid="wall-3d-card"
        >
          <div className="flex items-start gap-2">
            <span className="flex-1 leading-snug">{card.text}</span>
            <button onClick={() => setCard(null)} aria-label="Close" className="-m-1 h-7 w-7 shrink-0 rounded-full text-[15px] text-ink-muted hover:bg-[#F0EFEB] coarse:h-12 coarse:w-12">
              ×
            </button>
          </div>
          <button
            onClick={() => {
              const wall = card.wall;
              setCard(null);
              showWallRow(wall);
            }}
            className="rounded-md bg-ink px-3 py-1.5 text-left text-[12px] font-semibold text-white hover:bg-ink/90 coarse:min-h-12"
            data-testid="wall-3d-go"
          >
            Show Wall {card.wall} in the panel ›
          </button>
        </div>
      )}
      {tip && (
        <div
          className="pointer-events-none absolute z-20 max-w-[320px] rounded-md bg-[rgba(36,35,33,.92)] px-2 py-1 text-[11px] text-white shadow"
          style={{ left: tip.x + 14, top: tip.y + 14 }}
          data-testid="wall-3d-tip"
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}

// ── 028 R3 — a wall's row in the panels (WallRunPanel's `panel-n`) ──

function wallRow(n: number): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="panel-${n}"]`);
}

/** On screen to be scrolled to: laid out, not in a hidden sheet or an off-screen drawer. */
function rowShown(row: HTMLElement): boolean {
  if (row.getClientRects().length === 0 || getComputedStyle(row).visibility === 'hidden') return false;
  const r = row.getBoundingClientRect();
  return r.right > 0 && r.left < window.innerWidth;
}

function markRow(row: HTMLElement) {
  row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  row.classList.add('ring-2', 'ring-amber-400');
  row.setAttribute('data-picked', 'true');
  setTimeout(() => {
    row.classList.remove('ring-2', 'ring-amber-400');
    row.removeAttribute('data-picked');
  }, 1500);
}

/**
 * The card's button: step 2 (where the walls are) in guided mode, the panels
 * open (sidebar shown; sheet or drawer via 023's request), then the row marked
 * once it is on screen — the sheet and drawer slide in over ~200 ms.
 */
function showWallRow(n: number) {
  const guide = useGuideStore.getState();
  if (guide.mode === 'guided' && guide.step !== 2) guide.setStep(2);
  const app = useTileFlowStore.getState();
  if (app.sidebarHidden) app.toggleSidebar();
  guide.requestPanels();
  const until = performance.now() + 1200;
  const look = () => {
    const row = wallRow(n);
    if (row && rowShown(row)) {
      // Let a sliding sheet or drawer settle before scrolling inside it.
      setTimeout(() => markRow(row), 250);
      return;
    }
    if (performance.now() < until) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}
