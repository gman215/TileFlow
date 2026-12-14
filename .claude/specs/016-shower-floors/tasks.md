# 016 — Shower Floors & Movement Joints · Tasks

The engine first, with tests, then the store and save, the panel and step 1, the canvas, the
outputs, the joints overlay, 3D and the gate. Browser checks run in headless Chromium against
`vite --port 5361`: 1280 × 800 with a mouse, 820 × 1180 and 390 × 844 by touch.
Scripts are in `/tmp/claude-1000/s/232625352317/scratchpad/agent016/`.

- [x] **T0: Branch, baseline, spec.** `feat/016-shower-floors` from `603570a`.
      *Verify:* `git branch --show-current`; `npm test` baseline; requirements, design, tasks written.
      *Verified 2026-12-13: branch `feat/016-shower-floors` at 603570a. `npm test` gives 508 geometry,
      176 client and 60 server tests, all passing. EJ171 spacing and the IRC slope range were confirmed
      against the secondary sources linked in design.md.*

- [x] **T1: Slope engine.** Types (`ShowerFloor`, `Room.shower?`), `shower/rules.ts`,
      `shower/slope.ts` (`showerSlope`: facets, `heightAt`, rises, volume, flags), exported.
      *Verify:* tests. 60 × 36 centre: H ⅝ in, facet slopes ¼ and 5/12 in/ft, the diagonal agrees,
      volume = A·2H/3 + bed. Off-centre: the farthest wall is at s. Linear against a wall: one plane,
      H = s·60 in. Linear across: two planes. Flags: steep, rise, curb-low, curbless, outside,
      not-star (an L with the drain in the leg), holes. `npm test`. (AC-2.1–2.5)
      *Verified 2026-12-13: all 13 tests in `shower-slope.test.ts` pass. For 60 × 36 with a centre drain,
      H is 0.625 in, the short walls fall ¼ in/ft and the long walls 5/12 in/ft. The four lines from the
      drain to the corners give z = H·t on both sides. The mortar is A·2H/3 + ¾ in bed, and the curb
      top is 4⅝ in above the drain. With the drain at x = 20 in, H = 40/48 in and the near wall falls
      ½ in/ft. A drain 6 in from the left wall is steep on that wall. The flags tested are rise
      (120 × 120, 1 in limit), curb-low, curbless, outside and holes. An L with the drain in a leg is
      not-star, and with the drain in the corner square it gives 6 lines. A linear drain against a
      wall is one plane with H = 60/48 in and volume A·H/2 + bed. Across the floor it is two planes.
      A curb along the slope takes its lowest point. A bad wall index is flagged. `tsc` is clean.*

- [x] **T2: Envelope suitability and split.** `shower/envelope.ts`: `foldStep`, `tileSuitability`,
      `splitShowerLayout`.
      *Verify:* tests. 2 × 2 mosaic, 4 × 4 cut, 12 × 24 large format on 60 × 36. The split pieces sum
      to the tile minus the drain, no piece crosses a line, mosaics only lose the grate, the counts
      are unchanged, and the cut list on the split layout has angled pieces. (AC-3.1, 3.2, 3.4)
      *Verified 2026-12-13: all 6 tests in `shower-envelope.test.ts` pass. On 60 × 36, 2 × 2 is a mosaic,
      4 × 4 is cut (step > 1/32 in) and 12 × 24 is large format. A square shower gives a step of exactly
      s·a/2, and a linear drain is planar. With 4 × 4 tiles the split pieces add up to the layout less
      the grate, less the grout under it (the grate sits on a joint crossing). No piece crosses a line,
      the full and cut counts are unchanged, and the cut list gains angled pieces. A 2 × 2 mosaic is
      only cut round the grate. A grate centred on a 12 × 12 tile cuts that tile in two, each half
      notched. Geometry suite and `tsc` are clean.*
      *Follow-up 2026-12-13: the advice used to name a fixed 2 × 2 mosaic, but 2 × 2 is itself cut at
      ½ in/ft. `maxFollowing` (4·limit ÷ (|Δg|·k), worst line and orientation) now gives the largest
      tile that follows the slope, and the words name the largest common mosaic under it (3, 2, 1.5,
      1 in; 75, 50, 25 mm), or only the linear drain when none fits. Tested at ¼, ⅜ and ½ in/ft and with
      an off-centre drain: just under the size is a mosaic, 5 % over is cut. At ½ in/ft, 2 × 2 is cut
      and the advice is 1 × 1. A curb on a wall the outline no longer has is flagged `bad-wall`.*

- [x] **T3: Movement-joint engine.** `shower/joints.ts`: `EJ171`, `movementJoints`.
      *Verify:* tests. 30 × 12 ft interior 2 × 1 bays; wet 3; grid lines snap to grout; a ½ bond is
      through tiles across its stagger; an L outline clips the lines; perimeter length. (AC-4.1–4.4)
      *Verified 2026-12-13: all 6 tests in `shower-joints.test.ts` pass. A 30 × 12 ft interior floor
      gives 2 × 1 bays with one 12 ft line at 15 ft and an 84 ft perimeter. Wet gives 3 bays. A
      60 × 36 in shower has no field joints. On a 30 × 30 ft grid every line sits where no tile
      straddles it. In a ½ bond the lines across the stagger run through tiles. An L clips the 20 ft
      line to the 10 ft arm. `tsc` is clean.*

- [x] **T4: Store, save, server.** `setShower`, `moveDrain`, `makeShowerFloor` (one undo step each).
      The room setters keep `shower`. Payload `room.shower`, `applyProject` restores it. Zod
      `RoomSchema.shower`, Prisma `Room.shower Json?` (**needs db:push**), route null → DbNull.
      *Verify:* client tests (store: undo, keep on resize; payload round trip; old project loads);
      server tests (accepts / refuses / pre-016 payload). Client and server `tsc`. (AC-1.1, 1.3, 1.6)
      *Verified 2026-12-13: all 5 tests in `client/tests/shower-store.test.ts` pass. Shower floor gives
      60 × 36 in, a drain on a joint, the anchor and Centre a joint, and one undo step. Moving the
      drain moves the anchor in one step, and a free grate drops it. A resize keeps the shower, and so
      does the outline: dragging a corner 10 in left shifts the drain to x = 40 in. Reset to rectangle
      keeps it and null removes it. The payload round-trips through `applyProject`, and a pre-016 room
      loads flat. `validShower` refuses a bad slope, drain or type. 7 new server tests: accepts centre,
      linear and null; a pre-016 payload; refuses five bad showers. Client 181, server 67, both
      `tsc` clean. Prisma `Room.shower Json?` was added, so this **needs db:push**.*

- [x] **T5: Panel and step 1.** `ShowerFloorPanel` (drain, set-out, slope, curb, rise limit, figures,
      flags, suitability, joints toggle). Words in `utils/shower.ts` (tested). Step 1 "Shower floor"
      choice. The panel in guided step 2 and All controls.
      *Verify:* client tests for the words. Browser at 1280 / 820 / 390: pick Shower floor → step 2
      shows the panel with ⅝ in rise; change slope / drain / curb; targets ≥ 48 px on touch.
      Screenshots. (AC-1.1–1.5, 5.2, 5.7)
      *Verified 2026-12-13: all 4 tests in `shower-words.test.ts` pass (client 185). In the browser
      (`t5.cjs`) at 1280, 820 and 390, the Shower floor choice opens step 2 with the shower panel under
      the room size, reading "Rise at the walls 5/8 in". At 1280: slope ½ gives 1 1/4 in. A linear drain
      on the left wall gives 2 1/2 in and the rise flag. Curbless gives the recess note, and Ctrl+Z
      brings the curb back. The 12 × 12 tile reads "Too big to bend over the slope lines (3/16 in
      proud)". On touch every control in the panel is ≥ 48 px: the shower's own size fields are 48 px
      tall, and the existing RoomPanel fields, at 34 px, are unchanged. No console errors.
      Screenshots are in `shots/t5-*`.*
      *Follow-up 2026-12-13: the grate set-out could go stale after a step-4 card or a step-5 fix.
      `effectiveSetOut(room, alignment)` now reads tile or joint only while the anchor is on the drain
      with that alignment, and free otherwise. The panel highlights it, and `moveDrain` keeps it, so it
      never forces the old card back. There is a store test for this. In the browser (`t10.cjs`),
      Least waste makes the grate read Free.*

- [x] **T6: Canvas.** `ShowerLayer`: drain (draggable, snaps), envelope lines, slope arrows, rises,
      curb. `MovementJointLayer`.
      *Verify:* browser screenshots of a centre and a linear drain, and joints on a 30 × 12 ft floor;
      dragging the drain moves it and undo puts it back. (AC-1.2, 5.1)
      *Verified 2026-12-13 (`t6.cjs`, 1280): on a 60 × 36 in shower with a centre drain the canvas shows
      the grate, four dashed envelope lines to the corners, a downhill arrow per plane, "↑ 13/16 in" at
      each wall and the curb in violet on the bottom wall. Dragging the drain 120 px moved it to
      1 ft 8 13/16 in, and the anchor and Centre a joint followed. Ctrl+Z put it back at 2 ft 6 in. A
      linear drain draws the channel on the left wall with one arrow toward it. On a flat 30 × 12 ft
      floor the joints overlay draws the perimeter and one field line at 15 ft on a grout line, with
      the note "2 × 1 bays … 96 ft of joint in all". No console errors. Screenshots are in
      `shots/t6-*`.*

- [x] **T7: Cut list, sheet, Job mode, order, check, proposal.** `useCutList` on the split layout
      with the fold and drain counts. A shower block on the set-out sheet. Shower check rows in step 5.
      An order "Shower" line. Fill sets the drain to 1.
      *Verify:* browser: 60 × 36 with a 4 × 4 tile lists angled cuts along the lines; 2 × 2 does not.
      The sheet shows the block and the lines. Step 5 rows. The proposal fill has drain 1. Client
      tests. (AC-3.3, 5.3–5.5)
      *Verified 2026-12-13 (`t7.cjs`, 1280): 60 × 36 in with a 4 × 4 tile. The cut list has 12 sizes
      (A 4 × 4 Angled ×28 … L), 128 pieces from 84 tiles. Its footer says "Shower: 44 tiles cut along
      the slope lines, 4 round the drain" and that a split tile is still one tile to buy. The stats card
      is unchanged (Full 112, Cut 48, Order 176). A 2 × 2 tile gives only "4 round the drain". Step 5
      shows "Floor rises 5/8 in … 1/4 to 7/16 in per ft", "Curb top 4 5/8 in", "Shower cuts: 44 …" and
      "Also order: 1 centre drain · 3 × 60 lb deck mud". The set-out sheet draws the split tiles with
      letters, the blue envelope lines, the grate and the violet curb, plus a Shower floor block
      (drain from two walls, slope, curb, mortar, also order, tile). Job mode lists the same letters.
      Client tests: fill adds one drain line (qty 1, $85) and not twice; the order text. Client 187,
      `tsc` clean. Screenshots are in `shots/t7-*`.*
      *Follow-up 2026-12-13: the sheet's cut list now says it includes the slope-line and drain cuts
      and that the order is unchanged (`t10.cjs`).*

- [x] **T8: 3D.** `floorTiles(..., heightAt)`; Floor3D passes the shower's slope.
      *Verify:* engine test (the vertex heights equal `heightAt`; no height = unchanged). Browser
      WebGL screenshot of the sloped floor. (AC-5.6)
      *Verified 2026-12-13: all 3 tests in `shower-3d.test.ts` pass. Every face vertex sits at the
      thickness plus `heightAt` (float32), the top is at the thickness plus ⅝ in, and the split pieces
      are planar. Without a slope the floor is flat as before, and the grout follows the planes. In
      the browser (`t8.cjs`, SwiftShader WebGL) 60 × 36 in with 4 × 4 tiles shows the tiles cut along
      the diagonals, the drain opening and the walls. The ⅝ in rise over 30 in is true to scale, so it
      is barely visible, and it is not exaggerated. No console errors. Screenshot:
      `shots/t8-3d.png`.*

- [x] **T9: Gate.** `npm test`, `typecheck:api`, `build:client`, client and server `tsc`, no-key
      run, slow-3G on a production build, key grep; ROADMAP row.
      *Verify:* every command clean; screenshots in `shots/`.
      *Verified 2026-12-13. `npm test` gives 536 geometry (508 + 28), 187 client (176 + 11) and 67
      server (60 + 7) tests, all passing. `npm run typecheck:api`, client and server `tsc --noEmit`
      and `npm run build:client` are clean. The key grep prints nothing.
      No key: the dev server ran with no `GEMINI_API_KEY` in the environment. The sketch panel reads
      "AI features are not configured on this deployment" and the shower flow is unaffected.
      Slow 3G (400 ms, 500 kbit/s) on `vite preview` of the production build, at 1280 and at 390
      touch: the app loads, Shower floor gives 5/8 in, step 5 shows the shower rows and nothing spins.
      The only console error is the 500 from `/api/ai/health`, since preview has no API.
      The drain handle is 48 px on a phone (`t9b.cjs`) and 51 px on a tablet. The ROADMAP row is
      updated. Screenshots: `shots/t9-*`.*
      *Re-run after the follow-ups: 541 geometry, 188 client and 67 server tests. `typecheck:api`,
      client and server `tsc` and the build are clean, and the key grep prints nothing. t5, t7 and t10
      all pass.*
