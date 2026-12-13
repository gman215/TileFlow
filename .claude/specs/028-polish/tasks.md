# 028 — Polish · Tasks

Browser checks: headless Chromium (Playwright) against `vite --port 5351`, API on :3058 with a
disposable Postgres on :5478. Phone 390 × 844 and 360 × 780 (touch), tablet 820 × 1180 (touch),
desktop 1280 × 800. Scripts and shots in the agent scratchpad; key shots copied to `shots/`.

- [x] **T0 — Branch, baseline, before.** `feat/028-polish` from `7d28fe0`; `npm test` baseline;
      before shots of R1–R3; list payload measured.
      *Verify:* `git branch --show-current`; shots show the tip under the sheet, the 20 × 14 room
      cropped, a step-4 3D click doing nothing.
      *Verified 2026-12-13: branch `feat/028-polish` at 7d28fe0. `npm test` 473 geometry + 119
      client + 46 server = 638. iPhone UA 390 × 844, Bathroom from the Start card: tip box
      y 691–763, sheet top 559, element at the tip's centre `guided-panels`
      (`shots/before-1-example.png`). Desktop 10 × 8 → 20 × 14 ft typed: zoom stays 19.3 %, room
      runs off right and bottom (`shots/before-2b-typed.png`). Shower, guided step 4, 3D click on a
      tile: no row marked, nothing happens (`shots/before-3-desktop-click.png`). `GET /api/projects`
      with 4 projects × 2 photos: 179 057 bytes.*

- [x] **T1 — Light projects list (R4).** Server `?view=summary` with `PROJECT_SUMMARY_SELECT`;
      client `listProjectSummaries` + `ProjectSummaryDTO`; `handleLoad` gets by id.
      *Verify:* server test pins the select (no Json column); curl sizes with 4 projects × 2 photos
      before/after; default list byte-identical in shape; Load in the browser opens the latest
      project with its looks; `npm test`, server + client `tsc`.
      *Verified 2026-12-13: 4 projects × 2 photos (~88 KB each as base64): `GET /api/projects`
      179 057 B (unchanged — old clients); `?view=summary` **941 B**. Load in the browser (desktop,
      all controls): `GET /api/projects?view=summary` 941 B then `GET /api/projects/<id>` 44 776 B
      — 45.7 KB against 179 KB, and the list part no longer grows with photos; "Loaded: Job 4",
      both photos back in the looks, no console errors. Server test `project-list.test.ts` pins the
      select; `load-project.test.ts` now serves summaries + by-id (11 pass, one new: never calls
      the full list). Server and client `tsc` clean.*

- [x] **T2 — One live region (R5).** `Announcer`, `announce`; HintBar, SaveBadge, RestoredNotice.
      *Verify:* in the browser `[role=status],[aria-live]` count is 1 (outside the keypad's own
      field echo); stepping Next puts the step line in it; Save puts the status in it.
      *Verified 2026-12-13, desktop and phone 390 × 844: `[role=status],[aria-live]` → only
      `announcer` (polite), empty at load; hint Next → "Step 3 of 5 · The tile — pick a tile size
      and pattern"; a change then Create → badge local → synced, region says "Synced"; still one
      region after. No console errors. Re-run after the hint change: desktop D → "Click each
      corner · type a length…", Esc → the step line; phone reload with a device copy → "Restored
      from this device". The keypad's `aria-live` field echo (026's file) exists only
      while the keypad is open and is left alone. SaveBadge's `aria-label` (not allowed on a plain
      span) became an `sr-only` long text in the compact badge.*

- [x] **T3 — Install tip and restored notice above the sheet (R1).** `sheetStore`, BottomSheet
      publishes, `useAboveSheet`.
      *Verify:* iPhone UA 390 × 844 and 360 × 780: after an example the tip's box ends above the
      sheet's top and `elementFromPoint` at its centre is the tip; × dismisses; at the top stop it
      hides and returns at the middle stop; tablet and desktop unchanged.
      *Verified 2026-12-13, iPhone UA: 390 × 844 after *Bathroom* the sheet is at stop 1 (top 559),
      tip 475–547 and on top at its centre (`shots/after-1-phone-example.png`); top stop → tip
      absent; back to stop 1 → back; sheet closed → bottom-3 again; × dismisses. 360 × 780 the same
      (sheet top 514, tip 430–502). Restored notice with the tip: closed 607–663 over 691–763; sheet
      open 391–447 over the tip 475–547, no overlap (`shots/after-1-phone-restored.png`). Tablet
      (iPad UA) after *Bathroom* the drawer is open: the tip is right of it and on top
      (`shots/after-1-tablet.png`); restored notice beside it, one line. Desktop unchanged. No
      console errors.*

- [x] **T4 — Refit on extents change (R2).**
      *Verify:* desktop: 10 × 8 → 20 × 14 ft typed refits (whole room in view); edge drag does not
      refit during or after; wheel-zoom then type → no refit, type again → refit; phone keypad entry
      refits; plan example refits; no console errors.
      *Verified 2026-12-13, desktop all controls: 10 × 8 → 20 × 14 ft typed, 19.3 % → 11 %, whole
      room above the stats card (`shots/after-2b-typed.png`); right-edge drag 6096 → 5551 mm, zoom
      11 % during and after; wheel to 11.9 % then 12 × 10 typed → stays 11.9 %; 1.2 s later
      30 × 10 → 9.7 % (refit); *Small apartment* plan → 8.6 % (viewEpoch rule). Phone 390 × 844,
      keypad entry in W → scale 0.10 → 0.18 (refit, `shots/after-2f-phone.png`). No console
      errors. Typed sizes are not in undo history (Undo greyed), so no undo case — design §6.*

- [x] **T5 — 3D tile click on every step (R3).**
      *Verify:* shower example, guided step 4: desktop click shows the card, **Show Wall n** goes
      to step 2 and marks the row; step 2 click marks the row directly (no card); phone tap shows
      tip + card, button opens the sheet with the row marked; tablet the drawer; all-controls mode
      unchanged.
      *Verified 2026-12-13 (SwiftShader WebGL), shower example: guided step 4 — desktop click,
      phone tap and tablet tap each show the card ("O — 22 1/16 × 12 in, straight · 1 piece ·
      Wall 2", **Show Wall 2 in the panel ›**), step unchanged; the button → step 2, sidebar /
      sheet (stop 1) / drawer open, row `panel-n` marked and visible (`shots/after-3-phone-*.png`).
      Guided step 2 and all-controls on desktop: click marks the row directly, no card. Phone in
      all-controls with the sheet closed: card; the button opens the sheet, the step stays. No
      console errors.*

- [x] **T6 — Small things (R6) and close-out.** Design §6 filled; review gate: `npm test`,
      `npm run typecheck:api`, `npm run build:client`, client and server `npx tsc --noEmit`,
      no-key run, slow-3G run, key grep empty.
      *Verified 2026-12-13: design §6 lists 4 fixed, 7 left. `npm test` 473 geometry + 120 client
      + 47 server = 640 (baseline 638 + 2 new). `typecheck:api`, client and server `tsc` clean;
      `build:client` ok (App 239.33 KB gzip, index 46.63 KB, WallRun3D 6.38 KB). Every browser run
      above had no Gemini key (`/api/ai/health` → configured false). Slow 3G (400 ms, 500 kbit/s)
      desktop and phone: app up in ~115 s, Load → summary + by-id → "Loaded: …", one live region,
      no console errors or stuck spinners. Key grep printed nothing.*
