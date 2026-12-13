/**
 * 024 — how the 3D views are lit and shaded, shared by the wall run, the
 * floor and the off-screen pictures (sheet thumbnail, proposal).
 *
 * Two looks, on purpose:
 *  - **Cuts** is an installer's diagram: 020's Lambert materials and lights,
 *    untoned, so a cut tile is the flat view's orange (020 AC-3.2).
 *  - **Finish** is for a homeowner: PBR materials lit by a procedural room
 *    (RoomEnvironment through PMREM) and one key light with soft shadows,
 *    Khronos PBR Neutral tone mapping so a swatch stays its colour (D1).
 *
 * No post-processing: render on demand, Save image and the thumbnail all draw
 * straight to the canvas (findings: SSAO halves phone frame rates).
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Look = 'cuts' | 'finish';
export type Quality = 'fast' | 'nice';
export type Sheen = 'gloss' | 'matte';

/** Per-quality settings (design D10). */
export const QUALITY: Record<Quality, { pixelRatio: number; shadows: boolean; shadowSize: number; variation: boolean; anisotropy: number }> = {
  fast: { pixelRatio: 1.5, shadows: false, shadowSize: 0, variation: false, anisotropy: 1 },
  nice: { pixelRatio: 2, shadows: true, shadowSize: 2048, variation: true, anisotropy: 8 },
};

/** The Finish background: a pale studio grey, like a product photo. Cuts keeps 020's dark. */
export const FINISH_BG = 0xf1efeb;
export const CUTS_BG = 0x1b1a18;

/** Gloss reads as glazed ceramic; matte as honed porcelain or stone (AC-1.3). */
export const ROUGHNESS: Record<Sheen, number> = { gloss: 0.07, matte: 0.62 };

// Tuned against AC-1.1 (Warm white square on within 12 levels): see tasks T4.
const EXPOSURE = 1.0;
const ENV_INTENSITY = 0.62;
const KEY_INTENSITY = 1.35;

export function createRenderer(opts: { canvas?: HTMLCanvasElement; preserveDrawingBuffer?: boolean } = {}): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas: opts.canvas, antialias: true, preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = EXPOSURE;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

/**
 * The lights and the environment for one scene. `setLook` swaps the rig:
 * Cuts = 020's hemisphere + sun, no environment; Finish = the environment,
 * a dim fill and the key light (with a shadow in Nice).
 */
export class Stage {
  readonly env: THREE.Texture;
  private envTarget: THREE.WebGLRenderTarget;
  private hemi = new THREE.HemisphereLight(0xffffff, 0x444038, 1.6);
  private sun = new THREE.DirectionalLight(0xffffff, 1.4);
  readonly key = new THREE.DirectionalLight(0xfff6ec, KEY_INTENSITY);
  private look: Look = 'cuts';
  private quality: Quality = 'nice';

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene
  ) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    // Keep the target: freeing a render target's texture alone leaves its GPU copy.
    this.envTarget = pmrem.fromScene(room, 0.04);
    this.env = this.envTarget.texture;
    room.dispose();
    pmrem.dispose();
    this.sun.position.set(3000, 6000, 5000);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 3;
    this.key.shadow.radius = 4;
    scene.add(this.hemi, this.sun, this.key, this.key.target);
    this.apply();
  }

  setLook(look: Look) {
    this.look = look;
    this.apply();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.apply();
  }

  /**
   * Put the key light up and in front, from `toward` (the way the room opens,
   * roughly where the viewer stands), turned a little to one side so walls
   * facing each other are not lit alike, and fit its shadow to `box`.
   */
  aim(box: THREE.Box3, toward: THREE.Vector3) {
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(1000, box.getSize(new THREE.Vector3()).length() / 2);
    const side = new THREE.Vector3(toward.z, 0, -toward.x).multiplyScalar(0.45);
    const dir = new THREE.Vector3(toward.x, 0, toward.z).normalize().add(side).setY(1.3).normalize();
    this.key.position.copy(c).addScaledVector(dir, r * 2.5);
    this.key.target.position.copy(c);
    this.key.target.updateMatrixWorld();
    const cam = this.key.shadow.camera;
    cam.left = -r * 1.1;
    cam.right = r * 1.1;
    cam.top = r * 1.1;
    cam.bottom = -r * 1.1;
    cam.near = r * 0.5;
    cam.far = r * 5;
    cam.updateProjectionMatrix();
    // Push the lookup off the surface by about a shadow-map texel: a fixed bias
    // speckles a big floor ("acne") once a texel is several millimetres wide.
    const texel = (2.2 * r) / QUALITY.nice.shadowSize;
    this.key.shadow.normalBias = Math.max(3, texel * 1.5);
    this.key.shadow.needsUpdate = true;
  }

  private apply() {
    const finish = this.look === 'finish';
    const q = QUALITY[this.quality];
    this.scene.environment = finish ? this.env : null;
    this.scene.environmentIntensity = ENV_INTENSITY;
    this.hemi.visible = !finish;
    this.sun.visible = !finish;
    this.key.visible = finish;
    const shadows = finish && q.shadows;
    this.renderer.shadowMap.enabled = shadows;
    this.key.castShadow = shadows;
    if (shadows && this.key.shadow.mapSize.x !== q.shadowSize) {
      this.key.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
    }
    this.renderer.setClearColor(finish ? FINISH_BG : CUTS_BG);
    // Materials compile per shadow state: flag them for a rebuild.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
    });
  }

  dispose() {
    this.key.shadow.map?.dispose();
    this.key.shadow.dispose();
    this.envTarget.dispose();
    this.hemi.removeFromParent();
    this.sun.removeFromParent();
    this.key.removeFromParent();
    this.key.target.removeFromParent();
  }
}

/**
 * Eased factory edges (D3): within `width` mm of the uncut tile's edge the
 * colour darkens and the surface is a little glossier — the cushion of a real
 * tile's edge. A cut edge is inside the uncut tile's UV range, so it stays
 * sharp. Tiles that are not four-sided carry size 0 and are left alone. At a
 * distance the rim widens to about a pixel, which keeps joints from breaking
 * up into dashes (findings #2).
 */
export function easeEdges(mat: THREE.MeshStandardMaterial, width = 3.5) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uEaseWidth = { value: width };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 sizes;\nvarying vec2 vEaseUv;\nvarying vec2 vEaseSize;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvEaseUv = uv;\nvEaseSize = sizes;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uEaseWidth;\nvarying vec2 vEaseUv;\nvarying vec2 vEaseSize;\nfloat eEase = 1.0;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vEaseSize.x > 0.0) {
          vec2 a = vEaseUv * vEaseSize;
          vec2 b = (1.0 - vEaseUv) * vEaseSize;
          float d = min(min(a.x, b.x), min(a.y, b.y));
          float w = max(uEaseWidth, 1.25 * fwidth(d));
          eEase = smoothstep(0.0, w, d);
          diffuseColor.rgb *= mix(0.66, 1.0, eEase * eEase);
        }`
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * 0.7, roughnessFactor, eEase);');
  };
  mat.customProgramCacheKey = () => `ease-${width}`;
}

/** A small fixed tone per tile, 1 ± 3 % (D4): the same tile always gets the same. */
export function tileTone(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return 1 + (((h >>> 0) % 1000) / 1000 - 0.5) * 0.06;
}

/** Plain painted surfaces in Finish: walls, jambs, niche, fixtures. */
export function paint(color: THREE.ColorRepresentation, roughness = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
}

/** Everything a Finish surface needs to know beyond its palette. */
export interface FinishOpts {
  sheen: Sheen;
  quality: Quality;
}
export const DEFAULT_FINISH_OPTS: FinishOpts = { sheen: 'gloss', quality: 'nice' };

/** AC-7.1 — how much bigger than the view Save image draws: Finish 3× (long side ≤ 4096), Cuts 2× as 020. */
export function saveScale(look: Look, w: number, h: number): number {
  return Math.min(look === 'finish' ? 3 : 2, 4096 / Math.max(w, h, 1));
}

/**
 * Save image (020 AC-8.1, 024 AC-7.1/7.2), for the wall and the floor view:
 * draw once at `saveScale` with `hide` (the same-cut highlight) out of sight,
 * read the canvas while it still holds that frame, then put the view back.
 * Labels are the caller's: none are drawn in Finish.
 */
export function saveView(renderer: THREE.WebGLRenderer, render: () => void, look: Look, hide: (THREE.Object3D | undefined)[] = []): string {
  const w = renderer.domElement.clientWidth;
  const h = renderer.domElement.clientHeight;
  const k = saveScale(look, w, h);
  const ratio = renderer.getPixelRatio();
  const hidden = hide.filter((o): o is THREE.Object3D => !!o && o.visible);
  hidden.forEach((o) => (o.visible = false));
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(w * k), Math.round(h * k), false);
  render();
  const url = renderer.domElement.toDataURL('image/png');
  hidden.forEach((o) => (o.visible = true));
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  render();
  return url;
}

/** Hand a data URL to the browser as a download. */
export function download(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'view'}-3d.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
