# 024 — 3D Visuals · Design

## Idea

020 drew the run's own layout as triangles (`runMeshData`) and lit it plainly. 024 keeps that
rule — **the same layout, not a new one** — and changes three things:

1. **How it is lit and shaded** (client only): calibrated PBR in Finish, an environment, a key light
   with soft shadows, recessed grout, eased factory edges.
2. **What stands round it** (pure geometry, tested): painted wall, jambs, a tub or counter where a
   run stands on one, and — new — **floors in 3D** with their walls, doorways and cut-out blocks.
3. **How it is driven** (client): damping, touch, quality levels, Save image, proposal pictures.

```
packages/geometry (pure, tested)                         client/src/three (lazy chunk)
  walls/mesh.ts     runMeshData  + groutRecess, jambs,     look.ts      renderer, colour, light rig,
                    per-vertex tile size (edge easing)                  environment, quality, materials
  walls/room.ts     upperWall, baseFixture (tub/counter)   scene.ts     run + floor objects (020) on look.ts
  scene3d/floor.ts  floorTiles, floorGrout, planShell,     WallRun3D    + base, sheen, quality chips, damping
                    cutoutBlocks, floorPresets             Floor3D      new: room / whole plan, tips, presets
                                                           controls.ts  damping loop, double-tap, touch
                                                           thumbnail    + floorThumbnail (proposal)
```

## D1 — Finish: PBR, environment, Neutral tone mapping; Cuts untouched

- Finish materials are `MeshStandardMaterial` (metalness 0) lit by `scene.environment` =
  `PMREMGenerator.fromScene(new RoomEnvironment())` plus one directional key light.
- **Tone mapping: `THREE.NeutralToneMapping`** (Khronos PBR Neutral, in three r162+). It is made
  for product colour: base colours up to ~0.8 pass through almost unchanged and only highlights are
  compressed — unlike ACES (hue shift) or AgX (desaturates). That is what AC-1.1 needs: a homeowner
  is choosing a colour. Exposure is tuned against the measured swatch check, not by eye.
- Output `SRGBColorSpace` (three's default since r152); photo textures `SRGBColorSpace`, mipmaps,
  anisotropy up to 8 (Nice).
- **Cuts keeps 020's look:** `MeshLambertMaterial`, `toneMapped: false`, the 020 hemisphere +
  directional intensities, no environment (Lambert ignores `scene.environment`). Switching look
  swaps materials and the light rig's intensities; no rebuild.
- Gloss / Matte (AC-1.3): roughness 0.16 / 0.62. Metal trim: metalness 0.85, roughness 0.35 — with
  an environment it reads as metal (findings #5).

## D2 — Grout below the face, not at the wall

`MeshOptions.groutRecess` (default 1.5 mm). The backing (grout surface) is drawn at
`tileThickness − groutRecess` instead of 0; tile side bands run from there to the face. Square on,
the joint shows the grout colour; from an angle a 1.5 mm lip reads as a joint (findings #2). The
niche returns and opening jambs start at the backing's level so no gap opens at their edges. The
floor uses the same numbers (`floorTiles` + `floorGrout`). Drawing only — no figure moves.

## D3 — Eased factory edges in the shader, from the tile's own UVs

Insetting piece outlines (a geometric bevel) fails on notched (concave) pieces and on shave cuts
under 0.5 mm. Instead the face carries, per vertex, its tile's photo UV (019, (0,0)…(1,1) across
the *uncut* tile) and a new `sizes` attribute (the tile's extent in mm along u and v; 0 for
non-quad tiles such as hexagons). The fragment shader (`onBeforeCompile` on the Standard material)
computes the distance in mm to the nearest *uncut* edge; within 2.5 mm it darkens the colour (to
0.78) and lowers roughness, which reads as a cushioned edge catching the light. A cut edge is in
the middle of the uncut tile's UV range, so it stays sharp — as on a real cut tile. `tiles` and
`triTile` are unchanged (picking, AC-3.1 of 020).

## D4 — Per-tile tone variation

Finish + Nice: a vertex colour per piece, `1 ± 0.03` from a hash of `(panel/room, tileId)` — fixed,
so a refresh does not shimmer. Off in Cuts and Fast.

## D5 — A room round a run (`walls/room.ts`)

- `upperWall(frames, ceiling)`: per panel, the wall from its top to `ceiling` (2440 mm or the
  tallest panel) as painted wall, wound to face the room; and a `ceiling`-high strip either side of
  a standalone run is **not** drawn (no invented walls).
- Jambs: every opening (window, door, cut-out) gets four returns 100 mm deep (an interior wall's
  depth) from the backing level back — `FeatureSolid.role = 'jamb'`.
- `baseFixture(frames, base)`: **tub** — the area the walls enclose (a U closes across its opening,
  as `footprintSolid` does), or a 760 mm strip, extruded to 380 mm; **counter** — a 610 mm-deep
  strip in front of each panel, extruded to 870 mm (cabinet) plus a 30 mm top. The run is lifted by
  the base height in the client (group `position.y`), so the run's own frames, presets maths and
  tests are untouched; presets are lifted by the same amount.
- Where it is stored: per browser, `localStorage['tileflow.run3dBase']` keyed by run id, and the
  Tub surround / Backsplash presets write Tub / Counter when added (D9).

## D6 — Floors in 3D (`scene3d/floor.ts`)

- `floorTiles(layout, origin, opts)`: like 020's `floorMeshData` (which stays for the run's floor),
  plus side bands from the grout level to the face, `sizes`, and `tiles[i] = {roomKey, tileId,
  piece}` for the tip (the floor cut list's `pieceKey`).
- `floorGrout(outline, origin)`: the room's tile boundary (outline) as one polygon at the grout
  level; cut-outs are covered by their blocks, free-standing walls by their walls.
- `planShell(plan, { height })`: every plan wall's footprint from `wallGeometry(plan, 'finish')`
  (009's mitred solids, the plan's real thicknesses) extruded to `height` (ghost **1100 mm**;
  full = 009's framing height). Openings split a wall along its axis: a door (or cased opening) is
  a gap up to its rough height (so at ghost height a gap), a window keeps the wall below its sill
  and above its head. Caps (junction fillers) extruded too.
- Single room: `planFromRoom` (008's adapter, the outline's edges become finish faces with a 2×4
  wall outside) → `planShell`. It changes nothing in the store.
- `cutoutBlocks(holes, origin, height = 900)`: each of the room's own cut-outs extruded to 900 mm,
  a neutral block (a polygon has no kind — island, tub and column look the same; documented).
  `derived.holes` lists free-standing walls first; only `room.holes` become blocks.
- `floorPresets(outline, doors)`: **Doorway** — 1600 mm eye height, from the first door's middle
  stepped 300 mm inside, looking at the room's far centroid; with no door, from the longest wall's
  middle; **Corner** — 45° from the first convex corner; **Overhead** — above the centroid, fitted.
- **Whole plan (dollhouse):** every room with a layout, each with its own look; `planShell` once.

## D7 — The floor view (`client/src/three/Floor3D.tsx`, lazy)

- Store: `floorView: 'flat' | '3d'` beside `wallView` (localStorage, try/catch), and
  `floor3d: { scope: 'room' | 'plan' }` (session).
- Entry: one **3D** button in TileCanvas's Look pill; `CanvasStage` renders `FloorView3D` (a tiny
  wrapper with `React.lazy`, Suspense "Loading 3D…", and the WebGL check) instead of TileCanvas when
  `floorView === '3d'`. Leaving 3D is the same button in Floor3D's toolbar ("Flat"). Keeps the
  edits to TileCanvas/CanvasStage to a few lines (023 works in the sidebar, Start card and hint bar).
- Data: single room → `layout` + `room` + `tileConfig`; plan → `roomLayouts`, `roomOrigins`,
  `derived`, `plan` — the same the canvas reads; rebuilt only when they change.
- Tips: `buildCutList(layout, tileConfig, system)` per room; hover (mouse) or tap (touch) in Cuts;
  highlight every piece with that label as in 020.

## D8 — Camera, damping, touch (`client/src/three/controls.ts`)

- `OrbitControls.enableDamping = true`, factor 0.12. Damping needs `update()` every frame while
  moving: a rAF loop starts on `start`/wheel and **stops when two successive updates change
  nothing** (`controls.update()` returns false). An idle view draws no frames: `__tileflow3d.frames`
  counts renders for the check.
- Touch: OrbitControls' defaults (`ONE: ROTATE`, `TWO: DOLLY_PAN`) do the gestures; the canvas has
  `touch-action: none`. Double tap: two `pointerup`s within 300 ms and 24 px (dblclick is not
  reliable on touch); a single tap without movement picks a tile (tip shown for 3 s).

## D9 — No new saved fields

The server's `FinishesSchema`, the wall-run schema and the proposal schemas are `.strict()`; a new
field there makes every save of an older server a 400. So the new choices are **per browser**:

| Choice | Where | Default |
|---|---|---|
| Run stands on (Floor/Tub/Counter) | `localStorage tileflow.run3dBase` by run id | preset (Tub surround → Tub, Backsplash → Counter), else Floor |
| Gloss / Matte | `localStorage tileflow.sheen` by finish key | wall Gloss, floor Matte |
| Fast / Nice | `localStorage tileflow.quality3d` | auto (D10) |
| Floor Flat / 3D | `localStorage tileflow.floorView` | Flat |

Putting the first two in the project is a decision for the owner (it needs the server schemas).

## D10 — Quality

`auto` resolves on mount: Fast if `matchMedia('(pointer: coarse)')`, or no WebGL2, or no
`OES_texture_float_linear`/`EXT_color_buffer_float`; else Nice. While orbiting, a 1 s window of
frame times averaging > 33 ms drops auto to Fast once (never back up by itself). Manual choice
wins and is remembered.

| | Fast | Nice |
|---|---|---|
| Pixel ratio | ≤ 1.5 | ≤ 2 |
| MSAA | on | on |
| Shadow map | none | 2048², PCFSoft, key light only |
| Tile variation | off | on |
| Texture anisotropy | 1 | ≤ 8 |

## D11 — Save image and pictures

- Finish: render at 3× (long side ≤ 4096), labels hidden, background `#F4F3F0`; Cuts as 020 (2×,
  dark background). Same function for walls and floor (`look.ts saveView`).
- `floorThumbnail(state)` in the lazy chunk; `wallPictures` (022) fills its free slots with the
  active floor room in 3D (Corner, Finish — built inside the lazy chunk, so `planFloorScene` stays out of the main bundle), named "<room> floor". The JPEG step (`encode`) is
  unchanged; the check asserts the size under `MAX_PICTURE_CHARS`.

## Performance budget

| Item | Budget | How checked |
|---|---|---|
| Floor 3D data, 3,000 tiles | < 150 ms | vitest timing (Node) |
| Run 3D data, ~15,000 pieces | < 500 ms (020) | vitest timing |
| Triangles, 3,000-tile floor | ≈ 3,000 × (2 face + 8 side) ≈ 30 k | `renderer.info` |
| Draw calls | ≤ 4 buckets × (face + side) + grout + shell + blocks ≈ 12 per room | `renderer.info` |
| Frame (orbit), mid phone | ≥ 30 fps on Fast | **real device only** — SwiftShader numbers are relative |
| Main bundle | +≤ 5 KB gz | build output |

## Decisions

| Decision | Why |
|---|---|
| Neutral tone mapping, not ACES/AgX | Keeps swatch colours (a homeowner choosing a colour), compresses only highlights. |
| Cuts stays Lambert, untoned | It is a diagram matching the flat view (020 AC-3.2); realism there would mislead. |
| Bevel in the shader from UVs | Geometric insets break on notched and sliver pieces; UVs also leave cut edges sharp, as in life. |
| Grout recess 1.5 mm | Real grout is struck slightly below the face; enough lip to read, no depth to hide the colour. |
| One shadow map, no SSAO / composer | Composer breaks render-on-demand, Save image and the thumbnail; SSAO halves phone fps. |
| Merged buffers, not instancing | Cut pieces differ in shape; 020's per-bucket buffers are already one draw call each. |
| Ghost walls at 1100 mm | You see the floor and still read the room, doors and thickness. |
| Cut-out blocks 900 mm neutral | No kind stored; counter height reads as an island/vanity, and says "not tiled". |
| Per-browser choices (D9) | No schema change, no risk to saves; promotion to project data is the owner's call. |
| No new dependency | `RoomEnvironment`, `OrbitControls` are in `three/examples/jsm`, inside the lazy chunk. |
