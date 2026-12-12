# 018 — On-Site Use · Requirements

**Status:** In progress
**Depends on:** 010-ux-onboarding (toolbar, hint line, shortcuts), 011-layout-control (sidebar
resize, wall length on the wall), 021-job-mode (the responsive, phone-first pattern this spec
extends to the rest of the app)

## Purpose

TileFlow is a desk app. The installer measures and lays out on site, with a phone or a tablet, often
in gloves, in daylight, with no signal in a basement. Field research ([IMPROVEMENT-PLAN](../IMPROVEMENT-PLAN.md)):

1. **It does not fit a phone.** At 390 px the canvas gets ~125 px and the header runs off the
   right edge (the page is 489 px wide). TilePlan's top complaint is a Save button hidden by the
   on-screen keyboard.
2. **The canvas is mouse-only.** Zoom is the wheel; drawing a room, a wall or a cut-out listens to
   mouse events only, so it cannot be done with a finger.
3. **Typing `9 ft 2 3/4 in` on a phone keyboard is slow**, and laser meters (Leica DISTO and
   others through SerialMagic Keys) type into the focused field as a Bluetooth keyboard — a bare
   number in the meter's unit, then Enter or Tab.
4. **No signal, no app.** Nothing is cached and an unsaved project lives only in memory.

No model call is added; every figure stays the engine's (Constitution I). AI surfaces explain
themselves offline (Constitution IV).

Viewports named below: **phone** < 640 px wide, **tablet** 640–1023 px, **desktop** ≥ 1024 px.
"Touch device" means a coarse primary pointer (`(pointer: coarse)`).

---

## R1 — A responsive shell

**WHEN** the app is opened on a phone or a tablet
**THE SYSTEM SHALL** give the canvas the screen and put the controls where a thumb reaches them,
without changing the desktop layout.

- **AC-1.1** Desktop (≥ 1024 px) renders the existing layout unchanged: header, resizable sidebar,
  canvas, every keyboard shortcut. A 1280 × 800 screenshot of the start card, the default room,
  the L-shaped kitchen and the Small apartment matches the pre-018 one pixel for pixel (volatile
  text masked) everywhere except the header's right-hand group, which gains the save badge (R5)
  and a settings menu (R4, R6).
- **AC-1.2** Phone: the page is exactly the screen wide (`scrollWidth` = 390 at 390 px — no
  sideways scroll) and the canvas fills the space between a compact header (≤ 56 px) and a bottom
  toolbar.
- **AC-1.3** Phone: the controls (the sidebar's panels, same components, same order) are in a
  bottom sheet with three positions — closed, about 30 % and about 90 % of the screen — opened from
  the toolbar and moved by dragging its handle or tapping it. The panels are mounted once, in one
  container, whatever the viewport.
- **AC-1.4** Phone: the header holds the logo, the project name (truncated), the save status
  (R5), **Save / Create**, and a menu button; the menu holds units, help, sun mode (R6) and the
  laser-meter setting (R4).
- **AC-1.5** Tablet (portrait or landscape): the canvas takes the full width and the panels open as
  a drawer over it (from a header button; a scrim or Esc closes it). The header keeps units, help,
  the settings menu and Save.
- **AC-1.6** Save is never hidden by an on-screen keyboard: it lives in the top bar, never a bottom
  bar; on phone and tablet the shell follows the *visual* viewport (`visualViewport` height and
  offset) so the header stays on screen while a keyboard is up; the viewport meta asks for
  `interactive-widget=resizes-content`.
- **AC-1.7** The start card, the stats card, the wall-run cut list and the hint line fit a 390 px
  screen with nothing clipped off its edge.

## R2 — A touch canvas

**WHEN** the canvas is used with fingers
**THE SYSTEM SHALL** pan, zoom and draw as it does with a mouse.

- **AC-2.1** Two fingers pinch-zoom about the point between them and pan as they move together; one
  finger on empty canvas pans (as the mouse drag does). Zoom stays within the existing limits.
- **AC-2.2** Drawing works by touch: the room outline and cut-out corners (single room), walls and
  room rectangles (floor plan). The finger down shows the snapped preview (the same snapping,
  length label and closing ring as the mouse), moving the finger moves it, and lifting places the
  corner. A second finger during a draw cancels that corner and pinches instead.
- **AC-2.3** In tile edit mode one finger drags a tile and two fingers pan/zoom; a second finger
  landing mid-drag puts the tile back where it was rather than committing a half-move.
- **AC-2.4** On a touch device every canvas control is at least 48 × 48 px; the phone's bottom
  toolbar buttons are at least 56 px tall. Corner, wall and resize handles on the canvas have a
  hit area of at least ~44 screen px on touch.
- **AC-2.5** Nothing needs hover: every hover affordance has a tap equivalent (the tools are
  explicit modes; tapping a wall opens its length).
- **AC-2.6** With a mouse, drawing, dragging, wheel zoom and the edit drag behave exactly as before.

## R3 — A feet-inch-fraction keypad

**WHEN** a length field is focused on a touch device
**THE SYSTEM SHALL** open a keypad sheet instead of the phone keyboard.

- **AC-3.1** Applies to every `DimensionField` (room, outline walls, tile, grout, plan, wall, wall
  run), the length field on a tapped wall, and the drawing length box. Desktop keeps plain typing
  (no keypad on a fine pointer).
- **AC-3.2** Imperial keypad: digits, `ft`, `in`, a fraction row (1/16, 1/8, 1/4, 3/8, 1/2, 5/8,
  3/4, 7/8, with the odd sixteenths one tap away), backspace, clear, **Next** (commit, go to the
  next length field — the next wall on a tapped wall) and **Done** (commit, close). Metric
  keypad: digits, `.`, and `m` / `cm` / `mm` as the unit of what is typed.
- **AC-3.3** The keypad builds text the existing parser reads (`9 ft 2 3/4 in`, `2.45 m`); parsing is
  `measurements.ts`, extended, not forked. What it will commit is shown, formatted, as it is typed.
- **AC-3.4** A keypad entry for a room or wall length is rounded to 1/16 in (imperial; setting:
  1/8, 1/16, 1/32) or 1 mm (metric).
- **AC-3.5** Every keypad key is ≥ 48 px tall, and the field keeps focus while keys are tapped, so a
  hardware keyboard or a laser meter can still type into it with the keypad open.
- **AC-3.6** The keypad never covers the field it is editing: the sheet scrolls the field into view
  above itself.

## R4 — Laser meters in keyboard mode

**WHEN** a laser meter paired as a Bluetooth keyboard types a measurement into a length field
**THE SYSTEM SHALL** read it in the meter's unit and move on to the next wall.

- **AC-4.1** A setting, **Laser meter**: Off (default) / m / mm / ft (decimal) / in, kept in this
  browser. Off, typing behaves exactly as before.
- **AC-4.2** With a meter unit set, a *bare* number (`3.124`, `3124`, `10.25`) typed into a room or
  wall length field is read in that unit and rounded as AC-3.4; anything with a unit or a fraction
  (`9 ft 2 in`, `3/4`) is read as before.
- **AC-4.3** With a meter unit set, Enter or Tab in a length field commits and moves focus to the next
  length field (the next wall in the outline's wall list or on the canvas); the last one keeps
  focus. On desktop with the setting Off, Enter still commits and leaves the field.
- **AC-4.4** No Web Bluetooth (unsupported on iOS Safari); nothing to pair inside the app — the
  setting explains how the meter connects.

## R5 — Works offline, keeps the work on the device

**WHEN** the installer opens the app without signal, or loses it mid-job
**THE SYSTEM SHALL** keep working and keep the project.

- **AC-5.1** A web app manifest (name, icons 192/512 and maskable, theme colour, `display:
  standalone`, start URL) and an Apple touch icon, so it installs to the home screen.
- **AC-5.2** A service worker (production builds only) precaches the app shell and every built
  chunk — the layout worker and the 3D chunk included — so a second visit loads and lays out tiles
  with the network off. Navigations are network-first with the cached shell as fallback. It never
  caches or answers `/api/*`. A new build replaces the old cache.
- **AC-5.3** The open project is saved to IndexedDB on every change (debounced ~1 s) and restored on
  the next open with a dismissible notice "Restored from this device". Restoring goes through the
  same loader as opening a saved project. The first-run start card does not cover a restored project.
- **AC-5.4** `navigator.storage.persist()` is asked once, after the first local save.
- **AC-5.5** A save badge: **Synced** (the server copy is current), **Saved on this device** (local
  changes not on the server), **Waiting to sync** (a Save failed because the network was down).
- **AC-5.6** A Save made offline is kept on the device and marked waiting; it is sent when the
  browser comes back `online` or the page becomes visible again — not Background Sync (iOS lacks
  it). Sync updates a project that already exists on the server; a project never saved to the server
  is never created there silently.
- **AC-5.7** Offline, the AI panels show one plain line ("You're offline — AI features need a
  connection.") and stay out of the way (Constitution IV); back online they work without a reload.
- **AC-5.8** On iOS Safari (not yet installed) a one-time, dismissible hint says how to add the app
  to the home screen.

## R6 — Sun mode

**WHEN** the installer turns on Sun mode
**THE SYSTEM SHALL** use a high-contrast, larger-text theme for daylight.

- **AC-6.1** A toggle in the settings menu (the header menu on every viewport), kept in this browser.
- **AC-6.2** Secondary and muted text go to near-black; small text (≤ 12 px) is at least 13–14 px;
  translucent canvas chrome becomes opaque black with white text; panel borders darken.
- **AC-6.3** Off, nothing changes.

## Out of scope

Web Bluetooth lasers; Background Sync; real-time multi-device merge (sync is last-write-wins to the
server copy); a native app; an offline AI fallback.
