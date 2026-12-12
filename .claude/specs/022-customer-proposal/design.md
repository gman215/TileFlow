# 022 — Customer Proposal · Design

## Shape of the change

```
 engine layouts (store) ──capture()──▶ ProposalOption { surfaces[], pictures, geometrySig }
                                            │                         (components/Proposal/capture.ts)
 installer prices, extras, terms ──────────┤  useProposalStore (draft)  ── saved as Project.proposal
 business (localStorage) ──────────────────┤
                                            ▼
                         buildSnapshot(draft, business)  ─▶ ProposalSnapshot (pure data, no store)
                                            │
             ┌──────────────────────────────┼──────────────────────────────┐
             ▼                              ▼                              ▼
   Preview as client               Print / Save PDF               POST /api/projects/:id/proposals
   <ProposalDocument snapshot>     (same component, print CSS)     ─▶ Proposal row {token, hash, v}
                                                                           │
                                     /p/<token>  ◀── GET /api/proposals/:token (projection)
                                     <PublicProposal> = <ProposalDocument> + accept / changes form
                                                           │
                                     POST /api/proposals/:token/accept | /changes (rate-limited)
```

One renderer — `ProposalDocument` — takes a snapshot and nothing else, so the preview, the PDF and
the client's page cannot disagree. One arithmetic module — `proposal/math.ts` — computes every
amount, for the panel, the preview, the client page (optional items change the total live) and the
installer's view of an acceptance.

## Decisions

| Decision | Why |
|---|---|
| **An option is a captured snapshot of the current design**, not a recipe re-run on demand | The worker computes only the design on screen. Capturing what it computed keeps every quantity the engine's (Constitution I) without a second optimiser run per option. The installer changes the pattern / tile / look, captures B, and so on. "Load option into canvas" is out of scope. |
| Options stale by geometry signature | `geometrySig` = rooms' and runs' ids with their engine areas, rounded to mm². An option captured before a wall moved is flagged; a tile change is not (that is what the next option is for). |
| **Prices are saved with the project** (`Project.proposal`) | Deliberately reverses 005 AC-3.4 ("prices for the session only"): a quote that forgets its prices cannot be re-sent. The estimate panel's own price fields are unchanged; the proposal copies its lines on request (AC-2.5). |
| Draft in its own zustand store `store/proposalStore.ts` | As 015's `orderStore`: not a layout input, so the worker never sees it, and the 1,900-line layout store is untouched (018 edits it too). |
| Business details in localStorage, copied into each snapshot | No accounts (AC-6.4). The installer's identity belongs to the browser, the client's to the project. |
| Money in integer cents, rounded once per step | As 005's `computeTotals`. A total a client can recompute by hand is the whole point. |
| Server stores the snapshot, not a total | The acceptance records option id + optional ids + snapshot hash. The total is a pure function of the hashed snapshot; the server never trusts a client-sent figure. |
| Hash at creation, stored | Postgres `jsonb` reorders keys: hashing the stored value later would not reproduce. SHA-256 of canonical JSON (sorted keys) at creation, in `snapshotHash`, copied to `acceptedHash`. |
| Route switch in `main.tsx`, both sides lazy | The public page must not pull in the store, the worker, Konva or three. `App.tsx` gets one button (018 reshapes it). |
| Token 24 random bytes, base64url (192 bits) | ≥ 128 bits (requirement), URL-safe, fixed format `^[A-Za-z0-9_-]{32}$` checked before any query. |

## Data — the draft (`Project.proposal`, JSON)

```ts
interface ProposalDraft {
  v: 1;
  currency: string;                       // '$', '€', … display only
  areaUnit: 'm2' | 'ft2';                 // unit of every per-area price and quantity
  client: { name: string; address: string };
  options: ProposalOption[];              // ≤ 3, lettered by position
  recommended: string | null;             // option id
  extras: ExtraItem[];                    // ≤ 30
  taxPct: number;                         // 0–30, 2 dp
  depositPct: number;                     // 0–100
  included: string[]; excluded: string[]; allowances: string[];   // ≤ 20 × 200 chars
  timeline: { step: string; when: string }[];                     // ≤ 12
  validUntil: string | null;              // 'YYYY-MM-DD'
  notes: string;                          // ≤ 1000
}
interface ProposalOption {
  id: string;                             // 'o' + 8 hex
  name: string; note: string;
  capturedAt: string;                     // ISO
  geometrySig: string;
  surfaces: OptionSurface[];              // ≤ 120
  pictures: { plan: string | null; walls: { name: string; url: string }[] };  // ≤ 2 walls
  prices: { tile: Record<string, { amount: number; per: 'tile' | 'area' | 'box' }>; labour: number | null };
}
interface OptionSurface {
  id: string; kind: 'floor' | 'wall'; name: string;
  areaMm2: number;                        // engine roomArea
  tile: { width: number; height: number; grout: number; pattern: PatternType };
  product: string;                        // productKey — the price key
  look: { color: string; color2?: string; grout: string };
  placed: number; orders: number[]; bufferPct: number;   // bufferPct: installer-only, not shown to the client
  perBox: number | null; boxes: number | null;
  wastePct: number;
}
interface ExtraItem {
  id: string; name: string; qtyMode: 'fixed' | 'area'; qty: number; unit: string;
  unitPrice: number; kind: 'included' | 'optional-off' | 'optional-on'; fromEstimate?: boolean;
}
```

Server schema `ProposalDraftSchema` (in `validation.ts`) mirrors it with caps: pictures
`^data:image/(jpeg|png);base64,` ≤ 400 000 chars, the draft ≤ 3 MB serialised.

## Data — the snapshot (immutable, what the client sees)

`buildSnapshot(draft, business, projectName, system)` → `ProposalSnapshot`:
`{ v: 1, issuedAt, business {name, phone, email, web, address, logo|null}, client, projectName,
currency, areaUnit, system, options: [{ id, label 'A'|'B'|'C', name, note, recommended,
pictures, surfaces (customer subset: no bufferPct), prices }], extras, taxPct, depositPct,
included, excluded, allowances, timeline, validUntil, notes, fingerprint }`.

`fingerprint` = FNV-1a-64 of canonical JSON of the draft without pictures and capture times, plus
the current `geometrySig`. The app recomputes it; a different value means the accepted version is
"an earlier version" (AC-5.4) — this catches unsaved edits too, which `updatedAt` would not.

## Arithmetic — `components/Proposal/math.ts`

```
cents(x) = Math.round(x * 100)
areaQty(mm², unit) = round2(mm² / (1e6 | 92 903.04))
tile line   per tile: qty = Σorders          per area: qty = areaQty(Σorders × w × h)   per box: qty = boxes (null → not costed)
labour line qty = areaQty(surface area)      unit = labour rate
extra       qty = fixed qty, or areaQty(Σ option surface areas) for 'area'
amount      = round(qty × cents(unitPrice))
subtotal    = Σ surface lines + Σ included extras + Σ optional extras ticked
tax         = round(subtotal × taxPct / 100)       total = subtotal + tax
deposit     = round(total × depositPct / 100)
```

A surface without a tile price gives a line with `amount: null` ("not costed"), excluded from the
sum and flagged on the card (AC-2.6).

## Prisma

```prisma
model Project { … proposal Json? ; proposals Proposal[] }

model Proposal {
  id                String    @id @default(cuid())
  projectId         String
  project           Project   @relation(fields: [projectId], references: [id], onDelete: Cascade)
  version           Int
  token             String    @unique
  snapshot          Json
  snapshotHash      String
  fingerprint       String
  createdAt         DateTime  @default(now())
  status            String    @default("sent")   // sent | viewed | accepted | changes_requested
  viewedAt          DateTime?
  acceptedOption    String?
  acceptedName      String?
  acceptedAt        DateTime?
  acceptedHash      String?
  acceptedOptional  Json?
  changeRequest     String?
  changeRequestedAt DateTime?
  @@unique([projectId, version])
}
```

**Every real database needs `npm run db:push`** after this change (new table and column).

## Routes

Mounted in `server/src/app.ts` (split from `index.ts`, which only listens, so tests import the app)
**before** the global 10 MB JSON parser, each with its own parser — body-parser skips a body that
is already parsed, so a later per-route limit would never run:

| Method | Path | Body cap | Rate limit | Returns |
|---|---|---|---|---|
| POST | `/api/projects/:id/proposals` | 3 MB | 20 / 10 min / IP | 201 `{ id, token, version, createdAt, status }`; 404 no project |
| GET | `/api/projects/:id/proposals` | — | — | installer list: status fields, token, fingerprint, no snapshot |
| GET | `/api/projects/:id/proposals/:pid` | — | — | one row with snapshot (installer acceptance view) |
| GET | `/api/proposals/:token` | — | 120 / min / IP | projection (below); first view `sent → viewed` |
| POST | `/api/proposals/:token/accept` | 8 KB | 10 / 10 min / IP | `{ name 1–120, option, optional[] ≤ 30, accept: true }` → 200 record; 409 superseded / accepted / unknown option |
| POST | `/api/proposals/:token/changes` | 8 KB | 10 / 10 min / IP | `{ message 1–2000 }` → 200; 409 superseded / accepted |

Public projection: `{ version, createdAt, status, snapshot, accepted: { option, name, at, optional,
hash } | null, changes: { message, at } | null, latest: '/p/<token>' | null }` — `latest` only
when a newer version exists for the same project.

**Token hygiene (AC-6.3).** `TOKEN = /^[A-Za-z0-9_-]{32}$/` before any query; `findUnique` + null
check; updates by `id` with `updateMany` guarded on status (a lost race → 409, never a P2025 that
echoes the `where`); public handlers catch their own errors and log a fixed message only.

**Rate limiter.** `server/src/rateLimit.ts`: fixed window per key in a `Map`, swept when it grows.
Keyed on `req.ip`; Express's `trust proxy` is left off, so `X-Forwarded-For` cannot be spoofed to
dodge it — behind the Vite proxy every request is 127.0.0.1, which is fine for dev; a deployment
behind a proxy sets `trust proxy` to that proxy's hop count.

## Client

| File | What |
|---|---|
| `components/Proposal/types.ts` | Draft / snapshot types; Zod `SnapshotSchema` for the public page |
| `components/Proposal/math.ts` | The arithmetic above; pure, tested |
| `components/Proposal/capture.ts` | `captureSurfaces(state)`, `geometrySig`, `fingerprint`, `buildSnapshot`; pure, tested |
| `components/Proposal/picture.ts` | Plan picture: canvas 2D, finish colours, JPEG ≤ 900 px; 3D via `three/thumbnail` re-encoded to JPEG |
| `components/Proposal/business.ts` | Local settings + logo downscale (002's `downscaleToJpeg` ladder; PNG kept for transparency when small) |
| `store/proposalStore.ts` | Draft store, `load` / `reset` / `payload` |
| `components/Proposal/ProposalPanel.tsx` | Full-screen overlay: Options · Prices · Terms · Business, then Preview |
| `components/Proposal/ProposalDocument.tsx` | The customer page from a snapshot |
| `components/Proposal/PublicProposal.tsx` | `/p/:token`: fetch, banner, accept / changes |
| `components/Proposal/ProposalButton.tsx` | The single entry point in the header |
| `api/proposals.ts` | Fetch wrappers |

`main.tsx`: `const m = location.pathname.match(/^\/p\/([A-Za-z0-9_-]{32})\/?$/)` → lazy
`PublicProposal`, else lazy `App`.

`vercel.json`: rewrite `/p/:token` → `/index.html`, header `X-Robots-Tag: noindex` and
`Referrer-Policy: no-referrer` on `/p/(.*)`. Note the Express API is not deployed on Vercel (only
`api/ai/*` is), so share links work where `/api/*` reaches Express — as Save / Load already does.

`vite.config.ts`: the `/api` proxy target reads `TILEFLOW_API_TARGET` (no `VITE_` prefix — never in
the bundle), default `http://localhost:3001`.

## Failure behaviour

| Condition | Result |
|---|---|
| Project not saved | Share disabled: "Save the project first" |
| Server down / offline on share | Plain message, the draft is untouched, nothing half-shared |
| Snapshot over 3 MB or invalid | 400 with a plain message ("pictures too large — recapture fewer runs") |
| Unknown / malformed token | Public page: "This proposal link is not valid" |
| Superseded | Banner + link to latest; accept/changes hidden; server 409 if posted anyway |
| 429 | "Too many attempts — try again in N minutes" |
| No WebGL | Option without 3D picture; nothing reported as an error |
| Slow network | Buttons show "Sending…", disabled; no spinner without an end; every fetch has a timeout |

## Merge notes

- `client/src/main.tsx` now lazy-loads `App` and the public page. 018 (PWA) registers its service
  worker here too, and its navigation fallback must leave `/p/<token>` to the network (or serve
  `index.html` for it) — a cached planner shell would still route correctly, since the switch is in
  `main.tsx`, but `/api/proposals/*` must never be served from a cache.
- `client/src/App.tsx`: one import and one `<ProposalButton />` in the header, beside the unit
  toggle.
- `client/src/store/tileFlowStore.ts`: one import and two `useProposalStore.getState().reset()`
  lines beside 015's `useOrderStore.getState().newProject()`.
- `server/src/index.ts` → `server/src/app.ts` (the app) + `index.ts` (listen only).
- `client/vite.config.ts`: the `/api` proxy target reads `TILEFLOW_API_TARGET`.
