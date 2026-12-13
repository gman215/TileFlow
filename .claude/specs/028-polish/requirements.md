# 028 — Polish · Requirements

**Status:** Complete (T0–T6) — verified 2026-12-13
**Depends on:** 018 (shells, install hint, offline copy), 023 (guided steps, panels request),
024 (3D visuals) — all merged at `7d28fe0`.
**Gemini capability:** none. No AI route, prompt or schema changes; `schema.prisma` untouched.

## Purpose

Small but real faults found while integrating 023 and 024, each seen in the browser before it is
fixed (`shots/before-*`), and seen fixed after (`shots/after-*`).

## R1 — The install tip is not hidden by the phone's sheet

**WHEN** the iOS "Add to Home Screen" tip (018 AC-5.8) is showing on a phone and the bottom sheet
opens (a Start card choice, the hint's Next, the Controls button, a drag)
**THE SYSTEM SHALL** keep the tip visible and dismissable without covering the sheet's controls.

- **AC-1.1** With the sheet at its middle stop the tip sits wholly above the sheet's top edge, and
  the element under the tip's centre is the tip.
- **AC-1.2** The tip's × (≥ 48 px) dismisses it at every sheet stop where it shows.
- **AC-1.3** Where there is no room above the sheet (its top stop) the tip waits — hidden, not
  dismissed — and comes back when the sheet comes down. It never covers the sheet.
- **AC-1.4** The "Restored from this device" notice follows the same rule (it had the same fault).
- **AC-1.5** Tablet: with the drawer open (023 opens it on a Start choice, just as the phone's
  sheet) the tip and the notice sit to the right of the drawer, in front of its scrim. Desktop is
  unchanged.

## R2 — The floor view refits after a size change

**WHEN** the room's or plan's extents change from a typed value (a size field, a keypad entry)
**THE SYSTEM SHALL** refit the view to the new extents, as **Fit** does.

- **AC-2.1** Typing 20 × 14 ft over 10 × 8 ft leaves the whole room in view above the stats card.
- **AC-2.2** **WHILE** an edge or corner is being dragged on the canvas, or within the gesture that
  ended it, the view does not move; the size reached becomes the new baseline (no refit on release).
- **AC-2.3** **IF** the user panned or zoomed (wheel, ± buttons, pinch, stage drag) since the last
  extents change, the next change does not refit; the one after it does (the rule is per change).
- **AC-2.4** While a drawing (outline, cut-out, wall) is in progress the view does not refit.
- **AC-2.5** Two fields committed in quick succession (W, then H) refit once, to the final extents.
- **AC-2.6** Loading an example or a project still refits (existing `viewEpoch` rule).

## R3 — A 3D tile click works on every step

**WHEN** a tile is clicked or tapped in the wall 3D view and its wall's row is not on screen
(guided mode on a step other than 2, or the phone sheet / tablet drawer closed)
**THE SYSTEM SHALL** show a small card at the click naming the piece and its wall, with a button
**Show Wall n** that goes to step 2, opens the sheet or drawer, scrolls to that wall's row and
marks it, as a click does when the row is visible.

- **AC-3.1** When the row is visible (all controls, or step 2 with the panels on screen) the click
  behaves as before: scroll and mark the row, no card.
- **AC-3.2** The card never changes the step or opens a panel by itself; only its button does.
- **AC-3.3** The card closes on its ×, on Esc, on the next click or orbit, and after 8 s.
- **AC-3.4** Touch: where the row is shown, the tap tip (024 AC-5.2) shows as before. Where it is
  not (the usual case on a phone, sheet closed), the card takes the tip's place — it carries the
  same text — for up to 8 s; its button and × are ≥ 48 px.

## R4 — The projects list is light

**WHEN** the client lists projects **THE SYSTEM SHALL** fetch only what the list needs, and load
a project's full payload by id when it is opened.

- **AC-4.1** `GET /api/projects?view=summary` returns, per project, `id`, `name`, `createdAt`,
  `updatedAt` and a small summary (room size and unit, tile size and pattern) — no plan, walls,
  finishes, photos, ordering or proposal.
- **AC-4.2** `GET /api/projects` with no flag is unchanged, so an older client (a cached PWA)
  that applies the list's first item keeps working.
- **AC-4.3** The client's Load lists with the flag, then `GET /api/projects/:id`, then applies it;
  the summary has its own type, so applying a summary does not compile.
- **AC-4.4** Payload size for 4 projects with 2 photos each, measured before and after.

## R5 — One live region

- **AC-5.1** The page has exactly one `role="status"` / `aria-live` region for app announcements
  (the hint pill, the save badge and the restored notice are not live regions themselves).
- **AC-5.2** It announces: the hint line when it changes (a tool, a draft, a selection, the guided
  step — not on first render); the step line on a step change in the wall view too (no hint pill
  there); the save status when it changes between known states; "Restored from this device" when
  that notice appears.
- **AC-5.3** The region is in the page, empty, from first render (so the first message is read).
- **AC-5.4** The 022 public proposal page, a separate page, is out of scope.

## R6 — Small things found on the way

Listed in `design.md` §6 with what was done; fixed only where small and safe.
