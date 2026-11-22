# 020 — Wall Runs in 3D · Tasks

- [x] **T0 — Branch.** `feat/020-wall-3d-view` from an up-to-date `main` — **after 014 is merged**
      (this spec builds on 014's runs and layouts; Constitution VIII: never branch off a branch).
      *Done 2026-11-22: cut from `main` at `1143fc4` (014 merged, not yet pushed).*

### Engine (pure, unit-tested)

- [ ] **T1 — Folding.** `PanelFrame`, `foldRun`, `toWorld` in `packages/geometry/src/walls/fold.ts`;
      `Vec3` type.
      *Verify:* unit tests — a 36/60/36 in shower with inside corners folds into a U open toward +z:
      side walls' normals face each other, the back wall's faces the opening; adjoining walls share
      their edge to 0.5 mm; an outside corner turns away; restart changes nothing; a run linked to
      the 12 × 10 ft test room stands on its finish faces (corners at the room's clear corners) and
      closes round it; every wall's bottom is at y = 0. (AC-2.1–2.4)
- [ ] **T2 — Triangulation and mesh data.** `walls/triangulate.ts` (ear clipping), `walls/mesh.ts`
      (`runMeshData`: buckets, backing with feature openings, niche boxes, plates, ledger segments,
      bounds, triangle → tile map).
      *Verify:* unit tests — triangulated area equals polygon area for convex, L, U, hexagon and
      notched pieces; for every pattern on the shower, Σ triangle area per bucket = Σ piece area of
      that bucket (no piece added or lost) and every triangle maps back to a real piece; the backing
      area = panel area − openings; a niche yields a 5-face box 89 mm deep; a drilled valve is not an
      opening; 15 000-tile mosaic builds in < 300 ms in Node. (AC-3.1, 3.3, 4.1–4.4, 9.3)
- [ ] **T3 — Camera presets.** `cameraPresets(frames, bounds)` in `walls/camera.ts`.
      *Verify:* unit tests — Front looks at the run's middle from the opening at 1600 mm; Wall k is on
      that wall's normal and sees all of it at fov 50; Corner bisects the first inside corner;
      Overhead is above the centre; none is below the floor. (AC-6.2)

### App

- [ ] **T4 — three.js, lazy chunk, switch.** Add `three` (pinned) to the client; `client/src/three/`
      scaffold; `WallRun3D` with renderer, lights, controls, on-demand render, resize, dispose;
      Flat / 3D switch in the wall view header (preference saved); WebGL check and fallback;
      "Loading 3D…".
      *Verify:* in headless Chromium with SwiftShader — switching to 3D draws non-blank pixels; the
      main chunk grows ≤ 5 KB against 014's build and three is in its own chunk, fetched only on the
      first switch; with `--disable-3d-apis` the switch explains itself and Flat still works; the
      preference survives a reload; leaving 3D frees the context (`renderer.info.memory` back to 0).
      (AC-1.1, 1.3, 1.4, 6.4, 9.2, 9.3)
- [ ] **T5 — Tiles, features, floor, toggles.** Buckets as meshes (Cuts / Finish), backing with
      openings, niche recess, plates, refused outlines, ledger line, floor for linked and standalone
      runs, wall labels; live updates from the sidebar.
      *Verify:* in the browser — triangle count matches `runMeshData` for each preset × 9 patterns;
      Finish recolours without rebuilding; editing a width, adding a niche, changing the pattern or
      ledger updates 3D within the debounce; the apartment Bath run stands on the Bath's floor with
      its tiles; screenshots reviewed from every preset, both modes. (AC-1.2, 2.1–2.3, 3.1–3.4,
      4.1–4.4, 5.1–5.3, 6.3)
- [ ] **T6 — Camera and interaction.** Orbit / zoom / pan limits, presets as buttons, keys 0–9,
      double-click reset; hover tip with cut letter / size / hole, same-letter highlight; click
      selects the wall's sidebar row.
      *Verify:* in the browser — each preset's camera matches T3's; the camera cannot go under the
      floor; hovering a known cut shows the letter and size from the cut list and highlights all its
      pieces (count = the group's count); hovering the drilled tile shows the hole; a click scrolls to
      the right wall row. (AC-6.1–6.3, 7.1–7.3)
- [ ] **T7 — Save image and sheet thumbnail.** PNG download; 3D thumbnail on the run's sheet page.
      *Verify:* in the browser — the PNG is 2× the canvas size and not blank; the sheet shows the
      thumbnail and still has no page or side-column overflow; with WebGL off the sheet is exactly
      014's. (AC-8.1, 8.2)

### Close-out

- [ ] **T8 — Full verification.** Every AC; slow 3G (the chunk loads with its loading state);
      `GEMINI_API_KEY` unset; 014's browser scripts (store, walls UI, plan links, output, close-out)
      re-run green; mosaic performance on the dev machine; `npm test`, typechecks (api, client,
      server), production build with chunk sizes recorded, key-leak grep; README and ROADMAP.
