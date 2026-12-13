# 027 — Proposal Pricing · Design

## Shape of the change

```
 My prices (localStorage tileflow.prices.v1) ─┐        copied into the draft when used
   usePriceListStore                          ├──────▶ ProposalDraft.priceList  (Project.proposal)
                                              │
 capture (022) + trimMm, niches per run ──────┤
                                              ▼
                     fillOption(option, list, areaUnit, boxSizes)          components/Proposal/fill.ts
                       → prices.tile, labour, labourWall, items[]  (+ boxes where unknown)
                                              │
                         costOption (math.ts)  ── tile, labour (floor/wall), items per surface,
                                              │    "Materials and other work", extras, tax, deposit
              ┌───────────────────────────────┼───────────────────────────────┐
              ▼                               ▼                               ▼
     Prices tab (override, add)     ProposalDocument (+ Before/after)   supplierOrder()  supplier.ts
                                     preview · PDF · /p/<token>          → text · CSV · mailto:
```

## Decisions

| Decision | Why |
|---|---|
| **The price list rides inside the proposal draft** (`Project.proposal.priceList`), not a new column | Sends it with the project with no `db:push` and no edit to `routes/projects.ts` (028 reshapes it). The draft is already validated, saved and loaded by 022. |
| Browser copy is the working list; the draft keeps "the list this project was priced with" | Like 022's business details (per browser), but a project opened elsewhere still carries its prices. Filled or edited → copied into the draft. |
| Price list excluded from the snapshot and the fingerprint | It is installer cost data and supplier contact; only the priced lines reach the client. Changing the list must not mark an acceptance "for an earlier version" — only a changed line does. |
| **Quantities frozen into the option** (`OptionSurface.trimMm`, `niches`; `prices.items[]` with qty) | The public page and the acceptance view cost from the snapshot alone (022). |
| Every new field optional; `v: 1` kept | A stored 022 snapshot still parses on `/p/` and costs to the same cent; no defaults injected on load (they would change the fingerprint). |
| `prices.labourWall` optional; absent → walls use `labour` | 022 options keep their totals. |
| Items: `{ id, surfaceId | null, label, qty, unit, unitPrice, source: 'list' | 'manual', ref?, edited? }` | One shape for trim, niche, materials, drain / demo / prep and manual lines. `surfaceId` groups a line under its room / run (022 AC-2.2); null → "Materials and other work". `edited` lines survive a refill. |
| Rates converted once at fill, to the cent | Hand arithmetic holds on the line shown (AC-2.7); `math.ts` never converts. |
| Length unit follows the area unit (m² → m, ft² → ft) | One unit choice for the installer. |
| Trim length = Σ panel widths (top edge) + at each corner \|Δ height\|, + the lower height at an outside corner | What an installer runs edge trim along on a wainscot / shower: the top edge, steps between panel heights, and outside corners. Run ends are taken to meet a wall. A plain estimate the installer can override. |
| No room photo in the project — add a *Before photo* | The brief assumed photos existed; searched: 002 keeps only the outline it read, 019's photos are tile textures, 018 / 021 store none. A tile texture is not a "before". |
| After picture = the option's captured plan or 3D picture | Respects 022's capture (no new renderer); the public page stays light (only `<img>`). |
| Supplier order from the option's captured surfaces, or the current design | The same `OptionSurface` shape from `captureSurfaces`, so job mode can order the current design. Attic stock from 015's `orderStore`, boxes from `boxesForOrders` — agrees with the takeoff. |
| `mailto:` body short | Some mail clients cut long URLs; the body is capped (~1 800 chars) with a note to attach the CSV. |

## Data

```ts
// components/Proposal/priceList.ts
type LabourKey = 'floor' | 'wall' | 'trim' | 'niche' | 'drain' | 'demo' | 'prep';
interface ListProduct { id; name ≤80; width; height /* mm */; hex: boolean;
  price: number; per: 'box' | 'area' | 'tile'; perBox: number | null; coverage: number | null /* area per box, list unit */ }
interface ListMaterial { id; name ≤80; kind: 'thinset' | 'grout' | 'membrane' | 'other'; unit ≤16;
  price: number; coverage: number /* area per unit */; on: 'floor' | 'wall' | 'all' }
interface PriceList { v: 1; unit: 'm2' | 'ft2'; products ≤60; labour: Partial<Record<LabourKey, number>>;
  materials ≤20; supplier: { name ≤120; email ≤120 } }

// types.ts additions (all optional)
OptionSurface.trimMm?: number; OptionSurface.niches?: number
OptionPrices.labourWall?: number | null; OptionPrices.items?: OptionItem[] (≤ 60)
ProposalDraft.priceList?: PriceList; ProposalDraft.before?: { photo: string; after: 'plan' | '3d' } | null
ProposalSnapshot.before?: { photo: string; after: 'plan' | '3d' } | null
```

Server `proposalSchemas.ts` mirrors every addition with the same caps (strict objects).

## Arithmetic (extends 022)

```
lenQty(mm, unit)  = round2(mm ÷ (1000 | 304.8))
labour line       = areaQty(area) × (wall ? labourWall ?? labour : labour)
item line         = round(round2(qty) × cents(unitPrice))     — as an extra
material qty      = ⌈ Σ areaMm2 (surfaces it is used on) ÷ (coverage × mm² per unit) ⌉
boxes by coverage = Σ per colour ⌈ order × face ÷ (coverage × mm² per unit) ⌉
convert rate      = cents(rate × factor) / 100, factor = mm²-per-target ÷ mm²-per-source (area)
                                                   or mm-per-target ÷ mm-per-source (length)
subtotal          = Σ surface lines (tile, labour, items) + Σ job items + extras (as 022)
```

## Client

| File | What |
|---|---|
| `components/Proposal/priceList.ts` | Types, Zod, parse, localStorage read / write, `productKeyOf`, `listsEqual` |
| `store/priceListStore.ts` | Zustand store of the browser list; every edit writes localStorage and the draft copy |
| `components/Proposal/fill.ts` | `fillOption`, `runEdges` (trim mm, niches), `convertRate`, `materialQty`; pure |
| `components/Proposal/supplier.ts` | `supplierOrder`, `orderText`, `orderCsv`, `mailtoHref`; pure |
| `components/Proposal/MyPricesTab.tsx` | The list editor |
| `components/Proposal/SupplierTab.tsx` | The order list, copy / CSV / email |
| `components/Proposal/BeforeAfter.tsx` | Upload + choice (panel) and the document block |
| `capture.ts` | wall surfaces get `trimMm`, `niches` |
| `math.ts` | `labourWall`, items, `job` group |
| `PricesTab.tsx` | Fill button, items editable, wall labour, "Add from my prices" |
| `ProposalDocument.tsx` | items, job group, before / after, plain-words notes |
| `ProposalButton.tsx` | `openProposal(tab?)` |
| `Job/JobMode.tsx` | one "Order" button → the supplier tab (minimal) |

## Failure behaviour

| Condition | Result |
|---|---|
| No wall rate in the list | Walls at the floor rate (022), with a note |
| Empty list | Fill disabled: "Add your prices in My prices first" |
| No list product for a size | Tile price left as it was; the fill names the sizes not in the list |
| Box size differs | Project's used; note |
| Old option (no trim / niches) | Those lines skipped; note "recapture to price trim and niches" |
| localStorage refused | "This browser would not save your prices — they are kept with the project when you Save" |
| No supplier email | Email disabled with the reason |
| Clipboard refused | "Copy did not work here — select the text below" |
| Photo too large / unreadable | Refused with a reason; nothing changes |

## Merge notes

- No Prisma change: **no `db:push`** for 027 (the list and the before photo live in `Project.proposal`).
- `server/src/proposalSchemas.ts`: optional fields only; old drafts and snapshots still parse.
- `client/src/components/Job/JobMode.tsx`: one import and one button.
