# 024 — 3D Visuals · Tasks

Each task: verify, tick with a *Verified* note of what was actually checked, commit
`024 Tn: …`. Screenshots in `shots/` (before) and `/tmp/…/agent024/shots` (working).

- [x] **T0 — Branch, findings, spec.** `git switch -c feat/024-3d-visuals 4170837`; baseline tests;
  before screenshots; `findings.md`, `requirements.md`, `design.md`, this file.
  *Verify:* branch printed; 592 tests (geometry 442, client 104, server 46) with the known
  plan-perf flake noted; screenshots looked at.
  *Verified:* HEAD `feat/024-3d-visuals` at 4170837; geometry 442/442 (plan-perf passes alone,
  failed once in the parallel run), client 104/104, server 46/46; 11 before screenshots viewed.

## Engine (pure, tested)

- [x] **T1 — Grout recess, jambs, tile sizes in the run mesh.** `walls/mesh.ts`: `groutRecess`
  option (backing and side bands from `t − recess`), niche returns from the backing level, `jamb`
  features (100 mm returns) for window/door/cut-out, per-vertex `sizes` on faces (0 for non-quad
  tiles). Same in `floorMeshData`.
  *Files:* `packages/geometry/src/walls/mesh.ts`, `__tests__/walls-mesh.test.ts`.
  *Verify:* tests — piece count/`triTile` unchanged; backing at `t − 1.5`; side bands span 1.5 mm;
  a window has 4 jamb quads 100 mm deep; `sizes` = tile w/h on a rectangle, 0 on a hexagon.
  *Verified:* geometry 445/445 (3 new: backing at 6.5 mm and side bands spanning 6.5–8 mm on a
  one-wall run; window jamb = 4 quads, area 96 in × 106.5 mm, pane kept, no jamb on a niche;
  `sizes` 600/300 on ½-offset, all 0 on hexagon, none on sides). Niche-area test updated for
  returns now starting at the grout level. Client tsc clean (jamb role drawn as wall), client
  104/104. Piece counts/`triTile` tests unchanged and passing.
- [x] **T2 — Room round a run.** `walls/room.ts`: `upperWall(frames, ceiling)`,
  `baseFixture(frames, 'tub' | 'counter')`, `BASE_HEIGHT`.
  *Files:* `packages/geometry/src/walls/room.ts`, `index.ts`, `__tests__/walls-room.test.ts`.
  *Verify:* tests — upper wall spans panel top → ceiling for each panel, nothing for a panel at
  ceiling; tub fills the shower U at 380 mm; counter is 610 mm deep in front of each panel.
  *Verified:* `walls-room.test.ts` 9/9: upper wall area = (30+60+30) in × (2440 − 72 in), faces
  each wall's normal, none at ceiling, lifted area right; tub rim + basin floor = 60 × 30 in
  footprint, basin = footprint − 70 mm rim, outer sides face out; counter top 2400 × 635, cabinet
  2400 × 610; L counter tops do not overlap; `extrude` outward for both windings; `insetConvex`
  null on an L and when too small. Geometry 454/454; client tsc clean.
- [x] **T3 — Floors in 3D data.** `scene3d/floor.ts`: `floorTiles`, `floorGrout`, `planShell`
  (doors gaps, window sill), `cutoutBlocks`, `floorPresets`, `roomScene` (single room via
  `planFromRoom`).
  *Files:* `packages/geometry/src/scene3d/floor.ts`, `index.ts`, `__tests__/scene3d-floor.test.ts`.
  *Verify:* tests — every floor piece emitted once with its tile id; a 2-room plan's shell has a
  gap at the door; a window keeps the sill wall; blocks only from `room.holes`; presets: Doorway at
  1600 mm inside the room; 3,000-tile floor builds < 150 ms.
  *Verified:* `scene3d-floor.test.ts` 8/8: L-room floor pieces = layout pieces, area equal, faces
  up at 8 mm, edges 6.5–8 mm; two-room plan shell max height 1100, no wall top over the door's
  middle but wall either side, sill wall top at 36 in, lintel underside at 84 in when full height;
  doorway into room A faces −x, presets doorway/corner/overhead with Doorway at 1600 mm inside A;
  blocks only from A's island (9 ft² top); single L-room walls lie outside the floor, island block
  1200 × 750; **3,000-tile floor scene 42.5 ms** (best of 3, Node). Geometry 462/462; client tsc
  clean. `PresetId` gained `'doorway'`.

## Rendering

- [x] **T4 — Shared look: renderer, colour, light, materials.** `three/look.ts` (renderer factory,
  Neutral tone mapping, PMREM RoomEnvironment, key light + shadow, quality profile, Finish
  Standard materials with sheen, edge-easing shader, tile variation, metal trim); `scene.ts`
  uses it; grout colours; labels hidden in Finish; thumbnail uses it.
  *Files:* `client/src/three/look.ts`, `scene.ts`, `WallRun3D.tsx`, `thumbnail.ts`.
  *Verify:* SwiftShader screenshots (shower/tub/backsplash/linked, Cuts+Finish) looked at; Warm
  white square-on within 12 levels; Cuts pixel matches 020's; `renderer.info.memory` → 0 on close.
  *Verified:* `t4check.cjs` (SwiftShader): Warm white on Wall 2 square on **(241, 236, 228)** vs
  (242, 239, 233), Δ5 (before: (183, 181, 176)); a `#2F4F6F` look renders (32, 75, 111) — still
  dark blue; Cuts full tile **(107, 135, 163)** = 020's; memory 19 geometries / 5 textures → 0 / 0
  after Flat (the PMREM render target had to be disposed as a target, not its texture). Looked at
  shower/tub/backsplash/linked in Cuts and Finish (`shots/t4-shower-finish.png`): soft key light
  with shadow, metal valve plate grey not black, door jamb in the linked run, labels gone in
  Finish, a close-up (`shots/t4-closeup.png`) shows joints in grout colour and cut edges sharp.
  Client tsc clean, client 104/104. Floor under a linked run still has no grout plane → T5.
- [x] **T5 — Room context and choices for runs.** Upper painted wall, jambs, tub/counter base
  (chip "On: Floor · Tub · Counter"), presets lifted; Gloss/Matte chip; per-browser storage (D9);
  the Tub surround / Backsplash presets default their base.
  *Files:* `client/src/three/WallRun3D.tsx`, `scene.ts`, `client/src/three/prefs.ts`,
  `client/src/store/tileFlowStore.ts` (addRun writes the base pref).
  *Verify:* screenshots — tub under the tub surround, counter under the backsplash; gloss vs matte
  visible; reload keeps choices.
  *Verified:* `t5check.cjs`: a new Tub surround opens On = Tub with a `tub` mesh; Gloss/Matte
  sets the tile faces' roughness (0.07 / 0.62); choosing Counter draws `counter-top`; base and
  sheen land in `localStorage` keyed by run id / finish key (a fresh mount reads them back —
  `useState(() => runBase(run.id))`). Gloss vs matte differ by > 8 levels on 13.6 k pixels (white
  tile: the sheen shows mostly at grazing angles, as on real white glaze). Looked at
  `shots/t5-tub-finish.png` (tub with rim and basin, painted wall to the ceiling),
  `t5-backsplash-finish.png` (counter, cabinet, wall above), `t5-linked-finish.png` (floor joints
  now in grout colour over a grout surface). T4 check re-run: Warm white Δ4, Cuts unchanged,
  memory → 0. Client tsc clean, 104/104. Thumbnail uses the same room/base/floor.
- [x] **T6 — Camera: damping, touch, double tap, idle = 0 frames.** `three/controls.ts`.
  *Files:* `client/src/three/controls.ts`, `WallRun3D.tsx`.
  *Verify:* Playwright: drag → frames drawn then stop; 2 s idle → 0 frames; touch emulation
  (hasTouch) double tap → Front; keys 0–9, presets, cutaway, tips still work.
  *Verified:* `t6check.cjs`: after a mouse drag the camera keeps easing (+24 frames in 400 ms,
  moved) then stops — **0 frames over 2 s idle** (131 → 131); keys 2/0 move to Wall 2/Front;
  double-click returns to Front exactly; hover tip "Full tile · Wall 2"; cutaway hides the wall
  the eye is behind. Touch context (820 × 1180, hasTouch): double tap returns to Front; a tap
  shows the tip (fixed: the finger's `pointerleave` was clearing it). Pinch and two-finger pan are
  OrbitControls' defaults (`TWO: DOLLY_PAN`); Playwright can't drive multi-touch here — left to
  T11 on a real device.

## Floors UI

- [x] **T7 — Floor 3D view.** Store `floorView` + `floor3d`; 3D button in the Look pill;
  `CanvasStage` swap; `FloorView3D` wrapper (lazy, WebGL check); `Floor3D.tsx`: single room, plan
  room, whole plan; Cuts/Finish; tips + highlight; presets; Save image.
  *Files:* `client/src/three/Floor3D.tsx`, `client/src/components/Canvas/FloorView3D.tsx`,
  `components/Shell/CanvasStage.tsx`, `components/Canvas/TileCanvas.tsx` (one button),
  `store/tileFlowStore.ts`.
  *Verify:* screenshots — bathroom, L-kitchen (island block), apartment room + whole plan, Cuts and
  Finish; tip text equals the cut list's label; no-WebGL → button disabled with reason.
  *Verified 2026-12-12:* Playwright/SwiftShader `t7check` ALL PASS — bathroom tip "D — 3 3/4 × 24 in,
  straight · 2 pieces" equals `buildCutList`'s group D and both D pieces highlight; L-kitchen island
  drawn as a 900 mm block; apartment whole plan draws all 3 floors; Flat returns to the canvas and
  the choice is remembered; `--disable-3d-apis` → 3D button disabled, title gives the reason. Shots
  looked at: `shots/t7-*.png` (bathroom Cuts/Finish, L-kitchen, apartment room, whole plan Cuts and
  Finish). Found and fixed on the way: the first view was a wall (presets now open on **Corner**,
  55° down; Doorway/Front stands inside the room and looks across; AC-4.5 updated), and loading a
  new room kept the old camera (framing key includes the room's size). Tests: geometry 462,
  client 104, server 46; client tsc clean.

## Quality, sharing, sweep

- [x] **T8 — Quality levels.** Fast/Nice chip, auto rules, fps drop; perf numbers.
  *Files:* `client/src/three/look.ts`, `WallRun3D.tsx`, `Floor3D.tsx`.
  *Verify:* auto = Fast with `hasTouch`/coarse pointer, Nice on desktop; shadow map only in Nice;
  frame-time measurement on a 3,000-tile floor (SwiftShader, relative) recorded; build sizes.
  *Verified 2026-12-12:* `t8check` ALL PASS on a 3,136-tile floor (9 m square, 160 mm tiles):
  desktop Auto → "Auto · Nice" (DPR 2, shadow map on, tile tones on); Fast → DPR 1.5, no shadow
  map, no tones, remembered; touch context (coarse pointer, DPR 2.6) Auto → Fast at 1.5; dragging
  at 4 fps under Auto steps down to "Auto · Fast" once. Frame time (render + readPixels, SwiftShader
  CPU — relative only): Finish Nice 578 ms, Finish Fast 291 ms, Cuts Nice 69 ms, Cuts Fast 49 ms —
  Fast halves Finish. Found and fixed on the way: far tiles z-fought with the 1.5 mm grout recess
  (floor camera near plane now scales with the floor, 10–100 mm) and the near half showed shadow
  acne (normal bias now ~1.5 shadow texels); phone toolbars overlapped (camera bar moved down on
  coarse pointers) and the portrait Corner view was too tight (pulls back by 0.9/aspect). Shots:
  `shots/t8-nice.png`, `t8-fast.png`, `t8-phone.png`. Build (gzip): App 228.36 KB (+0.66),
  index 46.63 KB (+0.01) → main +0.67 KB of the 5 KB budget; lazy: scene 133.51, shared 3D
  chunk 5.65, WallRun3D 5.80, Floor3D 5.04, thumbnail 1.00. T4/T6/T7 checks re-run: ALL PASS.
  Real phone ≥ 30 fps is T11.
- [x] **T9 — Save image and proposal pictures.** 3× Finish save, no labels; `floorThumbnail`;
  `wallPictures` fills free slots with the floor room in 3D.
  *Files:* `client/src/three/look.ts`, `thumbnail.ts`, `components/Proposal/picture.ts`.
  *Verify:* download size = 3× view; proposal capture with no runs carries one floor 3D picture
  < `MAX_PICTURE_CHARS`; with two runs, two wall pictures (unchanged).
  *Verified 2026-12-12:* `t9check` ALL PASS — wall Save image Finish 965×681 → 2895×2043 (3×),
  Cuts 1930×1362 (2×, as 020); floor Finish 965×744 → 2895×2232; a 1585×1044 view caps at
  4096×2698. Proposal pictures: bathroom with no runs → one "Floor" picture, 29.6k of 400k chars;
  apartment → "Living floor" (the active room), 40.8k; shower (one run) → Shower + Floor; two
  runs → Shower + Tub surround, no floor (unchanged). Built inside the lazy thumbnail chunk
  (`renderFloorThumbnail`); `captureStateNow` gains `activeRoomId`, `alignment`, `weights`.
  AC-7.3 changed from Doorway to the Corner view (looked at both: eye level crops the floor).
  Found on the way: in a 5 ft bathroom 1100 mm ghost walls hid the floor → `ghostWallHeight`
  (0.4 × the largest shown room's short side, 600–1100 mm; unit-tested). Shots:
  `shots/t9-proposal-bathroom.jpg`, `t9-proposal-apartment.jpg`, `t9-floor-save-finish.png`.
  Tests: geometry 463, client 104, server 46. Build (gzip): App 228.36, index 46.62 (main +0.66
  KB total); lazy thumbnail 1.46, scene 133.89.
- [x] **T10 — Regression sweep and review gate.** 020 checks (tips, highlight, click-to-row,
  presets, keys, cutaway, save, sheet thumbnail), no-WebGL, slow 3G (3D chunk loading state),
  no-key, `npm test`, `npm run typecheck:api`, `cd client && npx tsc --noEmit`, build sizes, the
  key grep.
  *Verify:* all of the above, output recorded here.
  *Verified 2026-12-12:* every browser check re-run in sequence after the last change, ALL PASS:
  t4 (Warm white Δ5, blue stays blue, Cuts 107,135,163 as 020, GPU memory 20/5 → 0/0), t5 (tub,
  counter, matte, prefs), t6 (damping, idle 0 frames, keys, double-click/tap, hover and tap tips,
  cutaway), t7, t8, t9, and t10: 020 cut tip + same-letter highlight ("E — 22 1/8 × 12 in, straight
  · 4 pieces · Wall 1", 4 highlighted), click → wall row picked, sheet thumbnail 900×600 drawn;
  no `/api` request from either 3D view (no key or server needed; server/api untouched); no WebGL
  (`--disable-3d-apis`): a stored 3D floor opens flat, the 3D button is disabled with the reason,
  wall 3D says "3D isn't available in this browser, so the walls are shown flat", proposals keep
  the flat plan picture and no 3D ones. Production build (`vite preview`): no 3D chunk requested
  before 3D opens; slow 3G (400 ms / 500 kbps, 4 s on the 3D chunks, service worker blocked as on
  a first visit) shows "Loading 3D…" then the view after 7.2 s, Flat still works, no page error
  (the only console line is the app's own `/api` 500 with no server behind the preview). Found on
  the way: the wider camera bar covered Gloss/Matte at 1280 px — both bars now share one wrapping
  row in both views. Gate: geometry 463/463, client 104/104, server 46/46; `typecheck:api` and
  client tsc clean; the key grep prints nothing. Build (gzip): App 228.36 (baseline 227.70),
  index 46.63 (46.62) → main +0.67 KB; lazy scene 133.89 (126.65), shared 3D 5.64, WallRun3D 5.65
  (8.99), Floor3D 4.90, thumbnail 1.46 (0.74).
  Then, from review: the floor view frees its GPU memory too (AC-6.5: 8/1 open, 9/2 after Room ↔
  Whole plan ×2, Cuts/Finish, Fast/Nice and a highlight, 0/0 closed — `t10mem`); with no active
  plan room the first laid-out room shows, and an untiled floor says "Nothing is tiled yet — lay
  out a room in Flat…" instead of a stuck "Laying out the floor…" (that text only while
  computing); the floor picture's caption is its name ("Living floor") on the customer page and
  options tab, within the server's `walls` schema (name ≤ 100, ≤ 2). Shots in `shots/` refreshed
  from the final sweep (lower bathroom walls, shared toolbar row).
- [ ] **T11 — Real hardware.** ≥ 30 fps orbiting a 3,000-tile floor on a mid phone (Fast), smooth
  on a laptop GPU (Nice), touch gestures on a real phone/tablet.
  *Verify:* by hand on devices — **cannot be checked in this environment.**
