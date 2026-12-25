/// <reference types="vite/client" />
/**
 * 024 R4 — the floor in 3D: the room's own layout lying in its room, the
 * plan's walls standing round it at a reduced height with the doorways open,
 * cut-outs as plain blocks. A single room, a plan room, or the whole plan as
 * a dollhouse. Lazy (its own chunk, with three.js), like 020's wall view.
 *
 * A view, never a second layout: every piece comes from `layout` /
 * `roomLayouts` through `floorTiles`; the tip's letter and size come from the
 * room's cut list, the same as the canvas labels and the cut sheet.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BaseLayout, CameraPreset, FloorScene, FloorSlope, LayoutResult, RegionId, TileConfig } from '@tileflow/geometry';
import { isShowerRoom, planFloorScene, singleRoomScene, toLayoutRoom, CAMERA_FOV } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { settingsOf } from '../store/planHelpers';
import { finishKey, resolveFinish, type FinishState, type ResolvedFinish } from '../utils/finish';
import { useTextureImages } from '../hooks/useTextureImages';
import { buildCutList, regionCutList, cutKindText, cutLength, pieceKey, type CutList } from '../hooks/useCutList';
import { showerView, useShower, type ShowerView } from '../hooks/useShower';
import { laidWith, REGION_NAMES } from '../utils/order';
import { baseCutList } from '../utils/baseboard';
import { REGION_SUFFIX } from '../components/Proposal/capture';
import { sheenOf, setSheen, type Sheen } from '../utils/prefs3d';
import { buildFloorObject, buildSolidObject, WALL_PAINT, type FloorObject, type Palette3D } from './scene';
import { createRenderer, download, QUALITY, saveView, Stage, type FinishOpts } from './look';
import { driveControls } from './controls';
import { useQuality } from './quality';
import UndoRedo from '../components/Canvas/UndoRedo';
import QualityPicker from './QualityPicker';

declare global {
  interface Window {
    __tileflowFloor3d?: {
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      render: () => void;
      frames?: number;
      hover?: { room: string; label: string | null; text: string } | null;
      highlighted?: number;
    } | null;
  }
}

/** One floor in the view: its scene part, its layout, its product and look. */
interface RoomPart {
  key: string;
  name: string;
  layout: LayoutResult;
  tileConfig: TileConfig;
  look: ResolvedFinish;
  finishKey: string;
  /** 034 — a border, rug or frame: its cuts have letters of their own */
  region?: RegionId;
  /** 041 — a tile baseboard */
  base?: BaseLayout;
}

const BLOCK_CUTS = 0x55524c;
const BLOCK_FINISH = 0xdcd7ce;
const SHELL_CUTS = 0x4a4843;
const SUBFLOOR_CUTS = 0x2a2926;
const SUBFLOOR_FINISH = 0xb9b2a7;

const slopeOf3d = (v: ShowerView): FloorSlope => ({ heightAt: v.slope.heightAt, planes: v.slope.facets.map((f) => f.region) });

/** A floor's border, rug, frame and curb (039): each its own product and look (017); and its tile baseboard, standing on the walls (041). */
function regionParts(key: string, prefix: string, layout: LayoutResult, finishes: FinishState): RoomPart[] {
  const part = (id: RegionId | 'base', result: LayoutResult, tileConfig: TileConfig): RoomPart => {
    const rk = finishKey(tileConfig, 'floor');
    const name = REGION_NAMES[id];
    return { key: `${key}:${id}`, name: prefix + (prefix ? name.toLowerCase() : name), layout: result, tileConfig, look: resolveFinish(finishes, rk), finishKey: rk };
  };
  return [
    ...laidWith(layout).map((r) => ({ ...part(r.id, r.result, r.tileConfig), region: r.id })),
    ...(layout.base?.result.tiles.length ? [{ ...part('base', layout.base.result, layout.base.tileConfig), base: layout.base }] : []),
  ];
}

export default function Floor3D() {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const roomLayouts = useTileFlowStore((s) => s.roomLayouts);
  const roomOrigins = useTileFlowStore((s) => s.roomOrigins);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const layout = useTileFlowStore((s) => s.layout);
  const room = useTileFlowStore((s) => s.room);
  const tileConfig = useTileFlowStore((s) => s.tileConfig);
  const alignment = useTileFlowStore((s) => s.alignment);
  const weights = useTileFlowStore((s) => s.optimizationConfig.weights);
  const mode = useTileFlowStore((s) => s.look);
  const setLook = useTileFlowStore((s) => s.setLook);
  const scope = useTileFlowStore((s) => s.floor3d.scope);
  const setFloor3d = useTileFlowStore((s) => s.setFloor3d);
  const setFloorView = useTileFlowStore((s) => s.setFloorView);
  const finishes = useTileFlowStore((s) => s.finishes);
  const system = useTileFlowStore((s) => s.system);
  const computing = useTileFlowStore((s) => s.isComputing);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const shower = useShower();

  // 031 — every shower room in the plan on its slope, not only the active one.
  const planShowers = useMemo(() => {
    const m = new Map<string, ShowerView>();
    for (const r of plan?.rooms ?? []) {
      const d = isShowerRoom(r) ? derived?.rooms.get(r.id) : undefined;
      const lr = d && roomLayouts[r.id] ? toLayoutRoom(d, r) : null;
      const v = lr && showerView(lr.room, r.tileConfig, roomLayouts[r.id]);
      if (v) m.set(r.id, v);
    }
    return m;
  }, [plan, derived, roomLayouts]);

  // Which floors, from what: the same layouts the canvas draws.
  const parts = useMemo<RoomPart[]>(() => {
    if (plan) {
      // The active room — or, with none chosen (or it not laid out), the first that is.
      const one = plan.rooms.find((r) => r.id === activeRoomId && roomLayouts[r.id]) ?? plan.rooms.find((r) => roomLayouts[r.id]);
      const ids = scope === 'plan' ? plan.rooms.map((r) => r.id) : one ? [one.id] : [];
      return ids.flatMap((id) => {
        const r = plan.rooms.find((x) => x.id === id);
        const l = roomLayouts[id];
        if (!r || !l) return [];
        const t = settingsOf(plan, r).tileConfig;
        const fk = finishKey(t, 'floor');
        const field = { key: id, name: r.name, layout: planShowers.get(id)?.split?.layout ?? l, tileConfig: t, look: resolveFinish(finishes, fk), finishKey: fk };
        return [field, ...regionParts(id, `${r.name} — `, l, finishes)];
      });
    }
    if (!layout) return [];
    const fk = finishKey(tileConfig, 'floor');
    // 016 — a shower floor: the layout with its slope-line and drain cuts (the cut list's).
    // 017 — the border, rug and frame: each its own product and look.
    const regions = regionParts('room', '', layout, finishes);
    return [{ key: 'room', name: 'Floor', layout: shower?.split?.layout ?? layout, tileConfig, look: resolveFinish(finishes, fk), finishKey: fk }, ...regions];
  }, [plan, scope, activeRoomId, roomLayouts, layout, tileConfig, finishes, shower, planShowers]);

  // The engine's part: tiles, walls, blocks and presets, only when the inputs change.
  const built = useMemo<FloorScene | null>(() => {
    if (plan) {
      if (!derived || parts.length === 0) return null;
      const layouts = { ...roomLayouts };
      const slopes: Record<string, FloorSlope> = {};
      for (const [id, v] of planShowers) {
        if (!v.slope.ok) continue;
        if (v.split) layouts[id] = v.split.layout;
        slopes[id] = slopeOf3d(v);
      }
      // One id per room: the scene adds its border and rug itself.
      return planFloorScene(plan, derived, layouts, roomOrigins, parts.map((p) => p.key).filter((k) => !REGION_SUFFIX.test(k)), { slopes });
    }
    if (!layout) return null;
    // 016 AC-5.6 — a shower floor lies on its slope: split pieces each in their own plane.
    const sl = shower?.slope.ok ? slopeOf3d(shower) : undefined;
    return singleRoomScene(room, parts[0]?.layout ?? layout, tileConfig, { alignment, weights }, sl ? { slope: sl } : {});
  }, [plan, derived, parts, roomLayouts, roomOrigins, layout, room, tileConfig, alignment, weights, shower, planShowers]);

  const images = useTextureImages(parts.flatMap((p) => [p.look.light.image, p.look.dark.image]));
  // 024 AC-1.3 — floors default to matte; the chip sets the active floor's product.
  const activeKey = parts.find((p) => p.key === (plan ? activeRoomId : 'room'))?.finishKey ?? parts[0]?.finishKey ?? '';
  const [sheenVersion, bumpSheen] = useState(0);
  const sheen: Sheen = useMemo(() => (activeKey ? sheenOf(activeKey, 'floor') : 'matte'), [activeKey, sheenVersion]);
  const palettes = useMemo(() => {
    const m = new Map<string, Palette3D>();
    for (const p of parts) {
      m.set(p.key, {
        light: { color: p.look.light.color, image: p.look.light.image ? images.get(p.look.light.image) : undefined },
        dark: { color: p.look.dark.color, image: p.look.dark.image ? images.get(p.look.dark.image) : undefined },
        grout: p.look.grout,
        sheen: sheenOf(p.finishKey, 'floor'),
      });
    }
    return m;
    // sheenVersion: a chip click re-reads the stored choice.
  }, [parts, images, sheenVersion]);
  // 024 R6 — Fast / Nice (Auto by device, and down a step if the view gets slow).
  const q = useQuality();
  const finishOpts = useMemo<FinishOpts>(() => ({ sheen: 'matte', quality: q.quality }), [q.quality]);

  // The cut list per floor: the letters the tip and highlight use (AC-4.4).
  const cutLists = useMemo(() => {
    const m = new Map<string, Pick<CutList, 'groups' | 'labelOf'>>();
    for (const p of parts) m.set(p.key, p.base ? baseCutList(p.base, system, false)! : p.region ? regionCutList({ id: p.region, result: p.layout, tileConfig: p.tileConfig }, system) : buildCutList(p.layout, p.tileConfig, system));
    return m;
  }, [parts, system]);

  const live = useRef({ built, parts, cutLists, mode, palettes, finishOpts, system });
  live.current = { built, parts, cutLists, mode, palettes, finishOpts, system };

  const boxRef = useRef<HTMLDivElement>(null);
  const three = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    render: () => void;
    stage: Stage;
    floors: Map<string, FloorObject>;
    solids: ReturnType<typeof buildSolidObject>[];
    framed?: string;
    highlight?: { key: string; mesh: THREE.Mesh };
  } | null>(null);

  function goTo(p: CameraPreset | undefined) {
    const t = three.current;
    if (!t || !p) return;
    // Presets fit the room top to bottom; on a portrait screen the width is
    // what limits, so stand back further (not from the doorway: that is a place).
    const back = p.id === 'doorway' ? 1 : Math.max(1, 0.9 / t.camera.aspect);
    t.camera.position.set(
      p.target.x + (p.position.x - p.target.x) * back,
      p.target.y + (p.position.y - p.target.y) * back,
      p.target.z + (p.position.z - p.target.z) * back
    );
    t.controls.target.set(p.target.x, p.target.y, p.target.z);
    t.controls.update();
    t.render();
  }

  /** AC-7.2 — the view as a PNG, as the wall view's: Finish 3×, Cuts 2×, no highlight. */
  function saveImage() {
    const t = three.current;
    if (!t) return;
    const url = saveView(t.renderer, t.render, live.current.mode, [t.highlight?.mesh]);
    download(url, `${useTileFlowStore.getState().projectName || 'floor'}-floor`);
  }

  // Renderer, camera, light and controls: once per mount.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const renderer = createRenderer();
    q.detect(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[q.quality].pixelRatio));
    box.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('data-testid', 'floor-3d-canvas');
    const scene = new THREE.Scene();
    const stage = new Stage(renderer, scene);
    stage.setLook(useTileFlowStore.getState().look);
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 10, 200_000);
    const controls = new OrbitControls(camera, renderer.domElement);
    // Never under the floor; a little short of level so the floor is always seen.
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.screenSpacePanning = true;
    const render = () => {
      if (controls.target.y < 0) {
        camera.position.y -= controls.target.y;
        controls.target.y = 0;
      }
      renderer.render(scene, camera);
      if (import.meta.env.DEV && window.__tileflowFloor3d) window.__tileflowFloor3d.frames = (window.__tileflowFloor3d.frames ?? 0) + 1;
    };
    controls.addEventListener('change', render);
    const drive = driveControls(controls, { onDoubleTap: () => goTo(live.current.built?.presets[0]), onFrame: q.onFrame });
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
    three.current = { renderer, scene, camera, controls, render, stage, floors: new Map(), solids: [] };
    if (import.meta.env.DEV) window.__tileflowFloor3d = three.current;
    resize();

    // ── Tips: hover (mouse) or tap (touch), in Cuts (AC-4.4) ──
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    type Hit = { room: string; label: string | null; text: string };
    const pick = (e: PointerEvent | MouseEvent): Hit | null => {
      const t = three.current;
      if (!t) return null;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const owner = new Map<THREE.Object3D, { key: string; floor: FloorObject }>();
      for (const [key, floor] of t.floors) for (const m of floor.faceMeshes.keys()) owner.set(m, { key, floor });
      // Walls and blocks stop the ray too: a tile hidden behind them is not under the pointer.
      const targets = [...owner.keys(), ...t.solids.map((s) => s.mesh)];
      const [hit] = ray.intersectObjects(targets, false);
      const o = hit && owner.get(hit.object);
      if (!hit || !o || hit.faceIndex == null) return null;
      const scenePart = live.current.built?.rooms.find((x) => x.key === o.key);
      const bucket = o.floor.faceMeshes.get(hit.object as THREE.Mesh)!;
      const tag = scenePart?.tiles.faces[bucket].triTile[hit.faceIndex];
      const ref = tag !== undefined ? scenePart?.tiles.tiles[tag] : undefined;
      const cuts = live.current.cutLists.get(o.key);
      const part = live.current.parts.find((p) => p.key === o.key);
      if (!ref || !cuts || !part) return null;
      const where = live.current.parts.length > 1 ? ` · ${part.name}` : '';
      const label = cuts.labelOf.get(pieceKey(ref.tileId, ref.piece)) ?? null;
      const sys = live.current.system;
      const unit = sys === 'metric' ? 'mm' : 'in';
      if (!label) {
        const tile = part.layout.tiles.find((x) => x.id === ref.tileId);
        return { room: o.key, label: null, text: `${tile?.isFull ? 'Full tile' : 'Cut'}${where}` };
      }
      const g = cuts.groups.find((x) => x.label === label)!;
      return {
        room: o.key,
        label,
        text: `${label} — ${cutLength(g.width, sys)} × ${cutLength(g.height, sys)} ${unit}, ${cutKindText(g, sys).toLowerCase()} · ${g.count} ${g.count === 1 ? 'piece' : 'pieces'}${where}`,
      };
    };
    const clearHighlight = () => {
      const t = three.current;
      if (!t?.highlight) return;
      t.highlight.mesh.removeFromParent();
      t.highlight.mesh.geometry.dispose();
      (t.highlight.mesh.material as THREE.Material).dispose();
      t.highlight = undefined;
    };
    /** Every piece in that floor cut to `label`, drawn over the tiles (as 020 AC-7.2). */
    const setHighlight = (h: Hit | null) => {
      const t = three.current;
      if (!t) return;
      const k = h?.label ? `${h.room}:${h.label}` : null;
      if ((t.highlight?.key ?? null) === k) return;
      clearHighlight();
      let pieces = 0;
      const sp = h?.label ? live.current.built?.rooms.find((x) => x.key === h.room) : undefined;
      const cuts = h ? live.current.cutLists.get(h.room) : undefined;
      if (h?.label && sp && cuts) {
        const pos: number[] = [];
        const seen = new Set<number>();
        for (const b of Object.keys(sp.tiles.faces) as (keyof typeof sp.tiles.faces)[]) {
          const f = sp.tiles.faces[b];
          for (let i = 0; i < f.triTile.length; i++) {
            const ref = sp.tiles.tiles[f.triTile[i]];
            if (cuts.labelOf.get(pieceKey(ref.tileId, ref.piece)) !== h.label) continue;
            seen.add(f.triTile[i]);
            for (let c = 0; c < 3; c++) {
              const v = f.indices[i * 3 + c] * 3;
              pos.push(f.positions[v], f.positions[v + 1] + 0.5, f.positions[v + 2]);
            }
          }
        }
        if (pos.length) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          const m = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
          const mesh = new THREE.Mesh(g, m);
          mesh.renderOrder = 5;
          scene.add(mesh);
          t.highlight = { key: k!, mesh };
          pieces = seen.size;
        }
      }
      if (import.meta.env.DEV && window.__tileflowFloor3d) window.__tileflowFloor3d.highlighted = pieces;
      render();
    };
    let frame = 0;
    let held = false;
    const onMove = (e: PointerEvent) => {
      if (held || e.buttons || e.pointerType !== 'mouse') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const hit = live.current.mode === 'cuts' ? pick(e) : null;
        if (import.meta.env.DEV && window.__tileflowFloor3d) window.__tileflowFloor3d.hover = hit;
        const r = box.getBoundingClientRect();
        setTip(hit ? { x: e.clientX - r.left, y: e.clientY - r.top, text: hit.text } : null);
        setHighlight(hit);
      });
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      setTip(null);
      setHighlight(null);
    };
    let down: { x: number; y: number } | null = null;
    let tapTimer = 0;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      const tap = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10;
      down = null;
      if (!tap || e.pointerType === 'mouse' || live.current.mode !== 'cuts') return;
      const hit = pick(e);
      if (import.meta.env.DEV && window.__tileflowFloor3d) window.__tileflowFloor3d.hover = hit;
      const r = box.getBoundingClientRect();
      setTip(hit ? { x: e.clientX - r.left, y: e.clientY - r.top, text: hit.text } : null);
      setHighlight(hit);
      window.clearTimeout(tapTimer);
      tapTimer = window.setTimeout(() => {
        setTip(null);
        setHighlight(null);
      }, 3000);
    };
    const onStart = () => {
      held = true;
      setTip(null);
      setHighlight(null);
    };
    const onEnd = () => {
      held = false;
    };
    const onDouble = () => goTo(live.current.built?.presets[0]);
    const el = renderer.domElement;
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('dblclick', onDouble);
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);

    return () => {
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
      clearHighlight();
      ro.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      const t = three.current;
      t?.floors.forEach((f) => f.dispose());
      t?.solids.forEach((s) => s.dispose());
      stage.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      three.current = null;
      if (import.meta.env.DEV) window.__tileflowFloor3d = null;
    };
  }, []);

  // The floors, walls and blocks: rebuilt when the engine's data change.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.floors.forEach((f) => (f.group.removeFromParent(), f.dispose()));
    t.floors.clear();
    t.solids.forEach((s) => (s.mesh.removeFromParent(), s.dispose()));
    t.solids = [];
    if (t.highlight) {
      t.highlight.mesh.removeFromParent();
      t.highlight.mesh.geometry.dispose();
      (t.highlight.mesh.material as THREE.Material).dispose();
      t.highlight = undefined;
    }
    if (!built) return t.render();
    const look = useTileFlowStore.getState().look;
    for (const r of built.rooms) {
      const pal = live.current.palettes.get(r.key);
      if (!pal) continue;
      const f = buildFloorObject(r.tiles, null, look, pal, live.current.finishOpts, r.grout);
      t.scene.add(f.group);
      t.floors.set(r.key, f);
    }
    const solids = [
      buildSolidObject(built.shell, SHELL_CUTS, WALL_PAINT, 'floor-walls'),
      buildSolidObject(built.blocks, BLOCK_CUTS, BLOCK_FINISH, 'cutout-blocks', 0.6),
      buildSolidObject(built.subfloor, SUBFLOOR_CUTS, SUBFLOOR_FINISH, 'subfloor', 0.95),
    ];
    for (const s of solids) {
      s.setLook(look);
      t.scene.add(s.mesh);
    }
    t.solids = solids;
    // The key light from where the eye starts, over everything.
    const p0 = built.presets[0];
    const box = new THREE.Box3();
    t.floors.forEach((f) => box.expandByObject(f.group));
    box.expandByObject(solids[0].mesh);
    if (p0) t.stage.aim(box, new THREE.Vector3(p0.position.x - p0.target.x, 0, p0.position.z - p0.target.z).normalize());
    // Depth precision for the 1.5 mm grout recess across a big floor: a near
    // plane of 10 mm leaves under-a-millimetre steps only up close, and the far
    // tiles z-fight with the grout. Scale it with the floor (≥ 10 mm, ≤ 100 mm).
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    t.camera.near = Math.min(100, Math.max(10, radius / 100));
    t.camera.far = Math.max(50_000, radius * 30);
    t.camera.updateProjectionMatrix();
    // Frame on first show, or a different floor (scope, room, a new room's size);
    // an edit inside the same room keeps the camera.
    const size = new THREE.Vector3();
    box.getSize(size);
    const framing = `${plan ? 'plan' : 'room'}:${built.rooms.map((r) => r.key).join(',')}:${Math.round(size.x / 100)}x${Math.round(size.z / 100)}`;
    if (t.framed !== framing) {
      goTo(p0);
      t.framed = framing;
    }
    t.render();
  }, [built]);

  // Cuts / Finish and looks change in place.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.stage.setLook(mode);
    for (const [key, f] of t.floors) {
      const pal = palettes.get(key);
      if (pal) f.setLook(mode, pal, finishOpts);
    }
    t.solids.forEach((s) => s.setLook(mode));
    t.render();
  }, [mode, palettes, finishOpts]);

  // AC-6.2 — pixel ratio and shadow map per quality; the materials follow through finishOpts.
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    t.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[q.quality].pixelRatio));
    t.stage.setQuality(q.quality);
    t.render();
    if (import.meta.env.DEV) {
      const w = window as unknown as Record<string, { quality?: string } | null | undefined>;
      const h = w['__tileflowFloor3d'];
      if (h) h.quality = q.quality;
    }
  }, [q.quality]);

  const chip = (on: boolean) => `rounded-full px-2.5 py-0.5 text-[11px] coarse:min-h-12 coarse:px-3.5 ${on ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10'}`;
  return (
    <div ref={boxRef} className="absolute inset-0" style={{ background: '#1B1A18' }} data-testid="floor-3d">
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start justify-between gap-2" data-testid="floor-3d-bars">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full bg-[rgba(36,35,33,.86)] p-1" data-testid="floor-3d-toggles">
          <button className={chip(false)} onClick={() => setFloorView('flat')} title="Back to the flat floor, where dimensions are exact" data-testid="floor-3d-flat">
            Flat
          </button>
          <UndoRedo />
          <span className="mx-1 h-4 w-px bg-white/15" />
          <button className={chip(mode === 'cuts')} onClick={() => setLook('cuts')} title="Full and cut tiles in the installer's colours">
            Cuts
          </button>
          <button className={chip(mode === 'finish')} onClick={() => setLook('finish')} title="The tile colour or photo and the grout colour, as it will look">
            Finish
          </button>
          {plan && (
            <>
              <span className="mx-1 h-4 w-px bg-white/15" />
              <button className={chip(scope === 'room')} onClick={() => setFloor3d({ scope: 'room' })} aria-pressed={scope === 'room'} title="The active room">
                Room
              </button>
              <button className={chip(scope === 'plan')} onClick={() => setFloor3d({ scope: 'plan' })} aria-pressed={scope === 'plan'} title="Every room, as a dollhouse" data-testid="floor-3d-plan">
                Whole plan
              </button>
            </>
          )}
          {mode === 'finish' && activeKey && (
            <>
              <span className="mx-1 h-4 w-px bg-white/15" />
              {(['gloss', 'matte'] as const).map((v) => (
                <button
                  key={v}
                  className={chip(sheen === v)}
                  onClick={() => {
                    setSheen(activeKey, v);
                    bumpSheen((n) => n + 1);
                  }}
                  aria-pressed={sheen === v}
                  data-testid={`floor-3d-sheen-${v}`}
                >
                  {v === 'gloss' ? 'Gloss' : 'Matte'}
                </button>
              ))}
            </>
          )}
        </div>
        <div className="pointer-events-auto ml-auto flex flex-wrap items-center justify-end gap-1 rounded-2xl bg-[rgba(36,35,33,.86)] p-1 sm:rounded-full" role="group" aria-label="Camera">
          <button onClick={saveImage} className="rounded-full px-2.5 py-0.5 text-[11px] text-white/80 hover:bg-white/10" title="Download this view as a PNG">
            Save image
          </button>
          <QualityPicker q={q} testId="floor-3d-quality" />
          <span className="mx-0.5 h-4 w-px bg-white/15" />
          {built?.presets.map((p, i) => (
            <button key={p.id} onClick={() => goTo(p)} className="rounded-full px-2.5 py-0.5 text-[11px] text-white/80 hover:bg-white/10" title={i === 0 ? `${p.label} (double-click or double-tap)` : p.label}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {!built && (
        <p className="absolute left-4 top-28 text-[12px] text-white/60" data-testid="floor-3d-empty">
          {computing ? 'Laying out the floor…' : 'Nothing is tiled yet — lay out a room in Flat, then come back to 3D.'}
        </p>
      )}
      {tip && (
        <div className="pointer-events-none absolute z-20 max-w-[320px] rounded-md bg-[rgba(36,35,33,.92)] px-2 py-1 text-[11px] text-white shadow" style={{ left: tip.x + 14, top: tip.y + 14 }} data-testid="floor-3d-tip">
          {tip.text}
        </div>
      )}
    </div>
  );
}
