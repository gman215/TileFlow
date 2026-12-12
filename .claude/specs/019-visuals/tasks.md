# 019 — Visuals · Tasks

Pure helpers first (tested), then the store and persistence, then each surface, then the sheet.

- [x] **T0 — Branch.** `feat/019-visuals` from an up-to-date `main`. (Constitution VIII)
      *Done 2026-12-11: cut from `main` at `ca9a93c`; baseline `npm test` 409 passing (398 geometry,
      7 client, 4 server).*

### Pure

- [x] **T1 — Finish helpers and texture frame.** `client/src/utils/finish.ts` (palette, grout
      swatches, keys, resolve/set/prune, texture ids, average colour, `validFinishes`),
      `packages/geometry/src/finish/texture.ts` (`textureFrame`, `textureUV`, exported);
      `client/tests/finish.test.ts`, `packages/geometry/src/__tests__/finish-texture.test.ts`.
      *Verify:* unit tests — match is darker than the tile, contrast is dark on white and light on
      black, mid is grey; floor and wall keys differ for the same size; defaults fill a missing
      finish; one photo used twice is stored once and pruned when both drop it; `validFinishes`
      drops bad keys/colours/non-JPEG/oversize; the frame of an axis-aligned, a 45° and a
      herringbone-turned rectangle runs along the long side, every corner maps to a UV corner,
      `v` is `u` turned a quarter; a hexagon maps into [0,1]². (AC-1.3, 1.5, 1.6, 2.1, 5.4)
      *Verified 2026-12-11: 10 tests in `finish-texture.test.ts` — a 600 × 300 tile runs along its
      long side whichever edge comes first; v = u turned a quarter; a 400 × 200 tile at 45° puts its
      four corners on the four UV corners; for grid, herringbone, 45° diagonal, basketweave and ⅓
      offset layouts of a 600 × 298.5 tile every tile's frame is 600 × 298.5, its corners on UV
      corners and every cut piece inside [0,1]²; a hexagon's box touches all four sides. 12 tests
      in `client/tests/finish.test.ts` — match darker than the tile, contrast dark on warm white and
      light on black, mid grey neutral; floor/wall keys differ, turning the tile does not; defaults
      fill a missing look; one photo on two products is stored once and pruned when both drop it;
      bad colours ignored; `validFinishes` keeps a good payload and drops a bad key, a named colour,
      a PNG data URL, an oversize photo and dangling ids. `npm test` 431 (408 + 19 + 4); client,
      geometry and api typechecks clean; client build OK (main chunk 854.33 kB, the baseline).*

### Store and persistence

- [x] **T2 — Store and save/load.** `tileFlowStore.ts` (`finishes`, `setFinish`, `look`/`setLook`
      pref replacing `wall3d.mode`, `SavedPlanProject`), `WallRun3D.tsx` reads `look`;
      Prisma `Project.finishes`, `server/src/validation.ts`, `routes/projects.ts`, `api/client.ts`,
      `hooks/useProjectActions.ts`; `client/tests/load-project.test.ts`,
      `server/test/finishes.test.ts`.
      *Verify:* tests — a plan load and a room load restore finishes; a rejected plan load leaves
      them; an old project loads with defaults; the schema accepts a good payload and refuses a bad
      key, colour, PNG data URL, oversize texture and too many entries. Against a separate Postgres
      database: save → load round trip keeps colours and a photo; a pre-019 payload saves (201).
      (AC-1.5, 5.1–5.4)
      *Verified 2026-12-11: `client/tests/load-project.test.ts` (+2 cases, 2 extended) — a plan load
      and a room load restore the saved looks (a malformed key dropped on the way); a rejected plan
      leaves the open project's looks the same object; a pre-019 plan loads with the defaults.
      `server/test/finishes.test.ts` (13) — a good payload parses unchanged; a pre-019 payload
      validates; a bad key, a named colour, a 3-digit grout, an unknown field, a PNG data URL, a
      `javascript:` URL, a 100 000-char photo, a bad photo id, a look pointing at a missing photo,
      51 looks and 21 photos are each refused at `finishes`. Against Postgres (a private cluster on
      :55419, database `tileflow_019`, `prisma db push`) and the Express server on :3019: create with
      looks 201, GET returns them deep-equal, PUT replaces, PUT null clears, a pre-019 payload 201 with
      `finishes: null`, a PNG photo 400. The 3D chips now set the shared `look` (was
      `wall3d.mode`). `npm test` 446 (408 + 21 + 17); api, client, server typechecks clean; build OK
      (main 856.50 kB, +2.2 kB). The browser save → reload → load is in T3's check.*

### Surfaces

- [x] **T3 — Look section.** `components/Controls/FinishPanel.tsx` (used from `TilePanel.tsx`),
      `utils/finishImage.ts`.
      *Verify:* in the browser — palette and picker set the colour; uploading a 1200 px PNG stores a
      ≤ 256 px JPEG ≤ 100 000 chars whose average colour becomes the tile colour; Remove drops it; a
      `.txt` renamed `.png` shows the message and changes nothing; checkerboard shows the dark tile
      controls; grout swatches change with the tile colour and the chosen one is marked; the guide
      note is shown; a colour change does not post to the layout worker. (AC-1.1, 1.2, 1.4, 2.1,
      2.3, 6.1)
      *Verified 2026-12-11 in headless Chromium (playwright-core, vite on :5219 → Express :3019 →
      Postgres `tileflow_019`), 21 checks: the Look section and its guide note show; Navy from the
      palette sets `#2E3C5A` and marks the chip, the picker sets `#123456`, and either switches the
      canvas to Finish; the Contrast swatch is near-white on a navy tile and charcoal on bright white,
      Contrast and Mid grey set and mark; colour changes post nothing to the layout worker (3 → 3
      posts); a 1200 × 800 PNG is stored as a 256 × 171 JPEG of 3 335 chars and its average
      `#D09860` becomes the tile colour; Remove drops the photo and its bytes; a text file named
      `.png` shows "That photo couldn't be read…" and changes nothing; grid has no dark-tile row,
      checkerboard does and sets `color2`; Save → page reload (no looks, Finish remembered) → Load
      restores colours, grout and the photo deep-equal. Panel screenshot reviewed; the default grout
      became the Mid grey swatch (`#8E8C88`) so a fresh look has a marked grout choice.
      `npm test` 446; client/api typechecks clean; build OK (main 863.35 kB).*
- [x] **T4 — Floor canvas Finish.** `TileCanvas.tsx` (switch, legend, fills, floor = grout, LOD),
      `hooks/useTextureImages.ts`, `CutLabels.tsx` (halo).
      *Verify:* in the browser — Cuts pixels equal today's build's; Finish samples a tile pixel in
      the tile colour and a joint pixel in the grout colour on the bathroom example; a photo shows
      on tiles zoomed in and flat colour zoomed out; plan rooms with different products show their
      own looks; cut-outs still read as untiled; cut letters readable on a black tile; the choice
      survives a reload; pan frame time on the apartment plan with a photo measured and reported.
      (AC-2.2, 3.1, 3.2, 3.5, 6.3, 6.4)
      *Verified 2026-12-11 in headless Chromium, 12 checks + a timing run: Cuts canvas pixels hash
      identical to `main`'s (served from `git archive main` on :5220) on the bathroom, L-kitchen and
      apartment; Finish legend shows Tile + Grout; zoomed to 0.75 px/mm a tile centre reads the tile
      colour `#2E3C5A` and the middle of a 3.2 mm joint (2.4 px) reads the grout `#ECEAE5`; a striped
      photo shows both stripes across a tile zoomed in and only the flat colour at 7.7 px/tile; the
      kitchen island reads `#1B1A18` (untiled); 28/28 cut letters carry the white halo on a black
      tile (screenshot reviewed); the apartment's three products (24 × 24, 6 × 24, 12 × 24) each
      show their own colour (inactive rooms at 45 % over their grout). The Finish choice survived a
      reload in T3. **Pan timing** (SwiftShader software raster, so absolute numbers are far slower
      than a GPU; read them relatively; each drag from the floor's centre, stage moved 177 px, room
      width unchanged): a 12 × 10 m room of 200 mm tiles (3 000 tiles, 19.7 px each) — Cuts median
      200 ms/frame (p95 417), Finish with a photo on all 3 000 tiles 150 ms (p95 300); zoomed out to
      12.4 px/tile (flat colour) 67 ms; a 100 mm mosaic (11 466 tiles, over the 4 000 cap, flat) —
      Cuts 950 ms, Finish 183 ms. Photo-filled tiles without outlines pan no slower than Cuts'
      stroked tiles at the same view. *(Corrected 2026-12-11: the first timing run started its
      drag on the room's resize edge, so its 200 mm figures were not pans; re-measured as above.)*
      Smoothness on real hardware is left for a human check.
      `npm test` 446; typechecks clean; build OK (main 868.30 kB).*
- [x] **T5 — Wall elevation Finish.** `WallRunView.tsx`.
      *Verify:* in the browser — the shower in Finish shows the wall's own look (not the floor's)
      with grout between tiles and its photo turned with herringbone; Cuts unchanged. (AC-1.3,
      1.5, 3.3)
      *Verified 2026-12-11 in headless Chromium, 6 checks: the shower's Cuts elevation hashes
      identical to `main`'s; the flat wall view has its own Cuts / Finish switch (3D keeps its
      chips); with the floor's 12 × 24 set to terracotta and the wall's to navy, a wall tile reads
      `#2E3C5A`, panels are filled with the wall's grout `#ECEAE5` and the sub-pixel joint blends
      toward it; on herringbone a striped photo fills 69/69 tiles at both orientations (45°, −45°),
      long side along each tile (screenshot reviewed); back in Cuts no photo is drawn.
      `npm test` 446; typechecks clean; build OK.*
- [x] **T6 — 3D Finish.** `packages/geometry/src/walls/mesh.ts` (UVs), `three/scene.ts`,
      `three/WallRun3D.tsx`, `three/thumbnail.ts`; mesh tests.
      *Verify:* unit tests — every face vertex has a UV in [0,1] (±1e-6) for all nine patterns and
      the floor; in headless Chromium (SwiftShader) — Finish shows the run's colour and grout on
      the backing, a photo maps onto tiles, switching repaints without a rebuild, the floor shows
      the room's look; leaving 3D frees every texture (`renderer.info.memory` back to 0).
      (AC-3.4, 6.3)
      *Verified 2026-12-11: 10 new tests in `walls-mesh.test.ts` — for all nine patterns on the
      shower every face vertex has a UV in [0,1] (±1e-6) and edges carry none; a full grid tile's
      corners land on the four UV corners; the floor's faces carry UVs in range. In headless
      Chromium (SwiftShader), 9 checks: Cuts faces keep `#8FB3D9`/`#E0A074` and the `#8A8680`
      backing; Finish paints the faces the run's navy and the backing its `#ECEAE5` grout; switching
      keeps the same run object and 854 triangles (no rebuild); 184 090 bluish pixels read back; a
      red/green striped photo maps onto every face (map + uv; 58 475 red, 61 020 green pixels),
      still no rebuild (screenshot reviewed); a run linked to the apartment's Bath stands on a floor
      in the Bath's terracotta look; leaving 3D takes the renderer from 16 geometries / 4 textures
      to 0 / 0. `npm test` 456 (418 + 21 + 17); geometry, client, api typechecks clean; build OK —
      main 869.48 kB (the 3D code stays in the lazy `WallRun3D`/`scene` chunks).*
- [x] **T7 — The sheet in the finish look.** `Print/SetOutSheet.tsx`, `Print/WallRunPage.tsx`.
      *Verify:* in headless Chromium, `page.pdf()` with Finish look on and off: off is today's
      sheet; on fills tiles and grout, names the colours with the guide note, letters and start
      lines still drawn with their halo; the wall page and its 3D thumbnail follow. (AC-4.1, 4.2)
      *Verified 2026-12-11 in headless Chromium, 13 checks: with Finish look off, the bathroom's and
      the shower's sheet markup equal `main`'s byte for byte (random ids normalised; WebGL off so
      no thumbnail); the toggle starts off in Cuts and on in Finish; on, the bathroom drawing fills
      the room `#ECEAE5` (grout) and tiles `#1F1F1F`, 16/16 cut letters haloed, both start lines on
      a white ground, the settings name "Tile colour #1F1F1F" and "Grout colour #ECEAE5" with the
      guide note, and `page.pdf()` prints the same page count as off; the shower's wall page fills
      panels with the grout and tiles navy, its 3D thumbnail is drawn in Finish (96 104 navy px)
      and back in cut colours when the toggle goes off (2 532); the shower PDF prints. Screenshots
      reviewed — the drilled-hole label got a halo too after review. On paper a joint is drawn as
      a hairline in the grout colour (a true 3 mm joint is 0.06 mm at 1:50).
      `npm test` 456; typechecks clean; build OK.*

### Close-out

- [x] **T8 — Full verification.** Every AC; with `GEMINI_API_KEY` unset; slow 3G save with
      photos; an `/api/ai/*` request body inspected for no colours or photos; `npm test`,
      `npm run typecheck:api`, client and server typechecks, `npm run build:client` (main chunk
      size against main's); key-leak grep; README features; ROADMAP status.
      (AC-5.2, 6.1–6.5)
      *Verified 2026-12-11. Every browser script re-run on the final code: T3 21/21, T4 12/12, T5
      6/6, T6 9/9, T7 13/13, close-out 12/12. With `GEMINI_API_KEY` unset (no `.env.local` in the
      worktree; `/api/ai/health` → `configured: false`) the Look section, the Finish canvas and the
      finish sheet work. AI bodies: with health mocked as configured and every `/api/ai/*` POST
      captured, the brief, estimate and assistant requests (4 bodies, 4 188 chars) carry no
      colour, photo or `finishes` while a navy look with a photo is set (AC-6.2); colour changes
      post nothing to the layout worker (T3, AC-6.1). Slow network: a save of the apartment with
      three photos (107 KB body) held 8 s on the wire shows *Saving…*, the canvas keeps drawing
      (62 frames in the first second) and the look switch works, then it completes; CDP throttling
      at 400 kbit/s, 400 ms also saved (1.1 s — Chromium's emulation evidently did not slow the
      localhost upload, hence the held-route test); offline, the sidebar Save shows "Error: Failed
      to fetch" and the button returns; no page errors. Pre-019 payloads save and load (T2).
      `npm test` 456 (418 geometry + 21 client + 17 server); `typecheck:api`, client, server and
      geometry typechecks clean; `build:client` OK — main chunk 872.34 kB vs `main`'s 854.33 kB
      (+18 kB: the Look panel, finish helpers, sheet look; the 3D changes stay in the lazy chunks);
      the key-leak grep prints nothing. README gains *What it will look like*; ROADMAP status
      updated. Not verified: pan smoothness on real GPU hardware (SwiftShader numbers in T4 are
      relative only: 3 000 photo tiles 150 ms/frame vs Cuts 200 ms at the same view).*
