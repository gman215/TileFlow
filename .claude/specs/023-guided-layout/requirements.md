# 023 — Guided Layout · Requirements

**Status:** Complete (T0–T9) — verified 2026-12-12
**Depends on:** 010 (Start card, hint line, steps), 011 (anchors), 018 (three shells), 012/015/021/022
(sheet, order, job mode, proposal) — all merged at `4170837`.
**Gemini capability:** none. No AI route, prompt or schema changes.

## Purpose

*"How to do the layout is kinda confusing."* The walkthrough in [`findings.md`](findings.md) found
that the app never says what comes after the tile, the set-out choice is three words with no
picture, nothing tells you whether a layout is good, and the take-it-to-the-job actions are three
small buttons. This spec turns the sidebar into five steps with visible progress, explains the
set-out choice with pictures of *this* room computed by the engine, and ends with a plain-words
check whose fixes are one click.

## R1 — Five steps with visible progress

**WHEN** the app is in guided mode (the default)
**THE SYSTEM SHALL** show the panels as five steps: **1 What are you tiling?** · **2 The space** ·
**3 The tile** · **4 Where the tiles start** · **5 Check & take it to the job**.

- **AC-1.1** A progress rail at the top of the panels shows the five steps, the current one marked,
  each one a button that jumps to it. On a phone it reads compactly ("Step 2 of 5 · The space").
- **AC-1.2** Each step opens with one sentence saying what to do, then that step's controls. A
  **Next** button names the next step ("Next: The tile →"); **Back** returns. Step 5 has no Next.
- **AC-1.3** Step contents: 1 — the start choices (one room, a floor plan, walls, an example), the
  same component as the Start card; 2 — room size and shape / the floor plan / the wall run's walls;
  3 — the tile panel; 4 — the set-out picker (R3) for a floor, the existing layout panel for a wall
  run; 5 — the check (R4), the job actions (R5), then estimate, takeoff, assistant and project.
- **AC-1.4** A wall, junction or other selection still shows first, above the step, whatever the step.
- **AC-1.5** **Show all controls** switches to today's sidebar, unchanged; **Guided steps** switches
  back. The choice and the current step are remembered per browser (the app works the same when
  storage is unavailable).
- **AC-1.6** The steps are the same in the desktop sidebar, the tablet drawer and the phone sheet.
  Nested panels do not repeat a second, conflicting step number.

## R2 — The hint line, the Start card and the steps agree

- **AC-2.1** **WHEN** no tool, drawing or selection is active in guided mode **THE SYSTEM SHALL**
  show the current step in the hint line: "Step 2 of 5 · The space — type the room size or draw
  its shape", with a **Next** button. Tool, drawing and selection hints are unchanged.
- **AC-2.2** On a touch screen the step line names no keyboard keys.
- **AC-2.3** On a phone or tablet, **Next** in the hint line (and a choice on the Start card) opens
  the panels at that step.
- **AC-2.4** The Start card's choices are step 1's; its "three steps" box is replaced by the five
  steps. Picking a way to start moves to step 2.

## R3 — The set-out choice, explained with pictures

**WHEN** step 4 is shown for a floor (one room, or a room in a floor plan that is not in a pattern
group)
**THE SYSTEM SHALL** offer the set-out as picture cards of this room, each computed by the engine.

- **AC-3.1** Cards: **Least waste** · **Centred on the room** (a tile in the middle) · **Joint down
  the middle** · **Full tiles from a wall** (with a choice of wall) · **Centred on cut-out N** for up
  to two cut-outs · **Pick a spot…** (doorway, flange — starts the existing anchor tool). Each has a
  plain label and a one-line why.
- **AC-3.2** Each picture is the real layout for that choice in this room, drawn from engine output
  (full tiles, cuts, and thin cuts marked). Under it: the smallest cut and waste, in the user's
  units, and a verdict — "Smallest cut 5 ½ in — fine" or "Thin cuts (1 ¾ in) at the left wall".
- **AC-3.3** Clicking a card applies it through the existing store actions (alignment, anchor);
  the anchor part is undoable as 011 made it (alignment, as with today's segmented control, is
  not part of undo); the card matching the current settings is marked. A setting that matches no card
  (an edge anchor, a picked point) shows as a **Current** card.
- **AC-3.4** The cards are computed off the main thread, only while step 4 or 5 is shown, debounced;
  a stale answer is dropped. While computing, the cards show their labels and "working out…".
- **AC-3.5** Today's anchor controls (centre on a feature, full tiles from a cut-out edge) and the
  optimizer weights stay available under **More set-out options**.
- **AC-3.6** In a pattern group the step says the group shares one layout and shows the group's
  alignment control; wall runs keep their set-out in the walls step (out of scope for pictures).

## R4 — Is this layout good? A check in plain words

**WHEN** step 5 is shown for a floor
**THE SYSTEM SHALL** summarise the layout on screen in plain words, every figure from the engine.

- **AC-4.1** Rows: **Waste** (percent, and whether it is usual), **Smallest cut** (a length, and
  where), **Thin cuts** (a cut narrower than a third of the tile side it was cut from — the brief's
  sliver fraction, measured as a length — with how many and where: "left wall", "around cut-out 1"), **Looks centred** (for a room whose cuts
  meet walls square: the cut at each pair of opposite walls, and whether they match).
- **AC-4.2** A row with a problem offers one fix, one click, only when the engine shows it is
  better: another set-out from R3, or turning the tile, with its result ("Joint down the middle:
  smallest cut 5 in, waste 8 %"). No better option → a sentence on where to hide the cuts, no button.
- **AC-4.3** A headline sums it up: "Good to go" or "Worth a look: thin cuts at the left wall".
- **AC-4.4** The check's sliver rule and the brief's (004) share one fraction, defined once in the
  geometry package; the brief's behaviour is unchanged. (The brief applies it to the smallest
  piece's area, the check to cut lengths; they agree on straight cuts.)

## R5 — Take it to the job

- **AC-5.1** Step 5 lists what to take to the job, each with what it is for: **Print the set-out
  sheet** (start lines, cut list, order), **Job mode** (tick cuts off at the saw, on a phone),
  **Customer proposal** (options and prices for the client). They open the existing sheet, job
  mode and proposal.
- **AC-5.2** The stats card keeps its buttons; nothing is removed.

## R6 — Nothing regresses

- **AC-6.1** "Show all controls" renders today's sidebar; every existing test passes; keyboard
  shortcuts (V R W D C E F A [ ? Ctrl+Z…) keep working; no new single-key shortcut.
- **AC-6.2** `AlignmentMode` values, anchor kinds and `anchorLabel` text (used by the brief and the
  assistant snapshot, 011 AC-3.8) are unchanged; saved projects load unchanged.
- **AC-6.3** No new client dependency. Edits to `TileCanvas.tsx` and the canvas toolbar stay
  minimal (024 works there).

## Out of scope

- Refitting the view after a size change (finding 9, TileCanvas) and the tile-turn notice
  (finding 10) — recorded for the backlog.
- Picture previews for wall runs and for pattern groups.
- A guided tour with coach marks over the canvas.
