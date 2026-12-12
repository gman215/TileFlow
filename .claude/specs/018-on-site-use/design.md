# 018 — On-Site Use · Design

## Shape of the change

```
                ┌──────────── useLayoutMode() — matchMedia: phone <640 · tablet <1024 · desktop
App.tsx ────────┤
                ├─ desktop: the existing JSX (aside + resizer + canvas), untouched
                ├─ tablet : TopBar + canvas full width + <Drawer> holding <SidebarPanels/>
                └─ phone  : TopBar(compact) + canvas + <BottomSheet> holding <SidebarPanels/> + tools bar
                     │
                     └─ shell height/offset follow visualViewport (useVisualViewport → CSS vars)

TileCanvas ── Konva pointer events (mouse + touch) ── useCanvasGestures (pinch / two-finger pan)
                                                       └─ utils/gestures.ts (pure, tested)

DimensionField / WallLengthEditor / draw length box
   │ coarse pointer → inputMode="none" + LengthKeypad (portal to body)
   │ text → parseFieldInput(text, display, settings)   ← measurements.ts (extended, tested)
   │                      └─ utils/keypad.ts (pure key → text reducer, tested)
   └ Enter / Tab with a meter unit → focusNextLength() / neighbourWall()

store/siteStore.ts (zustand, localStorage): meterUnit, roundTo, sun, a2hsDismissed

useProjectActions ── projectPayload(state)  ─┬─ POST/PUT /api/projects   (unchanged path)
                     applyProject(project)  ─┤
offline/localProject.ts ── IndexedDB 'tileflow' / 'projects' / 'current'
offline/useLocalAutosave ── store.subscribe → debounce 1 s → put(); restore on open; persist()
offline/sync.ts ── 'online' + 'visibilitychange' → resend a Save that failed offline
public/sw.js ◀── vite plugin `tileflowServiceWorker()` writes the build's file list + version
```

No store field is added to `tileFlowStore.ts` (018's settings live in their own small store, so the
1,900-line store and 022's work there do not collide). No AI route, prompt or server change.

## Decisions

**D1 — Layout mode in JavaScript, not breakpoint classes.** The sidebar's width is an inline style
clamped against `window.innerWidth` (011), and the canvas toolbar already measures itself
(`compactToolbar`, `stackToolbar`). Scattering `sm:`/`lg:` classes over the desktop markup would make
"desktop unchanged" (AC-1.1) a matter of hoping every class has a `lg:` twin. Instead
`hooks/useLayoutMode.ts` reads `matchMedia('(min-width: 640px)')` / `('(min-width: 1024px)')` and App
renders one of three containers. At ≥ 1024 px the JSX path is the old one, verbatim. A `coarse:`
Tailwind screen (`raw: '(pointer: coarse)'`) enlarges controls on any touch device.

**D2 — Panels mounted once.** The sidebar's contents move, unchanged, into
`components/Shell/SidebarPanels.tsx`. App mounts it in exactly one container per mode (aside,
drawer, sheet), so panel state (open drawers, chat history) is not duplicated, and 022 adding a
panel touches one list. `main.tsx` is not touched (022 may route there).

**D3 — Bottom sheet.** `components/Shell/BottomSheet.tsx`: fixed above the phone tools bar, height
is one of `0`, `30 %`, `90 %` of the shell (visual viewport) height. The handle takes pointer events
(`setPointerCapture`), follows the finger, and snaps to the nearest position on release (a fling of
> 0.5 px/ms goes one step in its direction). `snapSheet()` is pure (tested). The canvas behind keeps
its full size: the sheet overlays it, so the layout does not refit while the sheet moves.

**D4 — Save above the keyboard.** Save stays in the top bar on every viewport (never a bottom bar);
on phone/tablet the shell is `position: fixed` with `top: var(--vv-top)` and
`height: var(--vv-height)` from `hooks/useVisualViewport.ts` (`visualViewport` resize/scroll), so
when iOS pans the page for a keyboard the bar is still on screen. The viewport meta adds
`interactive-widget=resizes-content` (Chrome Android shrinks the layout viewport instead), and
`viewport-fit=cover` with `env(safe-area-inset-*)` padding for the notch and home bar. Length fields
on touch never raise the OS keyboard at all (R3).

**D5 — Konva pointer events.** The stage's `onMouseDown/Up/Move` become `onPointerDown/Up/Move`
(Konva 9 fires these for mouse, pen and touch); the room tool's window `mouseup` becomes
`pointerup`. For `pointerType === 'mouse'` the code path is the old one. For touch while drawing:
down sets `pointerMM` (the preview appears under the finger), move updates it, up places the corner
through the existing `placePoint()`; the stage `tap` that follows is ignored for that gesture.

**D6 — Gestures.** `components/Canvas/useCanvasGestures.ts` listens to native `pointerdown/move/up`
(capture) on the canvas container, which has `touch-action: none`. With two touch pointers down it
stops the stage drag (`stage.stopDrag()`), and each move applies `pinchStep(prev, next, view)` from
`utils/gestures.ts` — scale by the distance ratio about the previous midpoint, then translate by the
midpoint's movement, clamped to the existing `MIN_SCALE`/`MAX_SCALE`. A tile being dragged when the
second finger lands is reset to its offset (`cancelTileDrag`), so nothing half-moved is committed
(AC-2.3). `Konva.hitOnDragEnabled = true` so hit-testing keeps working during a drag on touch.
One-finger pan stays Konva's own stage drag.

**D7 — Touch hit areas.** `utils/device.ts` exports `TOUCH = matchMedia('(pointer: coarse)')`
evaluated once; canvas handles use `hit(px)` = `px` on a mouse, `max(px, 44)` on touch, divided by
the scale as today. Toolbar buttons use `coarse:min-h-12 coarse:min-w-12`; the phone tools bar uses
56 px buttons.

**D8 — One parser.** `measurements.ts` gains `parseFieldInput(text, display, opts)`:
`opts.meterUnit` (applied only to a bare number, and only for room-length displays — `feet` or `m`)
and `opts.roundTo` (sixteenths per inch, or 1 mm metric). It also accepts a metric suffix
(`245 cm` in a metres field). Everything else is `parseDisplayToMM` as before, so with default
options the result is identical (tested). `DimensionField`, `WallLengthEditor` and the draw length box
call it.

**D9 — Keypad.** `components/Keypad/LengthKeypad.tsx`, portalled to `body` (Job mode hides `#root`),
driven by `store/keypadStore.ts`: the focused field registers `{label, display, text, setText,
commit, next}`. Keys call `keypadKey(text, key, system)` (`utils/keypad.ts`, pure, tested) and
`setText`. Every key `preventDefault`s on `pointerdown` so the field never blurs (DimensionField
commits on blur) and a hardware keyboard keeps typing into it (AC-3.5). The field has
`inputMode="none"` on touch — not `readOnly`, which would block a meter. The sheet reserves its
height at the bottom of the shell and scrolls the field into view above it (AC-3.6).

**D10 — Meter auto-advance.** With a meter unit set, Enter or Tab in a `DimensionField` commits and
focuses the next `input[data-length-field]` in document order (`focusNextLength`); on a tapped wall
it is the existing `neighbourWall(target, +1)` path that Tab already uses. Off, Enter behaves as
before (commit, blur).

**D11 — Service worker: hand-written, with a 30-line build plugin, no dependency.** vite-plugin-pwa
(Workbox) would do it, but it is a large dev dependency for three rules, and the rules matter more
than the tooling: never touch `/api/*`, precache *every* chunk (the layout Web Worker and the three.js
chunk are lazy — runtime caching would miss whichever the user had not opened yet, and offline
layout *is* the app), network-first navigation. `public/sw.js` is the source; the plugin
`tileflowServiceWorker()` in `vite.config.ts` replaces `self.__PRECACHE__` and `self.__VERSION__`
in it at `generateBundle` with the bundle's file names and a hash of them. Install precaches; activate
deletes other versions' caches; `/assets/*` cache-first (hashed, immutable); navigations network-first
falling back to cached `/index.html`; Google Fonts stale-while-revalidate in their own cache (the
fallback system font is acceptable if they were never fetched). Registered from
`offline/registerSW.ts` only when `import.meta.env.PROD`, so `npm run dev` is unaffected. Vercel
serves `/sw.js` and `/manifest.webmanifest` as static files (no rewrites in `vercel.json`); `sw.js`
gets `Cache-Control: no-cache` there so updates are seen.

**D12 — Local copy through the same code as Save/Load.** `useProjectActions` is split: the payload
object in `handleSave` becomes `projectPayload(state)`; the body of `handleLoad` after the fetch
becomes `applyProject(project)`. `offline/localProject.ts` stores `{ v: 1, payload, projectId,
projectName, savedAt, syncedAt, pending }` in IndexedDB behind a small adapter interface (an
in-memory adapter in tests). Restore calls `applyProject` — no third loader. The autosave
subscriber ignores changes caused by the restore itself and by layout recomputes (it keys on
`JSON.stringify(projectPayload())`).

**D13 — Sync rules.** `syncedAt` is set by a successful server save; a local save after that makes
the badge "Saved on this device". A Save that fails with the browser offline (or a network
`TypeError`) sets `pending` and shows "Waiting to sync"; `online` and `visibilitychange → visible`
retry it. Only a project with a `projectId` is retried (an update); a never-saved project is never
created on the server without the user pressing Create. Last write wins — there is no merge.

**D14 — AI offline.** `useAiAvailability` adds `online` (from `navigator.onLine` + events); offline
it reports the reason "You're offline — AI features need a connection." and `configured: false`.
A failed health probe made while offline is not cached, and the hook re-probes on `online`.

**D15 — Sun mode is CSS.** `html.sun` in `index.css` overrides the few colour tokens
(`text-ink-secondary`, `text-ink-muted`, translucent whites on the canvas chrome), bumps the
arbitrary small sizes (`text-[9px]…text-[12px]`) and darkens hairlines. The canvas pills' shared
`PILL_STYLE` reads a CSS variable. No component logic changes.

## Files

New: `client/src/hooks/useLayoutMode.ts`, `useVisualViewport.ts`, `useOnline.ts`;
`client/src/components/Shell/{SidebarPanels,TopBar,BottomSheet,Drawer,SettingsMenu,SaveBadge,
InstallHint,RestoredNotice}.tsx`; `client/src/components/Canvas/useCanvasGestures.ts`;
`client/src/components/Keypad/LengthKeypad.tsx`; `client/src/store/{siteStore,keypadStore}.ts`;
`client/src/utils/{gestures,keypad,device,sheet}.ts`; `client/src/offline/{localProject,
useLocalAutosave,sync,registerSW}.ts`; `client/public/{sw.js,manifest.webmanifest,icons/*}`;
tests `client/tests/{measurements-field,keypad,gestures,sheet,local-project}.test.ts`.

Changed: `App.tsx`, `TileCanvas.tsx` (events, gestures, phone toolbar placement, hit areas),
`DimensionField.tsx`, `WallLengthEditor.tsx`, `ShapePanel.tsx` (row hover → tap), `StatsPanel.tsx`
/ `RunStatsPanel.tsx` / `StartCard.tsx` (fit 390 px), `useProjectActions.ts` (split),
`useAiAvailability.ts`, `measurements.ts` (one new export), `index.html`, `index.css`,
`tailwind.config.js` (`coarse` screen), `vite.config.ts` (plugin), `vercel.json` (headers).

## Verification approach

Headless Chromium (Playwright) at 390 × 844 (`hasTouch`, `isMobile`), 820 × 1180 (touch) and
1280 × 800 (mouse). Two-finger pinch through CDP `Input.dispatchTouchEvent` (Playwright's
touchscreen is one finger). Offline with `context.setOffline(true)` against `vite preview` of a real
build. `/api/projects` is answered by Playwright route stubs, so sync is tested without touching the
server. Cannot be verified here, and left unticked if a task depends on them: a real iPhone (Add to
Home Screen, standalone mode, the real keyboard, `storage.persist()` prompt), a real DISTO, gloves.
