# 020 — Wall Runs in 3D · Design

## Idea

The run's layout is already computed per panel, in each panel's own 2D coordinates (014:
`RunLayout.panels[i].result`, panel-local, y down from the panel top). Folding needs only a
**frame per panel** — where its bottom-left corner stands and which way its along and up axes
point. Every tile vertex then maps to 3D with one affine step; nothing is laid again.

```
WallRun ──resolveRun──▶ run (plain)        014, unchanged
   │                       │
   │                runSurfaces / runLayouts[run.id]     014, unchanged
   ▼                       ▼
foldRun(run, surfaces, plan?, derived?)  ──▶ PanelFrame[]          packages/geometry/src/walls/fold.ts  (pure)
                           │
runMeshData(layout, surfaces, frames, opts) ──▶ MeshBuckets          packages/geometry/src/walls/mesh.ts  (pure)
                           │      positions / indices / tile ids per material bucket
                           ▼
WallRun3D (three.js, lazy chunk)  ──▶ BufferGeometry per bucket, features, floor, camera   client/src/three/
```

Engine-side pieces stay pure and unit-tested (Constitution I: the engine owns every number); the
client only turns arrays into GPU buffers.

## World space

Right-handed, **y up**, millimetres. Plan space (x right, y down on screen) maps to world as
`(x, 0, y)` — plan y becomes world z, so a plan seen from above (camera at +y looking down) reads
as it does on screen.

## Folding (`walls/fold.ts`)

```ts
export interface PanelFrame {
  panelId: string;
  /** World position of the panel's bottom-left corner (as you face it) */
  origin: Vec3;
  /** Unit vector along the panel, left → right as you face it */
  along: Vec3;
  /** Unit vector toward the viewer (out of the tiled face) */
  normal: Vec3;
  width: number;
  height: number;
}
export function foldRun(run: WallRun, surfaces: RunSurfaces, plan?: Plan | null, derived?: DerivedFloors | null): PanelFrame[];
export function toWorld(f: PanelFrame, x: number, yUp: number, out = 0): Vec3;  // out = offset along normal
```

- **Standalone** (no panel linked): panel 0 at origin, `along = +x`, `normal = +z`. At each corner
  to the next panel, with `a`, `n` the current panel's along and normal:
  - inside: `along' = n`, `normal' = −a` (the next wall comes toward the viewer)
  - outside: `along' = −n`, `normal' = a`
  - next `origin = origin + a · width`.
  Up is always `+y`.
- **Linked** panel: `planFace` (014) gives start/along in plan space; `origin = (start.x, 0,
  start.y)`, `along = (a.x, 0, a.y)`, `normal` = the viewer's side, `(−a.y, 0, a.x)` turned toward
  the room (014's `toward` rule). Unlinked panels in a partly linked run chain from the previous
  panel as in the standalone rule; a lost link falls back to the same.
- Restart corners do not enter (AC-2.4).

`toWorld(f, x, y)` for a panel-local engine point (x, y down from the top):
`origin + along·x + up·(height − y) + normal·out`.

## Mesh data (`walls/mesh.ts`)

```ts
export type Bucket = 'full' | 'cut' | 'full-dark' | 'cut-dark';
export interface MeshBucket {
  positions: Float32Array;   // xyz per vertex
  indices: Uint32Array;      // triangles
  /** Per triangle: index into `tiles` — for picking (R7) */
  triTile: Uint32Array;
}
export interface RunMesh {
  buckets: Record<Bucket, MeshBucket>;
  /** One entry per drawn piece: which panel, which tile, which piece */
  tiles: { panelId: string; tileId: number; piece: number }[];
  /** World-space outlines for features (openings, niche box, plates) and the ledger line */
  features: FeatureSolid[];
  ledger?: Vec3[][];         // one segment per panel tall enough
  bounds: { min: Vec3; max: Vec3 };
}
export function runMeshData(layout: RunLayout, surfaces: RunSurfaces, frames: PanelFrame[], opts: { tileThickness: number }): RunMesh;
```

- **Triangulation:** tile pieces are small polygons (≤ ~20 vertices) that can be concave (a
  notched piece). A local ear-clipping routine (`walls/triangulate.ts`, ~60 lines, tested on
  convex, L, U and hexagon pieces) — no new dependency in the geometry package. Each piece is
  emitted as its face at `out = tileThickness` plus a thin side band so the grout gap reads from an
  angle (AC-3.3). Grout is not geometry: it is the wall surface showing between pieces.
- **Buckets** follow the flat view's colour logic (`isFull`, `variant`), so Cuts mode is four
  materials; Finish mode re-colours the same buckets (two tones for checkerboard).
- **Features** (`FeatureSolid`): window/door/cut-out → an opening (the wall surface is built with
  holes: each panel's backing is the panel rectangle minus its features, triangulated the same
  way); niche → five quads (back at depth 89 mm, four returns); valve → a 32-segment disc 6 mm
  proud; outlet → a plate 4 mm proud. Refused features (layout issues) → outline only.
- A drilled feature (014 `RunHole`) is not an opening in the backing; its plate sits on the tile.

Cost: one pass over pieces; at 15 000 tiles × ~6 triangles ≈ 90 000 triangles, well inside one
draw call per bucket.

## Client (`client/src/three/`, lazy)

- **Dependency:** `three` (exact version pinned, e.g. `0.169.0`), imported only from
  `client/src/three/**`. `OrbitControls` from `three/examples/jsm/controls/OrbitControls.js`. No
  react-three-fiber: the scene is small and imperative, and one dependency is easier to keep
  current than three.
- **Lazy load:** `WallRunView` renders `React.lazy(() => import('../../three/WallRun3D'))` only in
  3D mode, inside `<Suspense fallback="Loading 3D…">`. Vite splits it into its own chunk (AC-1.3,
  9.2); the build check asserts the main chunk's size against 014's.
- **WebGL check** before loading: create a canvas and ask for `webgl2` (then `webgl`); no context →
  the switch is disabled with the reason (AC-1.4).
- **`WallRun3D.tsx`** owns one `WebGLRenderer`, `Scene`, `PerspectiveCamera` (fov 50), hemisphere +
  directional light, and the controls. A `useEffect` keyed on `(layout, frames, mode, toggles)`
  rebuilds geometry via `runMeshData` and swaps buffers; old geometries and materials are
  `dispose()`d. Rendering is on demand: `controls.addEventListener('change', render)` and after each
  rebuild (AC-6.4). Resize via `ResizeObserver`. On unmount: dispose everything,
  `renderer.forceContextLoss()` (AC-9.3).
- **Camera** (*as built:* `walls/camera.ts` in the geometry package, `cameraPresets(frames)`): Front = from the opening's centre at eye height 1600 mm, distance to fit the run;
  Wall k = on `normal_k` from the panel centre, square on; Corner = 45° between the first inside
  corner's two normals; Overhead = above the bounds' centre. `OrbitControls.maxPolarAngle` keeps
  the camera above the floor (AC-6.1). Materials cull back faces: a preset or an orbit that ends
  up behind a wall sees through it — a dollhouse cutaway — while the wall being looked at is
  always seen from its tiled side.
- **Picking** (R7): `Raycaster` against the bucket meshes; `faceIndex` → `triTile` → `tiles[i]` →
  the 014 cut list (`buildRunCutList`'s `labelOf`, keyed `${panelId}:${tileId}:${piece}`). The
  highlight is a fifth material drawn over the matching triangles (index ranges cached per label).
- *As built (T5):* each wall is its own group (`runMeshData` called per frame), and before every
  frame a wall the eye is behind is hidden whole with its label — back-face culling alone hid
  the tile faces but left their edges as a ghost web.
- **Wall labels** (AC-6.3): small canvas-texture sprites above each wall's top centre.
- **Floor** (R5): linked run → the plan room's `roomLayouts[roomId]` tiles mapped with
  `roomOrigins[roomId]` into world `(x, 0, y)`, through the same bucket builder (a floor frame with
  `along = +x`, `normal = +y`); standalone → a grey plane over the footprint's bounds.
- **Save image** (AC-8.1): render once at 2× into an offscreen target, `toBlob('image/png')`,
  download as `<run-name>-3d.png`.
- **Sheet thumbnail** (AC-8.2): `renderThumbnail(run, layout, …)` in the lazy chunk returns a data
  URL from a hidden renderer; `WallRunPage` awaits it when the sheet opens. *As built:* it sits
  over the elevation (66 × 44 mm), which gives up that height — in the side column it pushed out
  rows that must stay; failure or no WebGL → nothing shown.

## Store

- `wallView: 'flat' | '3d'` — per-browser preference (localStorage, try/catch, like the sidebar
  width), not project content, not undoable.
- `wall3d: { mode: 'cuts' | 'finish'; floor: boolean; ledger: boolean }` — session state.
- No new project fields; the server and saved projects are untouched.

## Decisions

| Decision | Why |
|---|---|
| A view of the existing layout, not a 3D model | One source of truth; nothing to keep in sync; no new numbers (Constitution I). |
| Fold/mesh in the geometry package, three.js only in the client | The maths is testable without a GPU; the client stays a thin renderer. |
| Plain three.js, lazy chunk | Smallest dependency surface; the main bundle (832 KB) must not grow. |
| Own ear-clipping | Pieces are tiny; avoids a dependency in the pure package. |
| Read-only in 3D | Dragging on a curved, perspective view is imprecise; the flat view is where dimensions are exact. |
| Niche depth fixed at 89 mm | Matches a 2×4 stud bay; a per-niche depth belongs with tiled niches later. |
| Render on demand | A planning tool left open should not burn a laptop battery. |

## Testing in a headless browser

Chromium runs WebGL through SwiftShader with `--use-angle=swiftshader --enable-unsafe-swiftshader`.
Scripts read pixels from the canvas (`gl.readPixels` via `renderer.domElement.toDataURL`) to prove
something was drawn, count triangles from `renderer.info.render`, and launch a second browser with
`--disable-3d-apis` for the no-WebGL path.
