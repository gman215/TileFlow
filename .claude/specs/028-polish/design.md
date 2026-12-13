# 028 — Polish · Design

## 1. Install tip above the sheet (R1)

The sheet's visible height lives in `BottomSheet` (`stops[stop]`, or `dragH` while a finger holds
it). It publishes that height to a tiny store, `useSheetStore` (`Shell/sheetStore.ts`: `{ height,
area }`), from an effect; only subscribers re-render, so dragging does not re-render the panels.
`CompactShell` resets it to 0 on unmount (tablet/desktop never write it, so they read 0: AC-1.5).

`InstallHint` and `RestoredNotice` read it through `useAboveSheet(gap, needed)`:

- sheet closed → their old bottom offsets, unchanged;
- sheet open and `area − height ≥ needed` → `bottom: height + gap`, `z-[46]` (above the sheet's
  `z-[45]`, so the tip is on top and clickable — but it is placed above the sheet's top edge, so
  it covers none of the sheet's controls);
- not enough room (the 90 % stop) → not rendered until the sheet comes down (hidden, not
  dismissed: the flag in `siteStore` is untouched).

Found while verifying: the **tablet** had the same fault — a Start choice opens the drawer, whose
scrim dims the tip and whose body hides its text. `CompactShell` writes `drawer` into the same
store and `useNoteSpot` places the notes right of `min(400px, 88%)` (the drawer's width), in front
of the scrim. When both notes show, the restored notice keeps its 100 px over the tip, as before.

*Alternative rejected:* moving the tip under the top bar. On a phone that strip already holds the
view chips and the hint pill with its Next; the tip there would cover the step line 023 made the
only guidance a closed sheet leaves.

## 2. Refit on extents change (R2)

In `TileCanvas`, an effect watches the `bounds` the Fit button frames. It refits when a change is
*not* the user's own canvas work:

- `pointerHeld` ref: set on `pointerdown` in the canvas container (capture), cleared 150 ms after
  `pointerup`/`pointercancel` on the window (a drag's last store write lands on the up event).
  A change while held is canvas work: it becomes the baseline, no refit (AC-2.2).
- `viewMoved` ref: set by wheel zoom, ± buttons, pinch (`useCanvasGestures` update), stage pan.
  A change with it set becomes the baseline; the first such change opens a 1.5 s window (not
  extended by later changes) after which the flag clears, so W then H typed after a zoom count as
  one change and keep the zoom, and the next edit refits (AC-2.3). Found in the browser: clearing
  it on the first change refitted on H.
- `draft` active → baseline only (AC-2.4).
- Otherwise schedule a fit 200 ms later (one timer; a second change restarts it: AC-2.5). The fit
  itself clears `viewMoved`.
- The plan case uses the same rule; plan wall edits happen with the pointer held, typed wall
  lengths and undo refit. Loading still refits through `viewEpoch` (AC-2.6).

Comparison is by value (x, y, w, h rounded to 1 mm), so re-renders that rebuild `bounds` with the
same numbers do nothing.

## 3. 3D tile click everywhere (R3)

Choices considered:

1. **Jump to step 2 and open the panels on every click.** Simple, but on a phone a tap is the
   only way to read a tip (024 AC-5.2): every tap would throw the sheet over the 3D view and lose
   the user's step. Most jarring; rejected.
2. **Show the piece in place only.** Never jarring, but the click's purpose — get to the wall's
   sizes — would be lost off step 2.
3. **In place, with a way there (chosen).** If the row is on screen (checked by `isShown`: it
   exists, `checkVisibility({ visibilityProperty: true })` where supported, and its rect is inside
   the viewport) the click does what it did. If not, a small card at the click says what was hit
   (the tip text in Cuts; "Wall n" in Finish) and offers **Show Wall n ›**. The button sets step 2
   in guided mode, calls `requestPanels()` (opens the phone sheet to its middle stop / the tablet
   drawer), then polls a few frames (≤ 1.2 s) for the row to be shown and scrolls to it and marks
   it as before. Nothing moves unless asked.

The card is `pointer-events-auto` (the hover tip stays `pointer-events-none`), closes on ×, Esc, the
next pointerdown on the canvas, an orbit start, or 8 s.

## 4. Light projects list (R4)

`GET /api/projects?view=summary` uses a Prisma `select`: `id, name, createdAt, updatedAt`,
`room { width, height, unit }`, `tileConfig { width, height, pattern }`. The Json columns (`plan`,
`walls`, `finishes` with its photo data URLs, `ordering`, `proposal`, `boxes`) are not read from the
database at all. The select lives in an exported constant (`PROJECT_SUMMARY_SELECT`) so a unit test
pins that no heavy column is in it.

Without the flag the response is unchanged: the 018 PWA can keep an old bundle on a phone, and that
bundle's Load applies `projects[0]` directly — a slim item there would load an empty plan, then the
next Save would PUT `plan: null` over the real one. An opt-in flag cannot break it. (Retiring the
full list is a later decision, once old bundles have aged out.)

Client: `api.listProjectSummaries()` → `ProjectSummaryDTO[]` (its own type, without the payload
fields, so `applyProject(summary)` does not type-check); `handleLoad` lists, then
`api.getProject(id)`, then applies. `GET /:id` still includes `layouts` (saved snapshots); the
client does not use them, noted for later, not changed. No other client code lists projects
(proposals use `/projects/:id/proposals`; the offline copy is IndexedDB).

## 5. One live region (R5)

`Shell/Announcer.tsx`: a visually hidden `<div role="status" aria-live="polite">`, mounted once in
`App` above the shell split, empty on first render, fed by `useAnnounce` (`announce(text)`; the
same text twice in a row is re-announced by clearing first and setting on the next frame).
`HintBar`, `SaveBadge` and `RestoredNotice` lose `role="status"` (keep their testids; the badge
keeps its `aria-label`). They call `announce` on: step line change (HintBar, only when the line is a
step line and the step changed — tool hints change too often to read out), save status change after
mount, restored shown.

## 6. Small things found (R6)

Filled in as found; each says fixed or left.
