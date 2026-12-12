# TileFlow — Improvement plan for installers and clients

*Written 2026-12-11. Builds on [`COMPETITIVE-ANALYSIS.md`](COMPETITIVE-ANALYSIS.md) (features, 2026-11-08) with
three new inputs: a code audit of the client, installer job-site UX research, and client-facing
(homeowner) research. Sources are listed at the end.*

## Where TileFlow stands

The engine and installer output are ahead of the market: optimiser, 9 patterns, floor plans with
framing, wall runs in 3D, dimensioned cut list, set-out sheet, boxes. Three things hold it back:

1. **It only works at a desk.** No responsive breakpoints anywhere (0 `sm:/md:/lg:` classes), no
   pinch zoom, drawing is mouse-only (`TileCanvas.tsx:1086-1088`), the 260 px sidebar leaves ~125 px
   of canvas on a phone, no PWA/offline. Installers measure and cut on site.
2. **Nothing is for the homeowner.** Tiles are fixed blue/orange (`TileCanvas.tsx:38-48`), there is
   no tile colour, texture or grout colour in the store, and the only printable is the installer's
   set-out sheet. The estimate (005) cannot be printed, branded or shared.
3. **The order figure is a rule of thumb.** `ORDER_BUFFER = 1.1` (`utils/order.ts:8`) is hard-coded
   and its "10 %" label repeated in ~8 places; the takeoff has a second, separate waste %.

## The specs

| # | Spec | For | What it adds | Main files | Size |
|---|---|---|---|---|---|
| 015 | **ordering-accuracy** | both | Choosable buffer with per-pattern defaults (grid 10 %, diagonal/herringbone 15 %…), attic stock, one source of truth for every "incl. N %" label and the takeoff; offcut reuse in the count (a cut's leftover used elsewhere lowers the order) | `utils/order.ts`, geometry `cuts/`, StatsPanel, SetOutSheet order block | M |
| 019 | **visuals** | client | Tile colour (and optional photo texture) per product, grout colour with match / mid / contrast swatches; rendered on the plan, in 3D and on the sheet. *Cuts* view stays for the installer, a new *Finish* view for the client | store tile settings, `TileCanvas.tsx` colours, `three/scene.ts`, SetOutSheet `Drawing` | M |
| 021 | **job-mode** *(new)* | installer | Full-screen, phone-first cut list you tick off at the saw (progress "23/41 cut", saved per project, tap a row to see it on the plan); running joint measurements from each start line ("story pole"); one-page high-contrast sheet for a phone | new `components/Job/`, cut list data, store prefs | S–M |
| 018 | **on-site-use** | installer | Responsive shell (bottom sheet on phones, drawer on tablets), pinch zoom and touch drawing, ≥48 px targets, feet-inch-fraction keypad, laser meters in keyboard mode fill the focused field and advance, PWA with IndexedDB storage + `storage.persist()` and a "saved on this device" badge | `App.tsx`, `TileCanvas.tsx` stage events, new keypad, service worker | L |
| 022 | **customer-proposal** *(new)* | client | Options A/B/C per room (pattern / tile / grout) on cards with measured count, boxes, price, waste and a *Recommended* badge; a customer view (installer name & logo from local settings, pictures from 019/020, total with tax, included / excluded, timeline, valid-until, deposit as a figure) that prints to PDF; share link `/p/<token>` (read-only, mobile) with *Accept* (typed name + timestamp + quote snapshot, marked out of date if the project changes) or *Request changes*. No payments, no accounts | new `components/Proposal/`, server `Proposal` table + routes, EstimatePanel prices | L |

Later, unchanged from the roadmap: **016** shower floors & movement joints (still open in the whole
market), **017** borders & mixed tiles. New ideas parked: a 10-second quick-calc screen, a crew share
link into job mode, change orders (v2 of an accepted proposal), Web Bluetooth lasers (no iOS support).

## Order and parallelism

`tileFlowStore.ts` (1,896 lines), `TileCanvas.tsx` (1,363) and `SetOutSheet.tsx` (736) are touched
by most specs, so builds are grouped to keep merges small:

- **Wave 1 (parallel, separate worktrees):** 015 ordering-accuracy, 019 visuals, 021 job-mode.
  015 lives in order/geometry, 019 in colours/rendering, 021 in new components: little overlap.
- **Wave 2:** 018 on-site-use (reshapes `App.tsx` and the canvas events; best alone) and
  022 customer-proposal (needs 015's prices and 019's pictures), after wave 1 is merged.

Each spec: `feat/<spec>` branch from `main`, `requirements.md` (EARS, AC-n.n) + `design.md` +
`tasks.md` written first, every task committed when verified, no push or merge. The constitution's
review gate applies; browser, no-key and slow-3G checks a subagent cannot run are left unticked and
reported, not claimed.

## Sources

Code audit: `client/src` (TileCanvas.tsx, App.tsx, SetOutSheet.tsx, EstimatePanel.tsx, utils/order.ts,
store/tileFlowStore.ts).

Installer: TilePlan https://apps.apple.com/us/app/tileplan-flooring-calculator/id6757448714 ·
magicplan PrecisionLink https://magicplan.app/blog/magicplan-launches-precisionlink ·
Leica DISTO keyboard mode https://www.engineersupply.com/Manuals-and-Help-Docs/Leica-Disto-Bluetooth-Smart-Usage-iOS.pdf ·
Web Bluetooth support https://caniuse.com/web-bluetooth ·
iOS PWA limits https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide ·
Offcuts https://apps.apple.com/us/app/offcuts/id1480164923 ·
Tape Mate https://apps.apple.com/app/id6757204725 ·
TileWright https://apps.apple.com/app/id6785787624 ·
story poles https://www.tileletter.com/?p=13610 ·
field UX https://thisisglance.com/learning-centre/how-should-i-design-apps-for-construction-workers

Client: Roomvo https://get.roomvo.com/solutions/visualizer-tile-retailers/ ·
MSI https://msisurfaces.com/multi-surface-visualizer ·
Wizart grout https://wizart.ai/blog/adjustable-grout-width-and-color ·
Housecall Pro options https://help.housecallpro.com/en/articles/11424794-new-sales-proposal-tool-layouts-beta ·
Jobber optional items https://help.getjobber.com/es/articles/optional-line-items-on-quotes/ ·
Jobber deposits https://help.getjobber.com/en/articles/deposits-on-quotes/ ·
Houzz Pro proposals https://pro.houzz.com/pro-help/r/how-to-create-a-proposal-from-scratch ·
Modernize homeowner survey https://modernize.com/homeowner-guides/choose-contractor ·
NARI checklist https://remodelingdoneright.nari.org/media/ez4aj5va/contractor-checklist-for-homeowners.pdf
