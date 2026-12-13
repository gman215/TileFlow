# 024 — 3D Visuals · Findings (before)

**Date:** 2026-12-12 · branch `feat/024-3d-visuals` from `4170837` (015/018/019/021/022 merged)

## How it was looked at

Headless Chromium (Playwright, `chrome-headless-shell` 1255) with SwiftShader WebGL
(`--use-angle=swiftshader --enable-unsafe-swiftshader`), 1280 × 800, dev server on :5311. The
store was driven from the page (`import('/src/store/tileFlowStore.ts')`): the **Shower** example
(niche + valve), the **Tub surround** and **Backsplash** run presets, and a **plan-linked** run
(the Small apartment's Bath, three walls). Each in Cuts and Finish, plus Corner and Overhead.

| | Cuts | Finish |
|---|---|---|
| Shower | `shots/before-shower-cuts.png` | `shots/before-shower-finish.png`, `-corner` |
| Tub surround | — | `shots/before-tub-finish.png` |
| Backsplash | — | `shots/before-backsplash-finish.png` |
| Plan-linked (Bath) | `shots/before-linked-cuts.png` | `shots/before-linked-finish.png`, `-overhead` |

## What makes it look unreal or unhelpful

1. **Flat, grey light.** One hemisphere + one directional light on `MeshLambertMaterial`, no
   tone mapping, no environment. Finish "Warm white" `#F2EFE9` (242, 239, 233) is drawn
   **(183, 181, 176)** square-on on the back wall (sampled) — 25 % darker, so every white tile
   looks like grey concrete. Side walls drop to (134, 132, 128). Cuts "full" `#8FB3D9` comes out
   (107, 135, 163).
2. **Joints don't read as grout.** Tiles stand 8 mm proud of a backing plane at 0 mm; the 2 mm
   joint is a slot 8 mm deep whose sides are tile colour × 0.8. Square on you see a hairline of
   dark side band, not the grout colour; from an angle the joint vanishes. On receding walls the
   lines break into dashes (sub-pixel slots, aliasing at grazing angles).
3. **No tile edges.** Factory edges of real tile are eased and catch light; here every tile is a
   flat slab with a hard edge, so a wall reads as one painted sheet with pencil lines.
4. **No shadow or contact.** No shadows at all: inside corners and the floor/wall junction have no
   darkening, walls float, nothing says where the light comes from.
5. **The valve plate is a dark ellipse.** The only `MeshStandardMaterial` (metalness 0.6) with no
   environment to reflect renders near black.
6. **The niche is a flat brown box** (Lambert `#6B665E`), no depth cue.
7. **Openings are black holes.** The backing has no thickness: a door in a linked run shows the
   background through a cardboard edge; no jamb.
8. **No room.** A dark void round a stall: no wall above the tile, no floor beyond the footprint.
   The plain floor under a free-standing run is a near-black slab (`#3A3833`) that reads as a hole.
   The **tub surround stands on the floor with no tub**, the **backsplash stands on the floor with
   no counter** — an 18 in strip above a huge empty floor (`before-backsplash-finish.png`).
9. **Labels in Finish.** "Wall 1/2/3" pills sit over the Finish view and go into Save image; a
   homeowner does not need them.
10. **Photos darkened like colours** — textures are sRGB (right) but the light is uncalibrated.
11. **Camera:** presets are fitted and fine; orbit has no damping (jerky on touch), no double-*tap*
    reset (only `dblclick`), and the backsplash Front view looks down at a large empty floor.
12. **No floor in 3D.** The floor — the app's main surface — has only the flat canvas; a plan room
    cannot be seen standing, nor a whole plan.

## Baselines (before any change)

- Tests: geometry 442, client 104, server 46 = **592**. `plan-perf.test.ts` (deriveFloors < 8 ms)
  failed once in the full parallel run and passes alone (3.5 ms): an existing timing flake under
  machine load, not touched here.
- `npm run build:client`, gzip: **App 227.70 KB**, **index 46.62 KB** (the main entry);
  three.js `scene` chunk 126.65 KB, `WallRun3D` 8.99 KB, `thumbnail` 0.74 KB.

## Research

**How tile visualisers present tile.** Roomvo works from a photo of the user's room or a demo room:
tile is mapped onto the floor, wall, backsplash or shower in perspective, on phone or desktop, no
app ([Roomvo tile](https://get.roomvo.com/solutions/visualizer-tile-retailers/),
[walls](https://get.roomvo.com/product-room-visualizer-walls/)). DomuS3D / TilePlanner (Maticad)
are CAD tools: plan + elevations + quantities, grout size and colour per tile, photoreal stills via
V-Ray ([DomuS3D features](https://maticad.com/en/domus3d/features),
[TilePlanner brochure](https://www.cersaie.it/media-files/ce/3553/files/872/TilePlanner_Brochure_EN_2022.pdf)).
Ceramic 3D: a real-time photoreal room with instant render. Common thread: **a room** round the
tile (walls, floor, fixtures), **grout in its own colour**, **soft daylight**, and **a still image
to hand over**. None is an installer's cut view; ours keeps Cuts as the working mode.

**three.js techniques cheap enough for a phone:**
- `RoomEnvironment` + `PMREMGenerator.fromScene` → `scene.environment`: a procedural studio as
  image-based light, no HDR download; PBR materials read it; dispose both after use
  ([RoomEnvironment](https://threejs.org/docs/pages/RoomEnvironment.html),
  [PMREMGenerator](https://threejs.org/docs/pages/PMREMGenerator.html)).
- Tone mapping: ACES shifts hues; AgX is more neutral but desaturates; both are for HDR light, not
  flat LDR swatches ([AgX thread](https://discourse.threejs.org/t/is-agx-tonemapping-implemented-correctly/60609),
  [overview](https://discourse.threejs.org/t/tone-mapping-overview/75204),
  [env washes out colours](https://discourse.threejs.org/t/update-to-latest-threejs-scene-environment-hdr-washes-out-all-colors/42572)).
  → Finish needs a *measured* swatch-fidelity check; Cuts stays untoned.
- Device pixel ratio is the biggest lever on phones: cap it (≈1.5 mobile, 2 desktop), lower it
  when frames drop ([codrops 2025](https://tympanus.net/codrops/2025/02/11/building-efficient-three-js-scenes-optimize-performance-while-maintaining-quality/),
  [DPR cap](https://salivity.github.io/three.js/article/three-js-mobile-performance-limit-device-pixel-ratio)).
- Draw calls: tiles are already merged into one buffer per colour bucket (020) — better than
  instancing for irregular cut pieces; keep it.
- Shadows: commonly off on mobile; static scenes bake
  ([forum, mobile practice](https://discourse.threejs.org/t/what-are-your-best-practices-for-keeping-three-js-scenes-performant-on-mobile-devices/95775)).
  → one directional shadow map, Nice only; the scene is static and renders on demand.
- SSAO/SAO/GTAO need an `EffectComposer`; GTAO is better and dearer than SSAO; SAO users report fps
  falling to 35–45 % ([GTAOPass](https://threejs.org/docs/pages/GTAOPass.html),
  [SSAOPass](https://threejs.org/docs/pages/SSAOPass.html),
  [SAOPass fps](https://discourse.threejs.org/t/saopass-fps-drop-other-questions/28109)).
  → no post-processing: it would break render-on-demand, Save image and the thumbnail path.
- Anti-aliasing: MSAA via `antialias: true` needs no composer (FXAA would). Keep MSAA; Save image
  supersamples by rendering larger.

## Conclusions that shape the design

- Calibrate Finish: PBR + RoomEnvironment + tone mapping, tuned so a square-on white tile is within
  a few levels of its swatch — a measured check.
- Cuts stays an installer's diagram: untoned, the flat view's colours.
- Grout as a surface just below the tile face, in its 019 colour; tile edges eased in the shader
  from the tile's own UVs (factory edges eased, cut edges sharp — as real tile).
- A room round the tile: painted wall above, jambs in openings, a real floor, no labels in Finish;
  fixtures only where the data says so.
- Floors in 3D from the plan's own wall footprints, each room's own layout and cut-outs.
