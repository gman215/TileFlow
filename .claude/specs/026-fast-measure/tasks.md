# 026 — Fast Measure · Tasks

Engine first (tested), then the parser, the route, the confirm screen, entry points, the walk,
the close-out. Browser checks: headless Chromium at 1280 × 800 mouse and 390 × 844 touch, against
`vite --port 5331`; AI responses stubbed with `page.route` fixtures unless a key is configured.

- [x] **T0 — Branch, baseline, spec.** `feat/026-fast-measure` from `7d28fe0`.
      *Verify:* `git branch --show-current`; `npm test` baseline; tap baseline for the rectangle
      and the L-shape on a phone (390 × 844 touch).
      *Verified 2026-12-13: branch `feat/026-fast-measure` at 7d28fe0; `npm test` 473 geometry +
      119 client. `/api/ai/health` on the worktree's dev server: `configured: false`. Tap baseline
      (Playwright, 390 × 844 touch, `rect.cjs` / `lbefore.cjs`): **rectangle 5 ft 3 1/2 in × 8 ft
      0 in = 10 taps** (Tile one room, tap W, 5, ft, 3, 1/2, Next, 8, ft, Done — `8 ft` is enough,
      no `0 in`); **L-shaped kitchen 12 × 10 ft with a 5 × 4 ft notch = 30 taps** (Tile one room,
      Draw shape, 7 corner taps on the canvas drawn roughly square, then the wall table: tap W1 and
      12 ft / 6 / 5 / 4 / 7 / 10 ft with Next between and Done) — plus a scroll to the wall table and
      a reasonably careful drawing; result 100.0 ft².*

- [x] **T1 — `outlineFromRuns` / `closeRuns` in the engine.** `shape/runs.ts`, exported.
      *Verify:* tests — rectangle closes; L with all six walls; L with one unknown per axis solved
      and marked inferred; 1/16 in gap absorbed, 1/2 in gap is a mismatch with both totals;
      two unknowns on an axis underdetermined; doubling back refused; a crossing walk refused by
      `validateShape`; `closeRuns` adds two walls / one wall / refuses a turn away from the start;
      anticlockwise walk accepted. `npm test`. (AC-2.3, AC-2.4, AC-4.1, AC-4.2)
      *Verified 2026-12-13: 14 tests in `shape-runs.test.ts` pass — 10 × 8 rectangle 80 ft²; the L
      from six walls 100 ft², six corners; W5/W6 unknown → 7 ft / 10 ft, marked inferred; +1/16 in
      absorbed by the last x wall (outline stays axis-aligned), +1/2 in → mismatch, totals 12 ft
      1/2 in vs 12 ft, walls [0, 2, 4]; two unknown x walls underdetermined; a negative solve
      impossible; doubling back [0, 1]; a figure-eight that closes on both axes refused by
      `validateShape` ("crosses itself"); anticlockwise L 100 ft²; collinear walls merged;
      `closeRuns` adds left + up for the L, one wall when level, refuses a turn away and an
      incomplete walk. `npm test` 487 + 119; geometry `tsc` clean.*

- [x] **T2 — Written-length parser and sketch review.** `utils/sketch.ts`.
      *Verify:* tests — `12'6"`, `12' - 6 1/2"`, `12-6`, `12′ 6″`, `8'`, `6"`, `3.6m`, `3,6 m`,
      `360 cm`, `3600`, `4.2` (assumed m), `12` imperial (assumed ft), junk → null, 200 m → null;
      `reviewSketch` flags unsure, unparsed, assumed, inferred and mismatch rows and picks
      rectangle vs outline. `npm test`. (AC-2.1–AC-2.5)
      *Verified 2026-12-13: 8 tests in `client/tests/sketch.test.ts` pass — every form listed reads
      to the hand-computed mm (also `12ft6in`, `5' 3 1/2"`, `12-6 1/2`, marks winning over a metric
      job); bare `3600` → mm, `4.2`/`4` → m, `12` → ft, each flagged assumed; `45` metric, junk,
      200 m, 2 mm, 1 in and an instruction-shaped label → null. Review: the L fixture flags the
      unsure wall, works out W5 = 7 ft (`inferred`), offers an outline; W1 edited to 12 ft 6 in →
      x mismatch flagged on W1/W3/W5 only, apply null, back to 12 ft → apply; an edit clears
      unsure/assumed; `smudge` → unparsed + inferred; two missing → both `missing`; angled → no
      apply; a 4-wall result is `rect` 12 × 10 ft. Client `tsc` clean.*

- [x] **T3 — `room-from-sketch` route.** Prompt, schema pair, DTO, demo, `ai.roomFromSketch`.
      *Verify:* tests — the composed system instruction contains the V1 prompt; the Zod mirror
      accepts a fixture and rejects 2 walls, 30 walls, a multi-line label, a bad direction;
      `DEMO_SKETCH` passes the mirror and reviews to an L that closes; the handler with no key
      returns a `config` error (no throw). `npm run typecheck:api`, `npm test`. (AC-1.1–AC-1.4)
      *Verified 2026-12-13: 7 tests in `client/tests/sketch-route.test.ts` pass — the instruction
      is `SYSTEM_COMMON_V1` + `ROOM_FROM_SKETCH_V1`; a fixture parses and `""` becomes null; 2 walls,
      30 walls, a label with a newline, `north`, a 25-character label, a 301-character note and
      confidence 2 are rejected, non-JSON is `upstream`; `isSketch: false` with no walls is valid;
      `DEMO_SKETCH` passes the mirror and the client re-check and reviews to the 100 ft² L (W2
      unsure, W5 inferred); the client re-check refuses a wrong shape; the handler with no key
      answers 503 `config` without naming the variable, and a `data:` URI body 400. The request
      schema is 002's (`RoomFromSketchIn = RoomFromImageIn`); the JSON schema asks for `""` rather
      than null for a missing label (the provider's schema subset). `typecheck:api`, client `tsc`
      clean; `npm test` 487 + 134.*

- [x] **T4 — Confirm screen.** `SketchUpload` (photo, fields, flags, closure, apply/discard).
      *Verify:* Playwright 1280 with health and the route stubbed: an L fixture with one unsure
      and one missing label shows six fields, the flags, "worked out" on the missing wall; editing
      a field to break closure disables Use these sizes and shows both totals; fixing it and
      applying gives the engine's area in the stats; Undo restores. A rectangle fixture sets
      W × H. `isSketch: false` shows the note and manual entry. Screenshots looked at.
      (AC-1.5, AC-2.1–AC-2.7)
      *Verified 2026-12-13 (`t4.cjs` 17/17 PASS, 1280 × 800, health and route stubbed, the generated
      `shots/sketch-L.png` uploaded): body sent as bare base64 JPEG; six fields, W2 "hard to read",
      W5 placeholder "7 ft 0 in" + "worked out from the other walls"; "The walls close. 6 walls ·
      100.0 ft²" while the stats still say 80.0 ft² (nothing applied); W5 = 7 ft then W1 = 12 ft
      6 in → "Walls going right total 12 ft 6 in; going left 12 ft 0 in — 0 ft 6 in out", W1/W3/W5
      flagged, Use these sizes disabled; back to 12 ft → enabled → stats 100.0 ft²; Ctrl+Z → 80.0;
      the rectangle fixture sets W 5 ft 3 1/2 in × H 8 ft 0 in; `isSketch: false` shows the
      model's note with Type the sizes instead and no fields; no page errors. Screenshots
      `shots/t4-confirm.png`, `t4-mismatch-card.png` looked at. `DimensionField` takes `mm: null`
      (empty field + placeholder); a commit that does not change a size does not count as an edit.*

- [x] **T5 — Entry points and no key.** RoomPanel button, step 2 sentence, no-key / offline
      message with Type the sizes instead.
      *Verify:* Playwright phone 390 × 844 touch and 1280: step 2 shows the button under the size
      fields; with the real (unconfigured) health it explains and "Type the sizes instead" opens
      the keypad on W (phone) / focuses W (desktop); with the network offline the same. The sketch
      flow on the phone with a generated sketch image end to end (stubbed). (AC-3.1, AC-3.2, AC-5.1)
      *Verified 2026-12-13 (`t5.cjs` 15/15 PASS): phone 390 × 844 touch with the real health route
      (`configured: false`): the button sits under W × H (69 px tall), disabled, with "Reading a
      sketch needs the AI connection. AI features are not configured on this deployment. Type the
      sizes instead"; that button opens the keypad on W. Offline after load: "…You're offline — AI
      features need a connection." Desktop: Type the sizes instead focuses W; the step-2 sentence
      reads "Type the room size, or measure it from a photo of your sketch. For an L-shape walk the
      walls or draw it (D)…". Phone with the reading stubbed: upload, keypad on W2 from its field,
      no horizontal overflow (390), Use these sizes 48 px, applied → 100.0 ft². No page errors.
      Screenshot review: the 📷 in the button label drew as a box without an emoji font — removed.
      The phone sheet opens a third of the way up, so the confirm card is scrolled (or the sheet
      dragged up) to see photo and fields together.*

- [x] **T6 — Walk the walls.** `WallWalk`, keypad `actions`.
      *Verify:* Playwright phone: the L-shaped kitchen walked with Turn right / Turn left and Close
      it gives a 6-wall outline of 12 × 10 ft and 100 ft² (engine summary); a turn away from the
      start says why and changes nothing; desktop typing works with Enter and buttons. Taps
      counted. `npm test`. (AC-4.1, AC-4.2, AC-4.4)
      *Verified 2026-12-13 (`t6.cjs` 14/14 PASS): phone — Walk the walls opens the keypad on "W1 →"
      with ↰ Left / ↱ Right / Close it in place of Next / Done; 12 ft ↱ 6 ft ↱ 5 ft ↰ 4 ft Close it →
      "Room built: 6 walls · 100.0 ft²", stats 100.0 ft², wall table 12 / 6 / 5 / 4 / 7 / 10 ft,
      keypad closed. **L-shaped kitchen: 15 taps from the Start card (14 from step 2), was 30** —
      and nothing drawn by finger. 10 ft ↱ 8 ft ↰ Close it → "That turn leads away from the start —
      turn the other way, or Back a wall", area unchanged; Back, ↱, Close it → 4 walls 80.0 ft².
      Desktop: field focused on open, typing + Enter + the panel's buttons builds the same 100 ft²
      room (a bare `6` on desktop is inches, as in every imperial field). No page errors.
      Screenshots `shots/t6-phone-walk.png`, `t6-phone-built.png` looked at. Client tests 134.*

- [x] **T7 — Keypad straight away; taps after.** `StartChoices` focuses W in any shell.
      *Verify:* Playwright phone: Tile one room → keypad on W; rectangle taps counted after.
      (AC-4.3, AC-4.4)
      *Verified 2026-12-13 (`rect.cjs after`, 390 × 844 touch): Tile one room → the sheet opens at
      step 2 with the keypad already on W; **rectangle 5 ft 3 1/2 in × 8 ft 0 in = 9 taps, was 10**
      (5, ft, 3, 1/2, Next, 8, ft, Done after the Start tap); fields read "5 ft 3 1/2 in" / "8 ft 0
      in". The old selector only looked in the desktop `aside`, and on a phone the first focus lands
      while the sheet is still opening, so it now retries over a few frames until the on-screen W
      field actually has focus. `t5.cjs` 15/15 and `t6.cjs` 14/14 re-run PASS (L still 15 taps).
      The rectangle was already close to minimal — Next already moved W → H (018), `8 ft` needs no
      `0 in`, fractions are one tap — so nothing else was built for it.*

- [ ] **T8 — Live sketch read.** Only with a key configured server-side (checked via
      `/api/ai/health`, never by reading env files).
      *Verify:* the generated sketch read live returns walls whose fields match the written sizes.
      *Not verified (left unticked): `/api/ai/health` on this worktree's dev server answers
      `configured: false` — no key is configured for it, and none was added. The prompt, schema
      and confirm flow are tested with fixtures (T3–T6); the first live read is still to do.*

- [x] **T9 — Close-out / review gate.** `npm test`, `npm run typecheck:api`,
      `npm run build:client`, client and server `npx tsc --noEmit`, no-key run, slow-3G run,
      key grep prints nothing.
      *Verified 2026-12-13: `npm test` 487 geometry + 134 client + 46 server, all pass;
      `typecheck:api`, client and server `tsc --noEmit` clean; `build:client` OK, and the bundle
      holds neither the prompt text nor `GEMINI_API_KEY`; the key grep printed nothing. No key:
      the whole of T5 ran against the real unconfigured health route. Slow 3G (`t9slow.cjs`,
      400 ms / 500 kbit/s, phone): unconfigured → explained, no errors; configured (stubbed) → a
      4 s reading shows "Reading your sketch…", Cancel restores the button and the late answer
      never appears; a dropped request → "Could not reach the server…"; a 502 → "Could not read
      that sketch. Try again, or type the sizes."; no spinner left; the slow reading then arrives
      with six fields; no page errors or unhandled rejections (only the two expected failed
      resource loads). Branch `feat/026-fast-measure`, not pushed or merged.*

## Tap counts (AC-4.4) — phone 390 × 844, imperial, from the Start card

| Task | Before | After | How |
|---|---|---|---|
| 5 ft 3 1/2 in × 8 ft 0 in | 10 | **9** | keypad opens on W from Tile one room |
| L-shaped kitchen 12 × 10 ft, 5 × 4 ft notch | 30 + a careful finger drawing + a scroll | **15** | Walk the walls: 12 ft ↱ 6 ft ↱ 5 ft ↰ 4 ft Close it |
| Either, from a sketch photo | — | pick photo, check, Use these sizes | the AI reads, the engine checks, the user confirms |
