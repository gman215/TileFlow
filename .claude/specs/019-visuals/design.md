# 019 — Visuals · Design

## Idea

A **look** is data about a tile product, like 012's box size: it lives beside the layout, never in
it. The engine keeps laying tiles exactly as before; each renderer picks a fill per tile from
`(look mode, tile.isFull, tile.variant, the product's finish)`. Cuts mode is the existing palette,
untouched.

```
store.finishes ──finishFor(key)──▶ ResolvedFinish {light, dark, grout}   client/src/utils/finish.ts (pure)
   ▲  (product key + surface)                │
   │                                          ├─▶ TileCanvas / WallRunView  (Konva fill or fillPattern*)
TilePanel ▸ Look section                      ├─▶ three/scene.ts            (material colour / map, backing = grout)
   (picker, palette, photo, grout swatches)   └─▶ SetOutSheet / WallRunPage (SVG fills when "Finish look")

store.look: 'cuts' | 'finish'   ← one switch: canvas pill, 3D chips (was wall3d.mode)
```

## Data

```ts
// client/src/utils/finish.ts
export interface TileFinish {
  color: string;            // the tile (light tiles of a checkerboard)
  texture?: string;         // id into FinishState.textures
  color2?: string;          // checkerboard dark tiles
  texture2?: string;
  grout?: string;           // '#rrggbb'
}
export interface FinishState {
  /** keyed by finishKey(): productKey for a floor, 'w:' + productKey for a wall */
  tiles: Record<string, TileFinish>;
  /** id → 'data:image/jpeg;base64,…' — stored once however many products use it (AC-5.4) */
  textures: Record<string, string>;
}
export const DEFAULT_FINISH = { color: '#F2EFE9', color2: '#5F6368', grout: '#8E8C88' };  // 020's FINISH_COLOURS / GROUT
```

- **Key.** `finishKey(tile, surface)` = `productKey(tile)` on a floor and `w:` + `productKey(tile)`
  on a wall (AC-1.5). 012 keys box sizes by size only — right for buying (the same carton) but a
  bathroom very often has the same size in two colours on floor and walls, so a look adds the
  surface. Two floor rooms with the same size share a look; that is the stated limit.
- **Texture ids** are an FNV-1a hash of the data URL (8 hex chars), so the same photo picked twice
  is one entry; unreferenced textures are pruned whenever a finish changes.
- **Not in `TileConfig`.** `tileConfig` is posted to the worker on every debounce, copied into
  undo history and `aiSnapshot`, sent to the AI routes and mapped to Prisma columns. A look in it
  would recompute layouts on a colour change and put base64 images in Gemini prompts
  (Constitution VII). Keeping it out is what makes AC-6.1 and AC-6.2 true by construction.

## Pure helpers (`client/src/utils/finish.ts`, tested in `client/tests/finish.test.ts`)

| Function | What |
|---|---|
| `TILE_PALETTE` | 12 named common tile colours |
| `groutSwatches(tileHex)` | `{ match, mid, contrast }`: match = tile mixed 25 % toward black; mid = `#8E8C88`; contrast = `#3B3A38` when the tile's relative luminance > 0.4, else `#ECEAE5` |
| `finishKey(tile, surface)` | as above |
| `resolveFinish(state, key)` | fills defaults: `{ light: {color, image?}, dark: {color, image?}, grout }` with texture data URLs resolved |
| `setFinishIn(state, key, patch)` | immutable update + prune of unreferenced textures |
| `textureId(dataUrl)` | FNV-1a 32-bit, hex |
| `averageHex(rgba)` | mean of opaque pixels → `#rrggbb` |
| `validFinishes(raw)` | the load guard: keeps only well-formed keys/colours/JPEG data URLs within caps (mirrors the server) |
| `hexLuminance`, `mixHex` | colour arithmetic |

Browser-only, in `client/src/utils/finishImage.ts`: `prepareTexture(file)` → reuses
`downscaleToJpeg` from `utils/image.ts` with `maxEdge 256, quality 0.8, maxBytes 100 000`, then
draws the result on a 16 × 16 canvas to read `averageHex`. Its decode error message is replaced with
one about tile photos.

## Texture frame (`packages/geometry/src/finish/texture.ts`, tested)

```ts
export interface TextureFrame { origin: Vec2; u: Vec2; v: Vec2; w: number; h: number }
export function textureFrame(original: Polygon): TextureFrame;
export function textureUV(f: TextureFrame, p: Vec2): [number, number];   // (0,0)…(1,1) over the tile
```

- `u` runs along the tile's **long** side (for a 4-vertex tile, the longer of its first two edges;
  for a hexagon, its first edge); `v = (−u.y, u.x)` — a quarter turn the way canvas rotation turns,
  so a Konva pattern rotated by `atan2(u)` lays its x along `u` and its y along `v`.
- `origin`, `w`, `h`: the tile's bounding box in that frame (min projections), so it covers any
  convex tile, rectangle or hexagon.
- 012's `tileAxes` (in `cuts/index.ts`) matches sides to the product's width/height and does not
  promise a handedness; the texture needs a right-handed frame and the long side, and `cuts/` is
  015's file, so this is a separate 30-line function rather than a change there.

**Canvas (Konva)** — for an image `iw × ih` px: landscape → `fillPatternX/Y = origin`,
`fillPatternRotation = deg(atan2(u))`, `fillPatternScale = (w/iw, h/ih)`. A portrait photo is turned a
quarter so its long side still follows `u`: rotation + 90°, origin moved to `origin + u·w`, scale
`(h/iw, w/ih)`. In `WallRunView`, whose points are already in screen px, the same numbers are
multiplied by the view scale and offset.

**3D** — `runMeshData` and `floorMeshData` emit `uvs` (2 per vertex) for tile faces from
`textureUV(textureFrame(tile.original), p)` in the panel/room's own 2D frame. Portrait photos get
`texture.rotation = π/2` about the centre.

## Rendering

### Store

- `look: 'cuts' | 'finish'`, `setLook` — per-browser preference (`readPref`/`writePref`, like
  `showCutLabels`). Replaces `wall3d.mode`; `WallRun3D` reads `look`.
- `finishes: FinishState`, `setFinish(key, patch | null)`. Not undoable, not in `aiSnapshot`,
  restored by `loadPlan` (added to `SavedPlanProject`) and by the single-room load.

### Floor canvas (`TileCanvas.tsx`)

- The left pill gains a **Cuts | Finish** segmented switch; in Finish the legend shows the tile
  swatch(es) and the grout swatch.
- `TileShape` gets one extra prop, `fill: TileFill`, computed by the parent per layout (memoised on
  `layout, look, finish, images, textured`): `{ color }` or `{ color, image }`. Cuts passes today's
  colours, so Cuts renders exactly as before (AC-6.3). In Finish the stroke is dropped (grout is the
  floor showing through the real gaps, AC-2.2) unless edit mode is on.
- Floor fill (`ROOM_FILL_COLOR`) becomes the grout colour of that room's product in Finish; plan
  rooms each resolve their own key from their settings.
- **Performance (AC-6.4).** `useTextureImages(ids)` keeps a module-level `Map<dataUrl,
  HTMLImageElement>`: each photo decoded once for the session, shared by every shape (Konva caches
  each shape's `CanvasPattern`). A tile is drawn with its photo only when `min(tile w, h) × scale ≥
  14 px` and the view holds ≤ 4 000 tiles; otherwise its flat colour (the photo's average). The
  check is a single boolean for the whole layer, so zooming across the threshold re-renders once,
  not per tile.

### Wall elevation (`WallRunView.tsx`)

Same as the floor, using the run's key (`w:` surface): panel backgrounds in grout colour, tiles in
look, no stroke in Finish.

### 3D (`three/scene.ts`, `WallRun3D.tsx`, `thumbnail.ts`)

- `buildRunObject(walls, look, palette, ledger)` and `buildFloorObject(...)` take a
  `Palette3D = { light: {color, image?}, dark: {...}, grout }` (from `resolveFinish`). Finish:
  face material colour = look colour, `map` = a `THREE.Texture` from the cached image
  (`colorSpace = SRGB`); with a map the colour is white so the photo is not tinted; backing material
  = grout. Cuts: today's palette, no map, backing `GROUT` as before.
- `setLook(look, palette)` repaints in place (AC-3.4). Textures are owned and disposed with the
  object, so `renderer.info.memory` returns to 0 on close (020 AC-9.3).

### Set-out sheet (`SetOutSheet.tsx`, `WallRunPage.tsx`)

- A **Finish look** checkbox in the sheet's toolbar (session state, initialised from `look`).
- On: room polygon / panel background filled with grout, tiles with the look colour (a photo's
  average colour — per-tile `<pattern>`s on a 2 000-tile room bloat the print DOM for little gain
  on paper), the tile outline drawn as today's hairline but in the grout colour (a true 3 mm joint
  is 0.06 mm at 1:50, so without it the tiles would merge into one block); cut letters and start-line labels get a white halo
  (`stroke="#fff" paintOrder="stroke"`); settings rows "Tile colour" and "Grout colour" with
  swatches and the guide note. Off: unchanged.
- The run's 3D thumbnail is rendered in the sheet's look.

## Persistence

- Prisma: `Project.finishes Json?` — `{ tiles, textures }`, null when nothing chosen.
- Server Zod (`validation.ts`):
  ```ts
  const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
  const key = /^(w:)?(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/;
  finishes: z.object({
    tiles: z.record(z.string().regex(key), z.object({ color: hex, texture: tid.optional(), color2: hex.optional(), texture2: tid.optional(), grout: hex.optional() }).strict()).refine(≤ 50 keys),
    textures: z.record(z.string().regex(/^[0-9a-f]{8}$/), z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).max(100_000)).refine(≤ 20 entries),
  }).nullish()
  ```
  Worst case 20 × 100 KB = 2 MB, inside Express's 10 MB body limit.
- `routes/projects.ts` create/update with the `Prisma.DbNull` pattern; `api/client.ts` types;
  `useProjectActions` saves `finishes` (null when empty) and loads it through `validFinishes` on both
  paths.

## Decisions

| Decision | Why |
|---|---|
| Grout colour and width as first-class controls, with *Match / Mid grey / Contrast* quick swatches, and a "screen colour is a guide" note | Homeowner-visualizer research: retail tools treat grout as a core control — Roomvo (https://get.roomvo.com/solutions/visualizer-tile-retailers/), MSI's multi-surface visualizer (https://msisurfaces.com/multi-surface-visualizer), Wizart's adjustable grout width and colour (https://wizart.ai/blog/adjustable-grout-width-and-color), Daltile's Stylizer — and all caution that on-screen colour is approximate. Three swatches cover the decisions a client actually makes (hide the joint, neutral, outline every tile). |
| Look outside `TileConfig` | No recompute on a colour change, nothing new in AI requests (AC-6.1, 6.2). |
| Keyed by product size + surface | Box sizes (012) are per size; a look must also tell floor from wall. |
| Grout = the background showing through real gaps | The engine already leaves joint-width gaps; nothing to draw, always to scale. |
| One `look` switch, per browser | Installer and client views must never disagree; installers keep Cuts by default. |
| Photo ≤ 256 px JPEG, stored in the project | A tile photo is seen at tile size; 256 px is crisp up to ~1 m on screen and keeps a project with 20 photos ≤ 2 MB. |
| Flat colour under 14 px / over 4 000 tiles | Pattern fills cost per pixel and per shape; below that size a photo reads as its average anyway. |
| Average colour on paper | Print DOM size; a photo on a 1:50 drawing is a few mm. |
| Own texture frame, not `cuts/tileAxes` | Needs right-handedness and the long side; leaves 015's file alone. |

## Testing in a headless browser

Playwright-core (npx cache) drives Chromium with SwiftShader (`--use-angle=swiftshader
--enable-unsafe-swiftshader`) against `vite` and the Express server on their own ports and a
separate database `tileflow_019`. Scripts read canvas pixels to prove colours (grout pixels between
tiles, tile pixels), upload a generated PNG as a tile photo, time pan frames with
`requestAnimationFrame`, inspect `/api/ai/*` request bodies, and throttle with CDP for slow 3G.
