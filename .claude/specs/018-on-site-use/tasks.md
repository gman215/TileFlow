# 018 — On-Site Use · Tasks

Pure helpers first (tested), then the shell, the canvas, the keypad and meter, offline, sun mode,
and the close-out. `npm test` runs every workspace (geometry vitest, client vitest, server
node:test). Browser checks: headless Chromium at 390 × 844 touch, 820 × 1180 touch, 1280 × 800 mouse.

- [x] **T0 — Branch.** `feat/018-on-site-use` from `main` at 639ac8d (wave 1 merged).
      *Verify:* `git rev-parse --abbrev-ref HEAD` prints `feat/018-on-site-use`; `npm test` baseline.
      *Verified 2026-12-12: branch at 639ac8d; baseline `npm test` = 442 geometry + 52 client + 27
      server = 521 passing. Desktop baselines (start card, default room, L-shaped kitchen, Small
      apartment at 1280 × 800) captured before any edit; phone 390 px `scrollWidth` = 489.*

- [x] **T1 — Pure helpers.** `measurements.ts` `parseFieldInput`; `utils/keypad.ts`;
      `utils/gestures.ts`; `utils/sheet.ts`; tests in `client/tests/`.
      *Verify:* `parseFieldInput` with default options equals `parseDisplayToMM` on a table of inputs
      (imperial feet-inches, fraction inches, decimal, metric); meter unit m/mm/ft/in applies to bare
      numbers in room displays only; `9 ft 2 3/4 in` untouched by the meter; `245 cm` in a metres field;
      rounding to 1/16 (and 1/8, 1/32) and 1 mm. Keypad: digit/ft/in/fraction/backspace/clear build
      `9 ft 2 3/4 in` and `2.45`; no double unit, no two decimal points. Pinch: zoom about the midpoint
      keeps the world point under it fixed; pan moves by the midpoint delta; clamps. Sheet snap: nearest,
      fling. `npm test`. (AC-3.3, AC-3.4, AC-4.2, AC-2.1, AC-1.3)
      *Verified 2026-12-12: 15 tests in `client/tests/on-site-helpers.test.ts` pass — 6 displays × 14
      inputs equal `parseDisplayToMM` with no options; meter m/mm/ft/in on bare numbers in room fields
      only (tile and grout unaffected), `9 ft 2 3/4 in` and `3/4` untouched; `245 cm` / `2.45 m` /
      `2450 mm` in a metres field, refused in an imperial one; `3.124` m → "10 ft 3 in" at 1/16, 1/8 and
      1/32 steps, 2.4567 m → 2457 mm; the keypad builds `9 ft 2 3/4 in` and `245 cm`, refuses a second
      `ft`, a digit after `in`, a fraction after a decimal; backspace takes a unit/fraction whole;
      pinch keeps the midpoint's drawing point fixed, pans by the midpoint, clamps, ignores a zero
      spread; the sheet rests at the nearest stop and flings one stop. `npm test` 442 + 67 + 27;
      client `tsc --noEmit` clean.*

- [x] **T2 — Responsive shell.** `useLayoutMode`, `useVisualViewport`, `Shell/*` (SidebarPanels,
      TopBar, BottomSheet, Drawer, SettingsMenu), `store/siteStore.ts`, `App.tsx`, `index.html`
      viewport meta, `tailwind.config.js` `coarse` screen; StartCard / StatsPanel / RunStatsPanel fit.
      *Verify:* 1280 × 800 screenshots of the four baseline views equal the pre-018 ones outside the
      header's right group; desktop shortcuts (`[`, `?`, `F`) still work; 390 × 844: `scrollWidth` 390,
      header ≤ 56 px with Save visible, canvas between header and tools bar, sheet closed → 30 % → 90 %
      by tap and by drag, panels inside it; 820 × 1180: canvas full width, drawer opens/closes (scrim,
      Esc); start card and stats card inside 390 px; a mocked `visualViewport` shrink keeps the header
      and Save on screen. `npm test`, `build:client`. (AC-1.1–1.7)
      *Verified 2026-12-12 in headless Chromium, 30 checks (`t2.cjs`, `t2b.cjs`): 1280 × 800 start card,
      default room, L-shaped kitchen and Small apartment are pixel-identical to the pre-018 shots below
      the header and in its left part (the only difference is the right group from x = 959, which gains
      the ⚙ settings button); `[`, `?` and `F` work. 390 × 844 touch: `scrollWidth` 390 (was 489);
      header 56 px, Save 48 px tall inside it; canvas 390 wide from y 56 to the tools bar; Controls
      button 59 × 56; sheet closed → 30 % (216 / 719 px) by Controls → 90 % (647 px) by a tap on the
      handle; a slow 400 px drag down rests at 30 %, a flick closes it; panels (room field) inside;
      Save visible with the sheet at 90 %; the ⋯ menu holds units, help, sun and meter, inside the
      screen; Small apartment and the Shower's cut list keep everything inside 390 px. A mocked
      `visualViewport` (500 px at offset 300, a keyboard) moves the shell to 300–800 with Save at
      303. 820 × 1180: canvas 820 wide; the drawer (400 px) opens from Panels and closes by scrim and
      Esc; help, units and Save in the bar; 1023 px is the tablet shell, 1024 the desktop. `npm test`
      442 + 67 + 27 (one geometry run had a transient failure under load; three re-runs and the full
      suite pass — geometry is untouched by 018), `typecheck:api` clean, `build:client` built.*

- [x] **T3 — Touch canvas.** `TileCanvas.tsx` pointer events, `useCanvasGestures.ts`,
      `utils/device.ts`, hit areas in `RoomShapeLayer` / `PlanLayer` / `AnchorLayer`, phone tools bar,
      `ShapePanel` row tap.
      *Verify:* at 390 × 844 touch (CDP touch events): a two-finger pinch out zooms in about the pinch
      centre (the plan point under it stays within a few px), two fingers moving together pan; one
      finger pans; Draw shape by four taps closes an outline (wall count 4 → shape), a finger moved
      before lifting moves the corner; a cut-out drawn by touch; in a plan, a room rectangle dragged
      by one finger adds a room and walls tapped in; edit mode: one-finger drag moves a tile, a second
      finger mid-drag puts it back; every canvas button ≥ 48 px, tools bar ≥ 56 px. At 1280 × 800 with a
      mouse: draw an outline by clicks, drag a room rectangle, wheel zoom, edit drag — as before.
      (AC-2.1–2.6)
      *Verified 2026-12-12 in headless Chromium with CDP multi-touch (`t3.cjs`, 16 checks; `t3desk.cjs`,
      12): at 390 × 844 a pinch spreading 100 → 200 px doubles the scale with the plan point under the
      centre drifting 0.00 px; two fingers moving (+40, +30) pan exactly that; one finger pans (60, 40);
      Draw shape: three taps and a fourth corner put down 30 px off and slid before lifting give
      (0,0) (2032,0) (2032,1524) (0,1524), and a tap on the first corner closes a 4-wall outline; a
      cut-out by five taps; a pinch while drawing adds no corner; edit mode: a finger drags a tile
      (offset 30 px), a second finger landing mid-drag leaves the committed offset and node position
      unchanged and zooms ×1.83 instead; in a plan a one-finger drag adds a room with 4 walls, two taps
      draw a partition (6 walls after the T-junction), a tap 12,10 px off a corner selects it; every
      visible canvas button ≥ 48 px and the tools bar ≥ 56 px. 820 × 1180: pinch in halves the zoom, all
      canvas buttons ≥ 48 px, the three pills and hint do not overlap. 1280 × 800 mouse: wheel ×1.08
      about the cursor, drag pans, outline by clicks + Enter, the length box takes focus, edit drag,
      room by drag and by two clicks, a drag released over the sidebar still finishes (3 rooms — the
      same count as the pre-018 build run side by side on :5282). Found and fixed on the way: the
      browser's compatibility click after a tap on bare canvas placed a second corner (now ignored for
      800 ms after a touch); a wide hit *stroke* on a small corner circle leaves a hole at its centre
      (a filled hit disc on touch instead); `PlanLayer` corners and openings had no `onTap`. Desktop
      pixel comparison unchanged from T2; `npm test` 442 + 67 + 27, `typecheck:api`, `build:client`.*

- [x] **T4 — Keypad.** `Keypad/LengthKeypad.tsx`, `store/keypadStore.ts`, `DimensionField.tsx`,
      `WallLengthEditor.tsx`, the draw length box.
      *Verify:* at 390 × 844 touch: tapping the room width opens the keypad (no `inputmode` keyboard:
      `inputmode="none"`), `9 ft 2 3/4 in` by keys commits 9 ft 2 3/4 in; Next moves to height; metric
      `2.45` m and `245 cm`; the field stays focused while keys are tapped and `keyboard.type('3.5')`
      still reaches it; a tapped wall's field opens the keypad and Next goes to the next wall; the
      edited field is above the keypad; keys ≥ 48 px. At 1280 × 800: no keypad, typing as before.
      (AC-3.1–3.6)
      *Verified 2026-12-12 in headless Chromium (`t4.cjs`, 26 checks): at 390 × 844 touch the room
      width has `inputmode="none"`; a tap opens the keypad; 9 · ft · 2 · 3/4 · in reads
      "9 ft 2 3/4 in" and previews "= 9 ft 2 3/4 in"; the field keeps focus throughout; the field
      (y 178–210) is above the keypad (top 431) and the shell — bar, Save, tools bar — shrank above
      it; every key ≥ 52 px tall; Next commits 2813.05 mm and moves to H with the keypad still up;
      `keyboard.type('7 ft 1 in')` with the keypad open lands in H and shows on the keypad; Done
      commits 85 in and closes; 100.02 by keys rounds to 100 in; the 16ths row and ⌫ give
      "12 3/16"; metric shows m / cm / mm, 2.45 → 2450 mm, 245 cm → 2450 mm; on the L-shaped kitchen
      a tapped wall opens "Keypad — W1" with its field above the keypad, Next goes to W2 and 8 ft by
      keys sets W2 to 2438.4 mm; the draw length box opens it. 1280 × 800: no keypad, no inputmode,
      the text selected, typing + Enter commits and leaves the field. Fixed on the way: the keypad's
      Next/Done on a canvas wall committed the text of the moment it opened (now through a ref), and
      Next keeps the same input focused, so the keypad is handed to the next wall explicitly. A React
      "setState while rendering" warning on closing a wall's field is pre-existing (the pre-018 build
      logs it too, on desktop). T2, T3 and desktop scripts re-run, all pass; desktop pixels as T2;
      `npm test` 442 + 67 + 27, `typecheck:api`, `build:client`.*

- [x] **T5 — Laser meter.** Settings entry, `parseFieldInput` wiring, Enter/Tab advance.
      *Verify:* meter Off: `3.124` + Enter in the room width reads as before (inches) and blurs;
      meter m: `3.124` + Enter sets 10 ft 3 in (rounded to 1/16) and focuses the height; through the
      outline wall list, `2.5` Enter `1.8` Enter fills W1, W2 and focus moves on; on a tapped wall Enter
      goes to the next wall; meter ft: `10.25` → 10 ft 3 in; with the keypad open the typed number still
      lands. (AC-4.1–4.4)
      *Verified 2026-12-12 in headless Chromium with the keyboard standing in for a meter (`t5.cjs`, 15
      checks): meter Off, a bare 130.3 + Enter is 130.3 in, unrounded, and leaves the field (as before);
      set to m in the ⚙ menu, 3.124 + Enter gives 3124.2 mm = "10 ft 3 in" and focus moves to H; 2.5 +
      Tab sets H to 8 ft 2 7/16 in and moves on; "9 ft 2 in" is still feet and inches; on the L-shaped
      kitchen's wall list 2.5 Enter 1.8 Enter set W1 and W2 (to the 1/16) with focus on W3; a clicked
      wall on the canvas takes 3.2 + Enter and its field moves to W2; ft (decimal) 10.25 → 10 ft 3 in;
      a tile size stays in inches with a meter set; the setting survives a reload and the menu says
      how a meter pairs (no Web Bluetooth). Phone with the keypad open: a typed 3.124 + Enter lands,
      rounds and moves the keypad to H. `readSiteSettings` unit test (garbage → defaults). A real DISTO
      is in T10. `npm test` 442 + 68 + 27, `build:client`, T4 re-run, desktop pixels as T2.*

- [x] **T6 — PWA shell offline.** `public/manifest.webmanifest`, icons, `public/sw.js`, the
      `tileflowServiceWorker()` Vite plugin, `offline/registerSW.ts`, `index.html` links, `vercel.json`.
      *Verify:* `build:client`; `dist/sw.js` lists every `dist/assets/*` file (worker and 3D chunk
      included); `vite preview`: SW active, then offline + reload → the app loads, an example lays out
      tiles (worker from cache), the 3D wall view opens; a `/api/projects` call made online is not in
      any cache; manifest parses with 192/512/maskable icons. (AC-5.1, AC-5.2)
      *Verified 2026-12-12 against `vite preview` of a real build in headless Chromium (SwiftShader
      WebGL), `t6.cjs`, 14 checks: the worker registers and activates, controls the page after a
      reload; `dist/sw.js` lists all 6 `dist/assets` files (`layout.worker-…`, `WallRun3D-…`, `scene-…`
      included) plus `/`, `/index.html`, the manifest and icons, and all 14 are in
      `tileflow-shell-<version>`; an `/api/projects` call made online reached the (stubbed) network and
      no cache holds any `/api/` URL; the manifest is standalone with 192, 512 and maskable 512 icons,
      all served, and the head links it, the Apple touch icon and theme colour. With the context
      offline: reload loads the app; the Bathroom example lays out tiles ("Order to buy", "Full n" —
      the worker came from the cache); the Shower opens in 3D and renders (screenshot), its chunk is
      read from the cache; no app file failed (only Google Fonts, which fall back to the system font).
      Fixed on the way: index.html was missing from the precache list until the plugin ran after
      Vite's HTML plugin; at 390 px the 3D view's camera chips sat on the look toggles (now below them
      under 640 px, unchanged above). The 3D view's own chips are still under 48 px on touch (020's
      overlay; noted for a follow-up). Desktop pixels as T2; `npm test` 442 + 68 + 27, `typecheck:api`.*

- [x] **T7 — Local copy, badge and sync.** `useProjectActions` split, `offline/localProject.ts`,
      `useLocalAutosave.ts`, `sync.ts`, `Shell/SaveBadge`, `RestoredNotice`, `InstallHint`,
      `useAiAvailability` offline, `useOnline`.
      *Verify:* unit tests with the in-memory adapter (round trip, version, garbage ignored, pending
      logic); browser: edit, reload → the edit is back with "Restored from this device" and no start
      card; Save (stubbed `/api`) → Synced; edit → Saved on this device; offline Save → Waiting to sync,
      back online → one PUT and Synced; a never-created project is not POSTed by sync; offline the AI
      panels show the offline line and online they recover without reload; iOS UA (emulated) shows the
      install hint once. (AC-5.3–5.8)
      *Verified 2026-12-12: `local-project.test.ts`, 7 tests (apartment plan + wall run round trip
      through `projectPayload`/`applyProject` is key-identical; single room; a newer-version plan is
      refused changing nothing; malformed records ignored; local/synced/pending status and that only an
      existing project is ever sent; mark pending/synced; adapter round trip). Browser, dev server with
      `/api/*` stubbed (`t7.cjs`, 17 checks; `t7b.cjs`, 4): first visit shows the Start card and keeps
      nothing until a real change (the untouched default is not saved); a change shows "On device"
      within ~1 s and `navigator.storage.persist()` was called; reload brings back the same plan, run and
      name with "Restored from this device" and no Start card; Create → one POST, Synced; edit → On
      device; offline the AI line reads "You're offline — AI features need a connection." and Save sends
      nothing and shows "Waiting · offline"; reload online, then an `online` event → one PUT and Synced;
      AI recovers without reload; a PUT that fails at the network → Waiting, then `visibilitychange` →
      sent with the latest name, Synced; desktop: the badge sits in the header, an offline Create says
      "Press Create when you are back online" and nothing is ever POSTed by itself; iPhone UA shows the
      Add to Home Screen hint, dismissal survives reload, Chromium UA shows none. `sync.ts` was folded into
      `useLocalAutosave.ts` (one listener pair). The notice also goes when another project is opened.
      Desktop below the header still pixel-identical (header right gains the badge after a change);
      offline build check (`t6.cjs`) still passes. `npm test` 442 + 75 + 27, `typecheck:api`, build.*

- [x] **T8 — Sun mode.** `index.css` `html.sun`, settings toggle.
      *Verify:* screenshot with Sun on at 390 and 1280; computed colour of muted text is near-black and
      10–12 px text is ≥ 13 px; canvas pills opaque; Off restores the baseline pixels. (AC-6.1–6.3)
      *Verified 2026-12-12 (`t8.cjs`, 8 checks × 390 touch and 1280): Sun on from the settings menu sets
      `html.sun`; every visible secondary/muted text computes to #111110 (58 / 60 elements); the
      smallest of the 122 / 126 small-text elements is 13 px; the canvas pills, hint bar and stats card
      compute to opaque black; canvas-chrome text is white (except the decorative "·" separators); the
      room's Konva dimension labels go white too. Off removes the class and the screenshot matches the
      one before Sun within antialiasing noise (15 / 56 pixels differ by at most 2/255); Sun survives a
      reload. Screenshots looked over: the phone toolbar labels stay at 13 px and the stats card keeps its
      ▾ clear of the figures. Desktop compare with Sun off unchanged. 442 + 75 + 27, build.*

- [x] **T9 — Close-out.** README, ROADMAP status, review gate.
      *Verify:* `npm test`, `typecheck:api`, `build:client`; key grep prints nothing; every viewport
      script re-run; desktop baseline comparison; no-key run (AI panels explain themselves); slow-3G
      run of the phone view (no wedged spinner).
      *Verified 2026-12-12: `npm test` 442 + 75 + 27; `typecheck:api` clean; `build:client` OK; the key
      grep printed nothing. Re-run in one pass: `t2` (30), `t3` (16), `t3desk` (12), `t4` (26), `t5` (15),
      `t6` (14, production build, offline), `t7` (17), `t7b` (4), `t8` (16) — all pass. Desktop compare
      against the 639ac8d build: identical below the header; the header's right group gains ⚙ and, after
      a change, the badge. No key (this dev server's health says unconfigured, no database): on the
      phone, Brief is disabled with "AI features are not configured on this deployment." and the sheet's
      AI entries say the same; a Save that the server rejects ends and the badge stays "On device".
      Slow 3G (400 ms, 500 kbit/s) at 390 touch: the production build shows the Start card in 6 s (the
      unbundled dev server takes 104 s), an example lays out with no stuck "computing…", the sheet opens
      without sideways scroll, and Save comes back. Found in the gate and fixed: at 640 px the full
      "Waiting to sync · offline" badge ran over the "TileFlow" wordmark — tablets now use the compact
      badge and show the wordmark from 768 px; `t9tab.cjs` at 640 / 820 / 1023 touch: Save on screen, no
      sideways scroll, badge inside the bar and clear of the project name; `t2`, `t7b` and the desktop
      compare re-run after the fix (desktop `errors: none`).*

- [ ] **T10 — On a real device (cannot be done here).** iPhone Safari: Add to Home Screen, standalone
      launch, the real keyboard never covers Save, `storage.persist()`; Android Chrome install
      prompt; a Leica DISTO in keyboard mode filling walls; gloved taps on the tools bar.
