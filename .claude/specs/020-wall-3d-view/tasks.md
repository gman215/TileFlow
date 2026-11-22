# 020 — Wall Runs in 3D · Tasks

- [x] **T0 — Branch.** `feat/020-wall-3d-view` from an up-to-date `main` — **after 014 is merged**
      (this spec builds on 014's runs and layouts; Constitution VIII: never branch off a branch).
      *Done 2026-11-22: cut from `main` at `1143fc4` (014 merged, not yet pushed).*

### Engine (pure, unit-tested)

- [x] **T1 — Folding.** `PanelFrame`, `foldRun`, `toWorld` in `packages/geometry/src/walls/fold.ts`;
      `Vec3` type.
      *Verify:* unit tests — a 36/60/36 in shower with inside corners folds into a U open toward +z:
      side walls' normals face each other, the back wall's faces the opening; adjoining walls share
      their edge to 0.5 mm; an outside corner turns away; restart changes nothing; a run linked to
      the 12 × 10 ft test room stands on its finish faces (corners at the room's clear corners) and
      closes round it; every wall's bottom is at y = 0. (AC-2.1–2.4)
      *Verified 2026-11-22: 8 tests in `walls-fold.test.ts` — the 36/60/36 in shower folds into a U
      open toward +z (back wall faces +z, side walls face each other, 60 in apart and 36 in deep,
      centred); every pair of walls meets at its bottom and top corners to < 0.5 mm, bottoms at
      y = 0, axes horizontal; an 18 in backsplash's 12 in return stands at 12 in; an outside corner
      turns the next wall's face along the first wall, an inside one back against it; restart
      corners give identical frames; a single wall faces +z, centred. Linked to the 12 × 10 ft room,
      all four walls stand on their finish faces (corners 2¼ in inside the centreline rectangle),
      close round the room and face its centre; an unlinked wall after a linked one folds from it.
      One fix on the way: rounding direction vectors to 1e-9 after the turn left a diagonal run's
      axes 5e-10 short of unit — they are renormalised. Suite 364/364; typechecks clean.*
- [x] **T2 — Triangulation and mesh data.** `walls/triangulate.ts` (ear clipping), `walls/mesh.ts`
      (`runMeshData`: buckets, backing with feature openings, niche boxes, plates, ledger segments,
      bounds, triangle → tile map).
      *Verify:* unit tests — triangulated area equals polygon area for convex, L, U, hexagon and
      notched pieces; for every pattern on the shower, Σ triangle area per bucket = Σ piece area of
      that bucket (no piece added or lost) and every triangle maps back to a real piece; the backing
      area = panel area − openings; a niche yields a 5-face box 89 mm deep; a drilled valve is not an
      opening; 15 000-tile mosaic builds in < 300 ms in Node. (AC-3.1, 3.3, 4.1–4.4, 9.3)
      *Verified 2026-11-22: 23 tests in `walls-mesh.test.ts` — triangles cover exactly the area of a
      square, an L (notched tile), a U, a hexagon and a clockwise L with a collinear point; a wall
      less a window and a round valve cut into bands adds up to wall − openings. On the 36/60/36 in
      shower, for all nine patterns, the face triangles per colour bucket add up to the layout's
      pieces of that colour, every piece is drawn once, and every triangle maps back to a tile of
      its bucket; faces stand 8 mm off their wall and face the viewer. The backing is the walls
      less a window and a niche; a niche is a 10-triangle box 89 mm deep (back + returns by area);
      a drilled valve leaves the backing whole and is a plate; a refused niche is a 4-point outline
      only; the ledger is a segment on each wall taller than it. A 20 mm mosaic over the whole
      shower — 17 205 tiles, 172 050 triangles — builds in 61–98 ms. Two fixes: (1) the ear test was
      strict, so an L whose inner corner lay on a diagonal came out a full square — touching now
      blocks an ear; (2) drilled features were read from the caller's surfaces, which have none —
      the drilled set now comes from the layout's holes, or the backing showed a hole behind a
      whole tile. Suite 387/387; typechecks clean.*
- [x] **T3 — Camera presets.** `cameraPresets(frames, bounds)` in `walls/camera.ts`.
      *Verify:* unit tests — Front looks at the run's middle from the opening at 1600 mm; Wall k is on
      that wall's normal and sees all of it at fov 50; Corner bisects the first inside corner;
      Overhead is above the centre; none is below the floor. (AC-6.2)
      *Verified 2026-11-22: 8 tests in `walls-camera.test.ts` — the shower offers Front, Wall 1–3,
      Corner and Overhead; Front stands on the open side beyond the side walls' front edges, square
      to the opening, at ≥ 1600 mm, looking at the run's middle with every wall corner inside a 25°
      cone (fits the fov-50 frustum at any aspect ≥ 1); each Wall k is straight out along its normal,
      aimed at its middle, the whole wall in view; Corner aims at the first inside corner along the
      bisector of the two walls' normals, both walls in view; Overhead is above the middle (< 5 %
      off vertical) with everything in view; no preset is below the floor; a single wall or an
      outside corner gets no Corner; a 96 × 18 in backsplash fits Front at eye height. A Wall k
      view can stand beyond the opposite wall (a 36 in side wall needs ~2.9 m); the renderer culls
      back faces, so the wall in the way is cut away (noted in camera.ts and the design). Fixed on
      the way: Front's re-fit could sink below eye height on a short backsplash. The T2 mosaic
      timing now warms up and takes the best of three — the first, cold build measured 335 ms
      while the whole suite shared the CPU (alone, 61–98 ms). Suite 395/395 three runs in a row;
      typechecks clean.*

### App

- [x] **T4 — three.js, lazy chunk, switch.** Add `three` (pinned) to the client; `client/src/three/`
      scaffold; `WallRun3D` with renderer, lights, controls, on-demand render, resize, dispose;
      Flat / 3D switch in the wall view header (preference saved); WebGL check and fallback;
      "Loading 3D…".
      *Verify:* in headless Chromium with SwiftShader — switching to 3D draws non-blank pixels; the
      main chunk grows ≤ 5 KB against 014's build and three is in its own chunk, fetched only on the
      first switch; with `--disable-3d-apis` the switch explains itself and Flat still works; the
      preference survives a reload; leaving 3D frees the context (`renderer.info.memory` back to 0).
      (AC-1.1, 1.3, 1.4, 6.4, 9.2, 9.3)
      *Verified 2026-11-22 in headless Chromium (SwiftShader WebGL), 15 checks: no 3D code is fetched
      until 3D is opened, then the module and three.js are; a new visitor starts in Flat; the shower
      draws (24 452 sampled non-background pixels; 776 triangles on the GPU = all the engine built,
      5 geometries); an idle second draws no frame (6 → 6) and a drag redraws (6 → 12); the 3D
      choice survives a reload; switching to Flat frees the GPU (geometries 0, context lost, canvas
      gone) and Flat is back. With `--disable-3d-apis` the 3D button is off with the reason, a note
      says the walls are shown flat, and the flat view works. No page errors either way.
      Production build: main chunk 850 430 → 853 344 bytes (+2 914, limit 5 KB); `WallRun3D` is
      its own 502 710-byte chunk (127.5 KB gzip). `three@0.169.0` and `@types/three@0.169.0`
      pinned; `npm audit` lists nothing for three (its existing findings predate this spec).
      Screenshot reviewed: the U-shaped shower with ⅓-offset courses round both corners.
      Suite 395/395; client, server and api typechecks clean.*
- [x] **T5 — Tiles, features, floor, toggles.** Buckets as meshes (Cuts / Finish), backing with
      openings, niche recess, plates, refused outlines, ledger line, floor for linked and standalone
      runs, wall labels; live updates from the sidebar.
      *Verify:* in the browser — triangle count matches `runMeshData` for each preset × 9 patterns;
      Finish recolours without rebuilding; editing a width, adding a niche, changing the pattern or
      ledger updates 3D within the debounce; the apartment Bath run stands on the Bath's floor with
      its tiles; screenshots reviewed from every preset, both modes. (AC-1.2, 2.1–2.3, 3.1–3.4,
      4.1–4.4, 5.1–5.3, 6.3)
      *Verified 2026-11-22 in headless Chromium (SwiftShader), 14 checks: for all 4 presets × 9
      patterns (36) the tiles, edges, backing and features in the scene are exactly the triangles
      the engine built; Finish recolours the same geometries (no rebuild); the example's niche is a
      recess and its valve a plate; an overlapping niche is a red outline only; a width edit reaches
      3D in 83 ms; a 600 mm ledger is a line on all three walls and the toggle hides it; walls are
      labelled Wall 1–3; a free-standing shower stands on a plain floor the Floor toggle hides; from
      every camera preset each wall shows exactly when the eye is in front of it (3 cut away); the
      apartment's Bath run stands on the Bath's own tiled floor (84 triangles, inside its tiled
      outline, doorway included) with all its walls drawn. Floor data unit-tested (floor pieces
      area for area; a shower's plain floor = 60 × 36 in; one wall → a 1 m strip). T4's 15 re-run
      green. Screenshots reviewed (corner, front, overhead, each wall; Cuts and Finish; the Bath).
      Fixed on the way: back-face culling hid a wall's tiles but not its tile edges (drawn both
      sides), leaving a ghost web over walls seen from behind — walls are now built one group each
      and hidden whole (with their labels) when the eye is behind them; the shared sprite quad was
      not freed on close. Suite 397/397; typechecks clean.*
- [x] **T6 — Camera and interaction.** Orbit / zoom / pan limits, presets as buttons, keys 0–9,
      double-click reset; hover tip with cut letter / size / hole, same-letter highlight; click
      selects the wall's sidebar row.
      *Verify:* in the browser — each preset's camera matches T3's; the camera cannot go under the
      floor; hovering a known cut shows the letter and size from the cut list and highlights all its
      pieces (count = the group's count); hovering the drilled tile shows the hole; a click scrolls to
      the right wall row. (AC-6.1–6.3, 7.1–7.3)
      *Verified 2026-11-22 in headless Chromium (SwiftShader), 10 checks on the Shower example: the
      Front, Wall 1–3, Corner and Overhead buttons put the camera exactly on T3's presets; keys 2 and
      0 face Wall 2 and Front; a double-click from Overhead returns to Front; a hard downward orbit
      and pan leave the eye ≥ 100 mm up and the target on or above the floor; hovering cut A on the
      back wall shows "A — 17 15/16 × 12 in, straight · 6 pieces · Wall 2" and highlights all 6
      pieces; clicking it rings and scrolls to Wall 2's sidebar row; Finish mode shows no tips; with
      the layout set out on the valve, hovering its tile shows "Hole 1 — ⌀ 7 in, centre 12 / 6 ·
      Wall 3". T4 (15) and T5 (14) re-run green. Screenshot reviewed. Fixed on the way: the orbit cap
      just under level (90°) made the controls nudge every square-on wall preset off its position —
      it is exactly level now (the eye can then never be below its target); a pan below the floor
      dropped the eye too — the eye and target are lifted together, the eye kept ≥ 100 mm up.
      Suite 397/397; typechecks clean.*
- [x] **T7 — Save image and sheet thumbnail.** PNG download; 3D thumbnail on the run's sheet page.
      *Verify:* in the browser — the PNG is 2× the canvas size and not blank; the sheet shows the
      thumbnail and still has no page or side-column overflow; with WebGL off the sheet is exactly
      014's. (AC-8.1, 8.2)
      *Verified 2026-11-22 in headless Chromium, 10 checks: Save image downloads `shower-3d.png` at
      exactly 2× the view (2250 × 1562 for 1125 × 781), not blank (70 564 / 71 764 sampled pixels),
      on the view's dark background in Cuts and on white in Finish, and the on-screen view is put
      back; the run's sheet page shows the 3D view from Front and still has no page or side-column
      overflow; without WebGL the sheet has no thumbnail, no overflow, and fetches no 3D code. No
      page errors. T4 (15), T5 (14), T6 (10) re-run green. Sheet screenshot reviewed. Changed on the
      way: the thumbnail first went in the side column, which then could not fit its fixed rows
      even with every cut row moved on — it sits over the elevation instead, which gives up that
      height, so the side column is exactly 014's. The 3D chunk is now shared by the view and the
      thumbnail (three.js in a 494 KB lazy chunk); the main chunk is +3.1 KB on 014.
      Suite 397/397; typechecks clean.*

### Close-out

- [x] **T8 — Full verification.** Every AC; slow 3G (the chunk loads with its loading state);
      `GEMINI_API_KEY` unset; 014's browser scripts (store, walls UI, plan links, output, close-out)
      re-run green; mosaic performance on the dev machine; `npm test`, typechecks (api, client,
      server), production build with chunk sizes recorded, key-leak grep; README and ROADMAP.
      *Verified 2026-11-22: see Result.*

### Result — 2026-11-22

All 9 tasks verified. Engine: geometry 397/397 (33 new across `walls-fold`, `walls-mesh` and
`walls-camera`). Browser (headless Chromium, WebGL through SwiftShader): T4 15, T5 14, T6 10, T7 10,
close-out 5; every 014 script re-run green on top (store 16, walls UI 20, plan links 15, output 23,
close-out 22, panel limits 9); the 014 close-out on slow 3G (22) and with `GEMINI_API_KEY` unset
(24, health `configured: false`), and T4/T6 again without the key (15, 10). Typechecks (api,
client, server), the production build and the key-leak grep are clean.

Chunks (production): main 854 287 bytes — +3 857 on 014's 850 430 (limit 5 KB); three.js and the
scene builder 493.9 KB (126.2 KB gzip), the view 30.0 KB, the sheet thumbnail 1.1 KB — all fetched
only when 3D (or a sheet with a run, with WebGL) is opened. A 20 mm mosaic over the shower
(16 815 tiles, ~122 000 triangles drawn) builds in 55 ms in the browser (61–98 ms in Node).
On the dev server under slow 3G the 3D view took 27 s behind "Loading 3D…" — the dev server sends
three.js as hundreds of unbundled modules; production sends one 126 KB-gzip chunk.

| AC | Verified by |
|---|---|
| 1.1 switch, remembered | T4 (new visitor Flat; survives a reload) |
| 1.2 live edits | T5 (a width edit in 83–88 ms; niche, pattern, ledger) |
| 1.3 lazy, main +≤ 5 KB, loading state | T4 build sizes; close-out slow 3G |
| 1.4 no WebGL | T4, T7 (`--disable-3d-apis`) |
| 2.1–2.4 folding | T1 (8 unit tests); T5 Bath on its plan walls |
| 3.1 every piece once | T2 (area for area, 9 patterns); T5 (scene = engine, 36 combinations) |
| 3.2 Cuts / Finish | T5 (recolour, same geometry) |
| 3.3 tiles proud | T2 (8 mm off the wall) |
| 3.4 ledger | T2; T5 (line on each wall, toggle) |
| 4.1–4.4 features | T2 (openings, niche box, plate, refused outline); T5 |
| 5.1–5.3 floor | T5 (Bath's tiled floor; plain floor; toggle) |
| 6.1 orbit limits | T6 (eye ≥ 100 mm, target ≥ floor) |
| 6.2 presets, keys | T3; T6 (buttons, 0–9, double-click) |
| 6.3 wall labels | T5 |
| 6.4 render on demand | T4 (idle: no frames) |
| 7.1–7.3 cut tips, highlight, click | T6 |
| 8.1 save image | T7 (2×, not blank, white in Finish) |
| 8.2 sheet thumbnail | T7 (no overflow; none without WebGL) |
| 9.1 nothing regresses | every 014 script re-run green; geometry suite |
| 9.2 no 3D code unless opened | T4, T7 (no requests) |
| 9.3 mosaic, GPU freed | T2 / close-out (55 ms build); T4 (geometries 0, context lost) |

Not verified: "turns smoothly on a mid-range laptop" (AC-9.3) — the test browser renders on the
CPU (SwiftShader), so its frame times say nothing about a GPU. Rendering is on demand and one
draw call per colour per wall, which is the design's answer; it should be checked on real
hardware.

Fixed or changed along the way:
- An ear touching a reflex corner was accepted (an L-shaped cut came out square) (T2).
- Drilled features came from the caller's surfaces, not the layout: the wall showed a hole behind a
  whole tile (T2).
- Culling hid tile faces but not their edges — walls are built apart and cut away whole (T5).
- The orbit cap under 90° pushed square-on wall views off their presets; panning could take the
  eye under the floor (T6).
- The sheet thumbnail moved from the side column to above the elevation (T7).
