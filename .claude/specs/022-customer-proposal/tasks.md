# 022 — Customer Proposal · Tasks

Pure modules first (tested), then the server and data, then the UI, then the public page.
`npm test` runs every workspace (geometry vitest, client vitest, server node:test).

- [x] **T0 — Branch and spec.** `feat/022-customer-proposal` from local `main` (639ac8d);
      requirements, design, tasks.
      *Verify:* `git rev-parse --abbrev-ref HEAD` prints `feat/022-customer-proposal`; `npm test`
      baseline.
      *Verified 2026-12-12: branch `feat/022-customer-proposal` at 639ac8d; baseline `npm test` =
      442 geometry + 52 client + 27 server = 521 passing.*

### Pure modules

- [x] **T1 — Arithmetic.** `client/src/components/Proposal/types.ts`, `math.ts`,
      `client/tests/proposal-math.test.ts`.
      *Verify:* tile per tile / per area / per box, box price without a box size → not costed,
      labour per area, fixed and per-area extras, optional off / on, tax and deposit rounding in
      integer cents (0.1 + 0.2 style cases), m² and ft², a missing price leaves the line out of the
      sum. `npm test`. (AC-2.1–2.3, AC-2.6)
      *Verified 2026-12-12: 14 tests in `proposal-math.test.ts` pass — 0.1 + 0.2 → 30 ¢, 1.005 → 101 ¢,
      2.5 × 3.33 = 8.33 (rounded once), 8.25 % of 10.00 = 0.83, 50 % of 1.99 = 1.00; per tile 40 × 4.50,
      per area 40 × 0.18 m² = 7.2 m² and 77.5 ft², hexagon face area, per box 5 boxes, per box without a
      box size and no price are gaps (null, counted, out of the sum); a checkerboard's two orders summed;
      two surfaces grouped, extras fixed / per area / optional off / on; ticking an optional item moves
      the total by exactly its amount. `npm test` 442 + 66 + 27; client `tsc --noEmit` clean.*
- [x] **T2 — Capture and snapshot.** `capture.ts` + `client/tests/proposal-capture.test.ts`.
      *Verify:* single room and plan rooms and runs give surfaces with the engine's counts, order
      equal to `layoutOrder(layout, bufferOf(...))`, boxes equal to `boxesForOrders`, checkerboard
      per colour; unfinished rooms skipped and counted; `geometrySig` changes with an area and not
      with a tile; `fingerprint` changes with a price and not with a picture; `buildSnapshot` drops
      `bufferPct` and installer-only fields and letters options A/B/C. `npm test`. (AC-1.2, 1.5, 3.3)
      *Verified 2026-12-12: 8 tests in `proposal-capture.test.ts` pass — single room: 42 placed, order =
      `layoutOrder(…, 10)`, boxes = `boxesForOrders(…, 8)`, default look; a 25 % override used; plan:
      herringbone room at 015's 15 %, the open room skipped and counted, a checkerboard run ordered
      [55, 55] with both colours; nothing tiled → no surfaces; signature equal for a new pattern, different
      for a new area; fingerprint stable for pictures / capture time, changed by labour, tax or geometry;
      canonical JSON key-order independent; snapshot letters A/B, Recommended on A, no `bufferPct`,
      passes `SnapshotSchema`. `npm test` 442 + 74 + 27; client `tsc` clean.*

### Server and data

- [x] **T3 — Schema and validation.** `server/prisma/schema.prisma` (`Proposal`, `Project.proposal`),
      `server/src/proposalSchemas.ts` (draft, snapshot, accept, changes; `validation.ts` adds the
      `proposal` field), `server/src/app.ts` split from `index.ts`, `server/test/proposal.test.ts`.
      *Verify:* server tests — good draft / snapshot pass; oversize picture, bad data URL, 4 options,
      unknown field, 3 MB+ snapshot, bad accept / changes bodies refused. `npm run db:generate`,
      server `tsc`. (AC-2.4, AC-6.1)
      *Verified 2026-12-12: 14 new server tests pass — one fixture draft and snapshot accepted by the
      server schemas **and** the client's (`client/src/components/Proposal/types.ts`); a project
      saves a draft, null clears it; refused: a 4th option, a 400 KB+ picture, `javascript:` and SVG
      data URLs, an unknown field, tax 31 %, a negative price, a non-product price key, a bad date,
      31 extras; a snapshot with a buffer %, B before A, two recommended, no options, or 3.5 MB of
      pictures each under its own cap ("too large"); accept needs `accept: true`, a 1–120 char name
      (trimmed), an id-shaped option and no extra fields; changes 1–2000 chars. `prisma generate`
      and server `tsc --noEmit` clean; `npm test` server 41.*
- [x] **T4 — Routes.** `server/src/routes/proposals.ts`, `server/src/rateLimit.ts`,
      `server/src/proposalCore.ts` (token, canonical hash, projection), tests.
      *Verify:* unit tests for token format / entropy, canonical hash key-order independence,
      projection whitelist, limiter window. DB round trip on a disposable Postgres (`db push`):
      share → v1 token 32 chars; GET public → `viewed`, `noindex` header, no `projectId`; reshare
      → v2, v1 shows `latest`; accept v1 → 409; accept v2 → recorded with hash; accept again → 409;
      changes after accept → 409; bad token → 404; 11th accept POST from one IP → 429; 9 KB body →
      413; the server log holds no token. (AC-4.1–4.5, AC-5.1–5.3, AC-6.1–6.3)
      *Verified 2026-12-12: 5 new unit tests (`proposal-core.test.ts`) — 2000 tokens all 32 chars, 24
      bytes, distinct, bad shapes refused; hash equal under reversed key order, 64 hex; the public view
      has exactly 7 keys and no project id, row id or token, `latest` only for a newer version; choices
      are the snapshot's options and optional extras only; limiter 3/window then 60 s, 30 s, per key,
      resets. Round trip (`agent022/roundtrip.mts`) against Postgres 16 on :5449 after `prisma db push`,
      API on :3049 — 27 / 27 PASS: share v1 201 + 32-char token + `/p/` url; public GET → `viewed`,
      `X-Robots-Tag: noindex`, `no-store`, no project / row id; installer list without snapshot;
      changes on v1; reshare → v2 new token, v1 `latest` → v2; accept v1 409 `superseded` with the
      link; unknown option / optional item 400; accept v2 recorded, `acceptedHash` = `snapshotHash`,
      optional `["e1"]`; read-one 404 under another project; accept again and changes after accept
      409; unknown and malformed token 404; 9 KB answer 413 (was a 500 before the error handler
      learnt body-parser statuses); missing project 404; invalid snapshot 400; `Project.proposal`
      PUT and read back; 11th write from one IP 429; deleting the project removes its links. Both
      tokens appear 0 times in the API log. Server `tsc` clean; `npm test` server 46.*
- [x] **T5 — Draft store and persistence.** `client/src/store/proposalStore.ts`,
      `client/src/api/client.ts` (`proposal`), `hooks/useProjectActions.ts` (save / load),
      `components/Proposal/business.ts`.
      *Verify:* client unit test of `parseDraft` (garbage dropped, caps kept); browser + Postgres:
      edit a price, Save, reload, Load → the price and options are back; a pre-022 project loads with
      an empty proposal. (AC-2.4, AC-3.1)
      *Verified 2026-12-12: 6 client tests (`proposal-store.test.ts`) — null / absent → empty draft;
      wrong version, a string tax, a non-object → empty (never half-applied); a good draft round-trips
      through JSON, a dangling recommendation dropped; the store caps at 3 options, recommends the
      first, moves, removes (recommendation moves on), sets / clears tile and labour prices; an
      untouched draft saves as null; `parseBusiness` keeps well-formed fields, refuses an SVG logo,
      caps lengths. Browser (`agent022/t5.cjs`, Vite :5291 → API :3049 → Postgres :5449), 8 / 8 PASS:
      Bathroom → Create → no proposal; set tax 7.5 %, €, client, an extra → Save → the row's
      `proposal` holds them; reset → Load → back; a project created without a proposal (pre-022)
      loads empty; opening an example empties it; no page errors. Also: the Vite `/api` proxy target
      reads `TILEFLOW_API_TARGET` (default :3001), and `tileFlowStore`'s two new-project actions reset
      the proposal beside 015's order reset.*

### UI

- [x] **T6 — Proposal panel.** `ProposalButton.tsx` (one line in `App.tsx`), `ProposalPanel.tsx`,
      `picture.ts`.
      *Verify (browser):* capture A on a plan with a wall run, change the pattern, capture B; cards
      show pictures, counts equal to the stats / run cards, Recommended moves; prices cost the
      options; capture refused while computing; moving a wall marks options stale; "Add lines from
      the cost estimate" without a key is disabled with a reason. (AC-1.1–1.6, AC-2.1–2.6)
      *Verified 2026-12-12 (`agent022/t6.cjs`, headless Chromium with SwiftShader WebGL, Vite :5291),
      17 / 17 PASS on the Shower example (a floor + a 3-wall run): the panel opens; capture A says
      "Captured 1 floor and 1 wall run."; A has an 80 KB JPEG floor picture and one 3D wall picture;
      tiles placed 599 = the store's floor 522 + run 77; A recommended by default; the run's pattern
      changed to herringbone and B captured, named "Herringbone, 24 in × 12 in", placed = the engine's
      count then; Recommended moves to B (A loses it); prices: A's two products at 4.50 / tile and 2 /
      ft², labour 40, tax 8.25 % → $3,241.31, equal to the same sum done by hand in the test from the
      captured orders and areas; B unpriced shows "No tile price" gaps, not $0; "Add lines from the
      cost estimate" disabled with no estimate (no key here); an item added; widening the floor marks
      both options stale; capture disabled with "Wait for the layout to finish computing."; no page
      errors. `build:client`: the panel is its own 35 KB chunk; `npm test` 442 + 80 + 46.
      The estimate panel now hands its costed non-tile lines to the proposal store (AC-2.5); with a
      key that path is unit-free and untested live here — no Gemini key in this environment.*
- [x] **T7 — Customer view and PDF.** `ProposalDocument.tsx`, preview step in the panel.
      *Verify (browser):* preview at 390 px and 1280 px shows every AC-3.2 block and none of AC-3.3
      (no start-line letters, cut letters, buffer %); ticking an optional item changes the total by
      its amount; print emulation hides chrome and shows every option's lines; PDF written via
      `page.pdf`. (AC-3.1–3.5)
      *Verified 2026-12-12 (`agent022/t7.cjs` + `setup.cjs`, everything entered through the UI on the
      Shower example: two options, prices, tax 8.25 %, deposit 30 %, an included and an optional
      item, client, valid-until, lists, a timeline step, business name / phone / email and an
      800 × 400 PNG logo), 35 / 35 PASS: the logo stored as a 1.3 KB JPEG at 256 × 128; estimate lines
      handed over by the estimate panel come in as items marked "from the estimate"; the preview shows
      business name, contact, logo, client name and address, valid-until, "2 options", Recommended,
      tiles to buy, the optional item, tax, deposit, included / not included / allowances, timeline,
      the colours-are-a-guide note, floor and 3D pictures; its text has no buffer %, start line, cut
      list / letter, sliver / smallest cut or set-out wording; choosing B shows B's lines; ticking the
      $600 item moves A from $652.66 to $1,302.16 (Δ 649.50 = 600 + 8.25 % tax) and the card follows;
      at 390 px (Phone) the cards stack in one column; print emulation hides the app, the step bar and
      the Print button, shows every option's line items and no tick boxes; `page.pdf` wrote a 249 KB
      A4 PDF; no page errors. After the run the first capture also sets the area unit from the app's
      system (ft² in imperial). `npm test` 442 + 80 + 46.*
- [x] **T8 — Share link and public page.** `api/proposals.ts`, `PublicProposal.tsx`, `main.tsx`
      route switch, `vercel.json`, `vite.config.ts` proxy target.
      *Verify (browser + Postgres):* share from the preview → link; open `/p/<token>` in a fresh
      context at 390 px: single column, sticky total, `noindex` meta, no planner chunk requested;
      reshare → old link shows the updated banner with a working link. (AC-4.1–4.5, AC-7.1)
      *Verified 2026-12-12 (`agent022/t8.cjs`, Vite :5291 → API :3049 → Postgres :5449), 20 / 20 PASS:
      Share disabled "Save the project first" until Create; Share → a `/p/` link with a 32-char token;
      opened in a fresh 390 × 844 touch context: `<meta name="robots" content="noindex, nofollow">`,
      business and both options shown, one column, no sideways scroll (scrollWidth 390), a sticky
      total bar that stays at the bottom while scrolling, **no request for App, the store, the worker,
      Konva or three**, and the only API call is its own `/api/proposals/<token>`; tax changed and
      shared again → version 2, new link; the old link shows "This proposal has been updated" with no
      accept form and its link opens v2; `/p/not-a-token` says "not valid" without a request; an
      unknown 32-char token says "not valid"; the app's Shared & status lists v1 and v2 as Viewed; the
      API log holds neither token; no page errors on either side. Production build: the public route
      loads `index` + `PublicProposal` (7.9 KB) + `ProposalDocument` (16.8 KB) + the engine's
      `measurements` chunk — none contains Konva, three, zustand or a Worker; the planner is the lazy
      `App` chunk. `vercel.json` rewrites `/p/:token` to `/index.html` with `X-Robots-Tag: noindex`,
      `Referrer-Policy: no-referrer`, `no-store` (config only — not deployable from here).
      `npm test`, `typecheck:api`, `build:client` clean.*
      *Re-verified after a review (`agent022/t11.cjs`, 7 / 7 PASS; t7, t8, t9 re-run, all PASS):
      Share now saves the draft with the project first (a failed save stops the share) and builds the
      snapshot at the click with today's date and the business as it is then; the preview follows a
      business edit (held in the panel, not re-read from storage only on mount). Project created
      early, proposal built without Save, shared, accepted; reload + Load → options and prices back,
      Shared & status shows Accepted and **no** "earlier version". That run found a real fault: a
      12 in tile (304.79999999999995 mm) comes back from jsonb as 304.8, which changed the
      fingerprint; `fingerprint` now rounds numbers to 12 significant digits (unit test added —
      client 81).*
- [x] **T9 — Accept, request changes, installer status.** Public form; status list in the panel.
      *Verify (browser + Postgres):* request changes → panel shows "changes requested" with the
      text; accept option B with a name → record on the page labelled not a legal e-signature;
      panel shows accepted B, name, time, total; edit a price → "for an earlier version (v2)".
      (AC-5.1–5.4)
      *Verified 2026-12-12 (`agent022/t9.cjs`, client page at 390 px with touch, API restarted so the
      limiter starts empty), 16 / 16 PASS: Request changes → "You asked for changes … darker grout";
      the app's Shared & status → v1 "Changes requested" with the text; Accept disabled with no name,
      and with a name but no tick; B tapped, the $600 optional ticked, "Accept option B" → the record
      "Option B — Herringbone … — $7,927.52 by Sam Client on …", "an acceptance record, not a legal
      e-signature", ref. = the snapshot hash; options and ticks locked; the record survives a reload;
      the installer sees "Accepted option B … by Sam Client … total $7,927.52 · with 1 optional item"
      (the same total, recomputed from the stored snapshot); no "earlier version" flag until option A's
      labour goes 40 → 41 → "Accepted for an earlier version (v1)"; back to 40 clears it; widening the
      floor raises it again; no page errors on either side. Server-side refusals (accept twice,
      changes after accept, superseded) are T4's round trip.*

### Close-out

- [x] **T10 — Review gate.** README (feature, endpoints, `db:push`), ROADMAP row.
      *Verify:* every AC traced; `npm test`, `npm run typecheck:api`, `npm run build:client`, server
      `tsc`; key grep empty; planner and proposal with no Gemini key; share and accept on slow 3G —
      no wedged buttons.
      *Verified 2026-12-12: README (Customer Proposal feature, six endpoints, limits, the `Proposal`
      model, a **run `npm run db:push`** note, deployment note on share links needing the Express API)
      and the ROADMAP row. Every AC traced to a ticked task above; AC-2.5 with a live estimate is the
      one path not run end to end (no Gemini key here — the hand-over was driven through the store).
      `npm test` 442 + 81 + 46 = 569; `typecheck:api` exit 0; server `tsc --noEmit` clean;
      `build:client` clean; the key grep prints nothing (exit 1). No key: `/api/ai/health` reports
      `configured: false` and every browser run (T5–T10) was without one. `agent022/t10.cjs`: offline
      share → "Could not reach the server", button usable again; slow 3G (2 s latency, 400 kbps)
      share shows "Sharing…" disabled and completes in 6.5 s (share timeout 120 s, others 20 s); the
      client page from the production build (`vite preview`) loads on slow 3G in 13.9 s (491 KB with
      the pictures), accept shows "Sending…" and completes; offline request-changes → a plain message,
      button usable again; no page errors (the only console line is the browser's own
      `ERR_INTERNET_DISCONNECTED` for the offline fetch). `agent022/t10b.cjs` with WebGL disabled:
      capture keeps the plan picture only and says "No 3D picture: this browser has no WebGL";
      recapture keeps the name, move left and delete work.*
