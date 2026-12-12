# 019 — Visuals · Requirements

**Status:** Complete — verified 2026-12-11 (see tasks.md); pan smoothness on real hardware to be checked by a person
**Depends on:** 012-installer-output (product keys, the set-out sheet), 013-patterns-and-shapes
(checkerboard's two colours), 014-wall-tiling (wall runs, the elevation), 020-wall-3d-view (the 3D
view and its Cuts / Finish chips)

## Purpose

Every tile on screen today is blue (full) or orange (cut). That is the right drawing for the
installer — it answers "what do I cut?" — but it is the wrong one for the homeowner standing next
to them, whose question is "what will it look like?". Retail visualizers (Roomvo, MSI's
multi-surface visualizer, Daltile's Stylizer, Wizart) all answer it the same way: the real tile
colour or a photo of the tile, and **grout colour and width as core controls**, with quick
*match / mid-grey / contrast* choices, because grout changes the look of a floor more than any
other single decision. They also all say that screen colour is a guide, not a match.

This spec adds that look without disturbing the installer's drawing:

1. **A tile's look** — a colour (picker + a short palette of common tile colours) and optionally a
   photo of the tile, per tile product; a checkerboard's second colour the same way.
2. **Grout colour** — match / mid-grey / contrast swatches and a picker; grout width (already in the
   tile settings) drawn to scale.
3. **One Cuts / Finish switch** that every drawing honours: the floor plan canvas, the wall
   elevation, the 3D view and (as an option) the printed set-out sheet.

Nothing here computes a quantity. Colours never reach the engine, the worker or any AI request.

---

## R1 — A tile's look

**WHEN** the user picks a colour or a photo for a tile
**THE SYSTEM SHALL** keep it for that tile product and use it wherever the Finish look is drawn.

- **AC-1.1** The Tile step has a **Look** section: a colour swatch that opens the browser's colour
  picker, and a palette of about a dozen common tile colours (whites, creams, beiges, greys,
  charcoal, black, terracotta, sage, navy, wood).
- **AC-1.2** **Photo:** the user can upload a photo of the tile (JPEG, PNG, WEBP). It is decoded and
  downscaled in the browser to at most 256 px on its long side and JPEG-encoded, so a stored photo
  is ≤ 100 000 base64 characters; its average colour becomes the tile colour (editable). A
  **Remove** button drops it. An unreadable file shows a plain message and changes nothing.
- **AC-1.3** A photo is drawn across each tile in the tile's own frame — its long side along the
  tile's long side, turned with the tile (herringbone, 45° diagonal, wall panels) — not as a
  wallpaper across the room.
- **AC-1.4** **Checkerboard:** while the pattern is checkerboard, the Look section shows a second
  colour (and optional photo) for the dark tiles, with the same controls.
- **AC-1.5** A look belongs to the tile product: its size (012's product key) *and* surface — a
  12 × 24 on the floor and a 12 × 24 on a wall can look different. Changing a room's or run's tile
  size shows that size's look (default if none). Looks are not outline edits: undo/redo leaves
  them alone.
- **AC-1.6** With nothing chosen, Finish uses neutral defaults (a warm white tile, a dark second
  colour, mid-grey grout) — the 020 3D Finish look.

## R2 — Grout colour

**WHEN** the user picks a grout colour
**THE SYSTEM SHALL** draw the joints in it, at their real width.

- **AC-2.1** Three quick swatches, worked out from the tile colour: **Match** (the tile's colour a
  shade darker), **Mid grey**, and **Contrast** (charcoal on a light tile, near-white on a dark
  one); plus a picker for any colour. The chosen one is marked.
- **AC-2.2** In Finish, grout is the colour seen *between* the tiles: the engine already leaves the
  real joint width between pieces, so joints are drawn to scale (a 3 mm joint is 3 mm at every
  zoom; zoomed far out it closes to nothing, as it does in real life).
- **AC-2.3** The Look section says plainly that colours on screen are a guide and to check a real
  sample (and the printed finish sheet says the same).

## R3 — One Cuts / Finish switch

**WHEN** the user switches between Cuts and Finish
**THE SYSTEM SHALL** draw every view in that look.

- **AC-3.1** A **Cuts / Finish** switch on the floor canvas (beside the pattern name). Cuts is the
  default and is exactly today's drawing; the choice is remembered per browser.
- **AC-3.2** **Floor canvas, Finish:** tiles in their colour or photo, no outline stroke, the room
  floor in the grout colour; in a plan, each room in its own product's look; cut-outs still read as
  untiled; the legend shows the tile and grout swatches instead of full/cut.
- **AC-3.3** **Wall elevation, Finish:** the same, with the run's own look (its surface is a wall).
- **AC-3.4** **3D:** the 020 Cuts / Finish chips are this same switch. Finish shows the run's
  tile colour/photo, checkerboard's second look and the grout colour on the wall behind the tiles;
  the floor under a linked run shows the room's look. Switching repaints without a rebuild.
- **AC-3.5** Cut letters (canvas and sheet) and start-line labels stay readable on any tile colour
  (a light halo).

## R4 — The set-out sheet in the finish look

**WHEN** the user prints the set-out sheet
**THE SYSTEM SHALL** offer to print the drawings in the finish look.

- **AC-4.1** The sheet's toolbar has a **Finish look** toggle (on by default when the canvas is in
  Finish). On: floor drawings and wall elevations fill tiles with their colour (a photo's average
  colour) and the room/wall behind with the grout colour; the 3D thumbnail is drawn in Finish.
  Off: today's sheet, unchanged.
- **AC-4.2** In the finish look the cut letters, start lines, their dimensions and the set-out
  point stay readable, and the settings block names the tile and grout colours with the
  "screen and print colours are a guide" note.

## R5 — Saved with the project

**WHEN** a project is saved and loaded
**THE SYSTEM SHALL** keep every look, back-compatibly.

- **AC-5.1** Looks (colours, photos, grout colours) are saved with the project (Prisma
  `Project.finishes`, validated by the server's Zod schema) and restored on load, on both the plan
  and the single-room path. A rejected plan load leaves the open project's looks untouched.
- **AC-5.2** A project saved before 019 loads with the defaults; a pre-019 payload still saves.
- **AC-5.3** The server refuses malformed looks (bad key, bad colour, a texture that is not a JPEG
  data URL or is over the size cap, too many entries) with 400.
- **AC-5.4** A photo used by several products is stored once.

## R6 — Nothing else regresses

- **AC-6.1** The engine's layouts, counts, cut list and order are unchanged; changing a colour or
  photo never triggers a layout recompute.
- **AC-6.2** No AI request changes shape: no colour or photo is ever sent to an `/api/ai/*` route,
  and no prompt changes version.
- **AC-6.3** Cuts mode on every surface is pixel-for-pixel today's drawing.
- **AC-6.4** **Performance:** the canvas stays live (the 150 ms recompute promise) with photos on a
  large plan. Each photo is decoded once; a tile is drawn with its photo only when it is at least
  ~14 px on screen and the view holds no more than ~4 000 tiles, otherwise in its flat colour.
  A drag/pan frame time on a large plan in Finish with photos is measured and reported.
- **AC-6.5** Works with `GEMINI_API_KEY` unset and on slow 3G (saving a project with photos does not
  wedge the UI).

## Out of scope

- A customer-facing quote/proposal page (022 uses these pictures).
- Per-room grout colour distinct from the product's (the look is per product and surface).
- Colour-managed printing or matching a manufacturer's colour codes.
- Glossy/normal-mapped 3D materials, lighting presets.
- A shared library of manufacturer tile photos.
