# Progress tracker

Update this file whenever a step is started or finished. `[x]` done, `[~]` in progress, `[ ]` not started.

## Phase 1 — Office
- [x] 1. Scaffold: package.json, Next.js 15, Prisma 6 schema, Docker Compose, env
- [x] 2. Core libs: status machine, pricing, tracking numbers, money, Moldova dates + Vitest tests
- [x] 3. Auth (cookie session, roles) + ro/ru/en i18n + app layout
- [x] 4. Clients CRUD (sheet link, column mapping, price overrides), zones/pricing settings, users/couriers
- [x] 5. Shipments: list + filters, create/edit, detail with timeline, bulk status / bulk courier assign, COD recording
- [x] 6. Labels (printable 100×150 mm HTML page, browser prints or saves PDF), courier manifest, COD report, dashboard
- [x] 7. Google Sheets worker (import new rows + write status back) + Sync page (code done; needs service account to test live)
- [x] 8. Verification: 19 unit tests, typecheck and build pass; verified in browser: login, RO/RU switch, create shipment (auto zone + fee), status flow, COD validation + recording, delivered, labels, bulk courier/status, COD report, all pages 200 with no errors

## Phase 2 — Courier PWA
- [x] Schema: proof of delivery on StatusEvent (receivedBy, photoPath, signaturePath), CashHandover + CodPayment.handoverId (migration `20261117000000_courier_app`)
- [x] `/courier` today list, `/courier/s/[id]` parcel (call, map, status buttons), `/courier/scan` (live camera on HTTPS, photo-of-label fallback, manual entry), `/courier/cash`
- [x] Delivery: COD (method + receipt no.), receiver name, photo (compressed to 1600px), finger signature; one transaction
- [x] Failed attempt / on hold / refused with reason + optional photo; postponed with date; courier can take an unassigned parcel
- [x] Office: proof shown in shipment history; `/cod` "Cash held by couriers" + confirm handover (guarded against stale amounts)
- [x] Installable (manifest + generated icons), RO/RU/EN
- [x] Verified in browser (phone viewport): full delivery with COD + proof, validation errors, failed attempt, claim, QR decode from label photo, handover
- [x] Offline mode (service worker + queued updates), built 2026-12-21 (see "Without signal")
- [ ] Live camera scanning on phones needs HTTPS → works after deploy (phase 4); until then use "Take a photo of the label"

## Design & usability pass (2026-11-17)
- [x] SVG icons (lucide-react) instead of emoji; pointer cursors, visible focus rings, reduced-motion; 44px touch targets in courier app
- [x] Public tracking page `/track` and `/track/[no]` (label QR now works). Shows status, steps, dates, locality, sender only — no name/phone/street (tracking numbers are sequential)
- [x] Dashboard rebuilt: KPIs (active, delivered today, COD today, cash with couriers), pipeline bar, "Needs attention" (failed/on hold/refused + no zone/no courier/sync errors), couriers today
- [x] Shipments list: tabs with counts (Active/New/At warehouse/Out/Problems/Delivered today/All), default = Active, CSV export (Excel-ready), tighter table
- [x] Office header search: tracking no. (typed or USB-scanned) opens the shipment; otherwise searches name/phone/address/locality
- [x] Warehouse scan page `/scan`: each scan sets a status and/or courier, beep feedback, double scans tolerated
- [x] Phones normalized to "+373 XX XXX XXX" (form + Sheets import) and searchable in any format
- [x] Users page compact (expand to edit), "new zone" collapsed, sidebar badge for problem shipments
- [x] E2E verified: 23 pages × 3 languages, office + courier + public flows, no server/console errors
- Decided NOT to build (overkill for 1–3 couriers): live driver map, route optimization, auto-dispatch

## Redesign & UX pass (2026-11-17)
- [x] Brand: new parcel mark (`src/components/Logo.tsx`), favicon `src/app/icon.svg`, home-screen icons from the same drawing (`/icons/[size]`), site blue + logo navy as tokens in `globals.css`, Onest + JetBrains Mono self-hosted (Romanian + Cyrillic)
- [x] Design system in `src/components/ui.tsx` (Button sizes/variants, fields, Card `flush`, Table, Alert, EmptyState, Skeleton, Tracking), motion tokens and reduced-motion rules in `globals.css`, toasts (sonner), sheets/drawers (vaul)
- [x] `RouteLine`: one route-with-stops drawing shared by dashboard, shipment page and public tracking
- [x] Office shell: grouped sidebar (drawer below 1280px), header search (`/` or Ctrl/⌘+K), Scan + New shipment always in the header, loading skeleton, page fade
- [x] Dashboard: live flow by stage, exceptions as chips, 3 money/volume tiles, attention list, courier progress; auto-refresh every 30 s
- [x] Shipments: pill tabs, filters apply on change, click-anywhere rows, floating bulk bar on selection; shipment page with route, next-step card, COD progress, timeline; form with live price summary
- [x] Courier app rebuilt: day progress, sections (deliver now / pick up / with me), one primary action per parcel, bottom sheets for delivery, problems and account, scan viewfinder, offline banner, safe areas
- [x] COD (stat tiles, date presets, handover cards), clients, users, zones (locality chips), sync, manifest, warehouse scan station, label (mark + larger address), login, tracking
- [x] Verified in browser: 26 pages × 3 languages return 200 with no missing strings; create shipment, status change, bulk status, warehouse scan, courier delivery with COD + signature, failed attempt, language switch; 26 unit tests, typecheck and production build pass
- Not verified: real phone (safe areas, camera scanning needs HTTPS, vibration, sheet drag feel), printing on the label printer
- Gotcha: `ActionForm` wraps children in `<fieldset class="contents">`, so `space-y-*` on the form does nothing; use `grid gap-*` or `flex flex-col gap-*`
- New UI strings go through all 3 message files (61 office, 48 courier, ~45 shell/shipments/login/track added in this pass)

## Design direction (open, 2026-11-17)
- The owner rejected the look of the redesign pass above ("AI style"). The app code still carries it; do not extend it.
- Direction is being chosen from static drafts in `public/drafts/` (index at `/drafts`, needs login). Drafts 11–13 are interactive prototypes sharing `proto.js` / `proto.css`; 1–10 are stills. Draft 4 is the only one the owner called "much better".
- Owner rules so far: never a dark theme; "independent designs" must be fully different screens (layout, components, how couriers/status/money are shown), not recolours.
- [ ] Owner picks a direction, then rebuild the app UI on it (tokens in `globals.css`, primitives in `src/components/ui.tsx`, office + courier + tracking + login).

## Switchable designs (2026-11-17)
The owner asked for the seven candidate designs to be built into the app with a switch, to decide by using them.
- [x] Design switch: ids `dispecerat` (draft 4, default), `kraft` (8), `semnal` (9), `verde` (10), `tactil` (11), `aer` (12), `expres` (13) in `src/lib/design.ts`; stored per browser in the `design` cookie (`src/app/actions/design.ts`), set on `<html data-design>` by the root layout.
- [x] Settings → Aspect (`/settings/design`) with live previews. Office only since 2026-12-11.
- [x] `src/app/designs/tokens.css`: each design's colours, type, radii, control sizes, and a remap of the Tailwind tokens (brand, ink, slate, floor, radius, fonts) so every shared page follows the design. `base.css`: shared controls (`.ui-*`, used by `src/components/ui.tsx`) and the four office menus (`.sh-*`): top bar, side menu, floating capsule, rail (`src/components/shell/OfficeShell.tsx`). Below 1024px every design uses a compact bar with a slide-in menu.
- [x] ~~"Azi" day screen per design~~ replaced on 2026-11-21 by one homepage for all designs (see "Homepage and courier day"); `loadDay()` and the actions in `src/components/day/shared.tsx` remain.
- [x] ~~Courier app follows the design~~ it has one look of its own since 2026-12-11 (see "Courier app, second version").
- [x] 2026-12-19: only Dispecerat is kept. The other 10 designs (tokens, CSS, shells, icon packs, fonts) and the switch (`design` cookie, Settings → Aspect, `?__design=` preview) are deleted; its tokens are plain `:root` values in `tokens.css` and the top bar is the only office menu. `public/drafts/` is still there.
- Gotchas: design CSS lives in `@layer components` so utilities can still override; shadows are inlined in Tailwind utilities, so `.shadow-card` is restated per design in `tokens.css`; a client module's non-component exports are not readable from server components (menu icons live in `src/components/navIcons.ts` for that reason).

## Second round of designs (2026-11-17)
The owner asked for designs that feel like a professional design studio's work, with real motion ("wow", iOS-level polish).
- [x] Built Insula, Flux and Folio. Verdict: Insula (iOS 26) kept; Flux (Swiss poster) and Folio (newspaper/ledger) rejected and deleted. Never propose those two styles again.
- [x] Built three more: Radar (live radar map of the day around the depot, floating dock), Triaj (keyboard-first inbox with detail pane, ⌘K, G+letter jumps, N for new shipment), Val (Material 3 Expressive: navigation rail with FAB, wavy progress, shape morphing).
- Ids `insula`, `radar`, `triaj`, `val` in `src/lib/design.ts` (`NEW_DESIGNS`), shells `island` / `dock` / `inbox` / `navrail` in `OfficeShell.tsx` (their Today screens were replaced by the shared homepage on 2026-11-21), styles in `src/app/designs/{insula,radar,triaj,val}.css` (shell, Today), tokens in `tokens.css`.
- Each design has its own icon family (`src/components/navIconSets.tsx`): Phosphor (Insula), Tabler (Radar), Remix line (Triaj), Material Symbols via Iconify (Val). This departs from the lucide-only rule, at the owner's request for new icons; the rest of the app still uses lucide.
- Radar's map of the day went with its Today screen on 2026-11-21; `src/lib/geo.ts` (approximate coordinates of localities and Chișinău sectors) is kept for later use.
- Insula's Dynamic Island loads the day (`loadDay()`) in the office layout on every page, only when Insula is on (`src/lib/pulse.ts`).
- Settings → Design is now a showroom: the new designs as live previews of the real app (`?__design=<id>`, read by the middleware into a request header), switching plays a circular View Transition; older drafts are folded away.
- A second dev server can use its own build folder: `NEXT_DIST_DIR=.next-alt` (two servers sharing `.next` corrupt each other's manifests).
- Not verified: real phone, Safari/Firefox (View Transitions and scroll-driven animations are progressive enhancements there).

## Homepage and courier day (2026-11-21)
The owner asked for a homepage "full of graphs" with status and useful information, and to click a courier to see their plan and route for the day. Decisions: one homepage for every design (the 11 per-design "Azi" screens and `day-*.css` were deleted); no map on the courier page (a status page instead); addresses are not geocoded yet.
- [x] Homepage `src/app/(office)/page.tsx`: live today (`src/components/home/Live.tsx`: day bar linking to shipment filters, deliveries per hour vs the usual same weekday, money today, things to sort out with their actions, courier cards) and performance (`Performance.tsx`: 7/30/90-day switch `?p=`, 7 KPIs with trend line and change vs the period before, shipments per day, COD per day by method, outcomes, failure reasons, zones, top clients, weekday × hour heatmap, courier table).
- [x] Numbers in `src/lib/stats.ts`: `computeStats()` is pure and tested (Moldova-time days, created-day cohort for outcomes and rates, delivered-day for deliveries and fees); `loadStats()` / `loadTodayFlow()` fetch the rows.
- [x] Courier day `/couriers/[id]` (`?d=YYYY-MM-DD` for earlier days): `src/lib/courierRoute.ts` + `src/components/home/CourierDay.tsx` — state, figures, the day on an 08–20 line, what was done (pickups, deliveries with receiver and payment, failures with reason) and today's remaining stops in courier-app order.
- [x] Charts are server-rendered SVG (`src/components/home/charts.tsx`), hover labels from one small client component (`Tips.tsx`); all styling in `src/app/designs/home.css` reads the design tokens (`--d-*`), so the page follows every design.
- Mock data: `npm run seed:mock` (`prisma/mock.ts`) builds 120 days of history with a random seed (printed; `--seed <n>` repeats it, `--reset` replaces the previous mock data).
- Dev server runs on Turbopack (`npm run dev`); `npm run dev:webpack` is the fallback.
- Not verified: real phone; Safari/Firefox.

## Company brand (2026-11-21)
The owner asked for everything to use the logo and colours of cn-deliveries.com. Decisions: all 11 designs keep their layout, shapes, menus and motion but wear the website's palette; DM Sans everywhere; the website's logo file for the full logo, the two boxes redrawn as a vector for small spots.
- [x] Palette: one shared `[data-design]` block at the end of `src/app/designs/tokens.css` (the website's CSS variables, hue 215 blue `#186adc`, cool blue-grey neutrals, success/warning/destructive darkened where read as text), plus small per-design overrides where colour was the identity (Dispecerat bar → hero blue `#1b4f98`, Semnal bar → primary blue, Val tonal colours, Kraft/Verde docks, Insula/Radar/Tactil pages). Blue bars get a white "new order" button like the website's hero button (`base.css`).
- [x] Font: `@fontsource-variable/dm-sans`, imported in `src/app/layout.tsx`; `--font-sans` / `--d-display` point to it in every design.
- [x] Logo: `public/brand/cn-deliveries-logo.webp` is the website's file (trimmed). `src/components/Logo.tsx`: `LogoMark` = the two boxes, fitted to that file (95% pixel overlap), simplified and heavier below 48px; `Logo` = boxes + "CN DELIVERIES" in serif capitals; `BrandLogo` = the full logo image. Colour comes from `--logo-mark` (logo blue `#0c77eb`, white on blue bars).
- [x] Full logo on login, tracking search, portal, forbidden; boxes in menus, favicon (`src/app/icon.svg`), home-screen icons (`/icons/[size]`, blue on white), print label (black); manifest and status-bar colours follow the brand.
- Not verified: real phone; printed label on the thermal printer.

## Correcting orders entered wrong (2026-11-22)
The owner asked to be able to fix orders entered by mistake. Office only (admin, dispatcher); every correction stays in the order's history.
- [x] Payments: each COD payment on the order page has "Corectează" (amount, method, receipt no.) and "Șterge plata". Cash already handed in to the office keeps its amount and method (receipt no. only); a delivered order must keep payments covering its COD. `fixPayment()` in `src/lib/shipments.ts`, rules in `src/lib/corrections.ts` (tested).
- [x] Status set by mistake: "Anulează ultimul pas" with a required reason. `undoLastStatus()` marks the step undone (`StatusEvent.undoneAt/undoneById/undoReason`) and returns the order to the step before; repeatable, never the first step. Undone steps show crossed out in the office history and are left out of stats, attempt counts, the courier day, the courier app and public tracking.
- [x] Details: "Editează comanda" works in every status; changed fields are logged. A delivered order cannot ask for more COD than was collected.
- History: new `ShipmentChange` table (kinds DETAILS, PAYMENT_EDITED, PAYMENT_DELETED; ids stored as names), migration `20261121220839_corrections`.

## Scheduling new orders (2026-11-24)

- [x] Added Today and Tomorrow shortcuts to the existing delivery date on new, received and edited orders. Received orders save the date and courier together and record changes in history. Shipments shows the scheduled day beside the courier.
- [x] The Today dashboard and courier route count work due through the current Chișinău day. The dated manifest shows upcoming assignments.
- [x] Fixed navigation after consecutive order saves and verified it on the local production build. Browser checks covered received orders, assignment history, a custom date, an inactive courier and all three languages. A simulated Chișinău midnight confirmed the next day's route. All 68 tests, typecheck and the production build passed.

## Client accounts (2026-12-08)
- [x] Rules in `src/lib/accounts.ts` (tested), loading and recording in `src/lib/clientAccounts.ts`, courier cash in `src/lib/cash.ts`. New `ClientPayout` table and `codFeeBps` on clients and orders (migration `20261208000000_client_accounts`). Balances are calculated from orders and reimbursements, never stored.
- [x] Courier: at a pickup from a client who is owed money, the stop shows the amount and "Lasă banii" (`LeaveCash`); rows of the route show it too. Also Numerar → "Rambursează un client" (`/courier/cash/pay`). Both use `PaySheet`. Cash in hand and handovers subtract what was given to clients.
- [x] Office: `/clients/[id]/account` (balance, month statement, total to invoice, record or cancel a reimbursement), balance on the clients list and the COD page.
- [x] Volume price from 151 orders a month: `Zone.volumePrice` (settings → zones), `Shipment.volumeFee` (stored with the order, so later price changes leave old months alone), `applyVolume()` in `accounts.ts` (migration `20261208010000_volume_price`). It is calculated in client accounts, the COD page and the homepage; `chargedFees()` gives it to the order page, the shipments list, the CSV export and Google Sheets.
- A wrong reimbursement is cancelled with a reason, by a second row with opposite amounts; rows are never edited or deleted.
- The homepage fee tile counts the same fees (`orderFees()`): delivered and returned parcels plus the COD percentage, on the day each order closed.

## Client portal (2026-12-09)
- [x] `/portal` (role CLIENT): Comenzi (tabs, search), Comandă nouă (`OrderForm`, the fee shown as they type), an order's page (progress, money, proof of delivery, history; change and cancel until pickup), Contul meu (balance and monthly statement, read-only). On phones the menu is at the bottom. Rules in `src/lib/portal.ts` (tested), actions in `src/app/actions/portal.ts`, styles in `src/app/designs/portal.css`.
- [x] Access: `requireClient()` on every page and action, orders always found by id and client; `src/middleware.ts` keeps clients out of everything else; `/api/files` gives a client only the proof of their own delivered orders. Changing or cancelling locks the order, so it cannot cross with a pickup.
- [x] Office: "Acces la portal" on the client page lists the accounts and creates one (admins); orders from the portal are marked "· Portal" in the list. Demo logins are in `prisma/seed.ts` (`--demo`) and `prisma/mock.ts`.
- [x] Backup phone (`Shipment.backupPhone`, 2026-12-10): optional on every order, entered in the portal and the office form; shown to the courier (parcel page, next stop), on the office order page, the label, the manifest and the CSV export, and found by search. The portal's order page has "Sună destinatarul" while the order is open, and both numbers are tap-to-call. After pickup the client can still set or change the backup phone on the order's page while the parcel is on its way (`canSetBackupPhone`: not delivered, refused, returning, returned or cancelled); the change goes into the order's history. Not yet read from Google Sheets.
- Not verified: a real phone.

## Online shops (2026-12-10)
- [x] API for shops, `/api/v1` (key in `Authorization: Bearer cnd_…`): `GET /me`, `POST /connect` (shop address, where to send status changes; answers the signing secret), `POST /shipments` (same `externalRef` again returns the same order), `GET /shipments/{trackingNo}`, `GET /shipments?externalRef=`, `POST /shipments/{trackingNo}/cancel` (only before pickup). Orders are checked like portal orders (`checkOrder`), saved with `source: SHOP`, and priced by the locality. Rules in `src/lib/shopApi.ts` (tested), loading and saving in `src/lib/shopConnections.ts`, routes in `src/app/api/v1/`. 120 requests a minute per key.
- [x] `ShopConnection` table (migrations `20261210010000_shop_connections`, `20261210020000_shopify_app`): one per shop, only the key's sha256 is kept. Shipments keep `connectionId`, `externalRef`, `externalNumber`.
- [x] Status back to the shop: every status change (and undo) of a shop's order sets `shopNeedsPush`; the worker (`src/worker/shops/push.ts`, every minute) POSTs `{event: "shipment.updated", shipment}` signed with `X-CN-Timestamp` and `X-CN-Signature: sha256=HMAC(secret, timestamp.body)`, retries for about a day, and keeps the last error on the connection. Addresses on the server's own network are refused in production (`src/lib/safePost.ts`, checked at connect time).
- [x] Portal → Magazin online (`/portal/integrations`): the client picks the platform, gets a key shown once, downloads the plugin with this TMS's address already inside (`/portal/integrations/download/{platform}`, zipped on the fly from `integrations/`, `src/lib/plugins.ts`, `src/lib/zip.ts`) and sees the install steps; connected shops show the last use and the last error, and can be disconnected. The office sees the same list on the client page and can disconnect.
- [x] Shopify (`src/lib/shopify.ts`, tested; routes in `src/app/api/shopify/`): Shopify no longer lets merchants install unlisted apps freely, so each store gets its own custom-distribution app made by CN Deliveries in the Shopify Dev Dashboard. The office saves the store address, Client ID and secret on the client page (secrets sealed with `SESSION_SECRET`); the merchant installs from Shopify's link; we get an expiring offline token (refreshed by itself) and subscribe to new and cancelled orders and to the app's removal. Orders whose shipping rate is named "CN Deliveries" come in by themselves (unpaid → cash on delivery for the amount still due, MDL only). At pickup the Shopify order is marked fulfilled with our tracking link (Shopify emails the buyer), and later steps (out for delivery, failed attempt, delivered) follow as fulfillment events.
- [x] Plugins in `integrations/` (plain PHP 7.4+, ro/ru translations, no libraries): WooCommerce `woocommerce/cn-deliveries/` (WP 6.5+, WC 8+, HPOS; shipping method "CN Deliveries", sends through Action Scheduler, settings tab WooCommerce → Settings → CN Deliveries, webhook `/wp-json/cn-deliveries/v1/status`); PrestaShop `prestashop/cndeliveries/` (1.7.8–9; carrier "CN Deliveries" with PrestaShop's tracking link, webhook `/module/cndeliveries/status`); OpenCart 3 `opencart/upload/` (shipping extension, events, webhook `index.php?route=extension/shipping/cndeliveries/status`). Each sends orders with the CN shipping method automatically after the order is saved (never during checkout), has Send / Send again / Refresh on the order page, cancels when the shop cancels, writes the tracking link where the buyer sees it, and maps Delivered (and pickup on PrestaShop/OpenCart) to the shop's statuses. A status push only changes an order this shop sent with the same tracking number; saved keys are never printed back. All three were checked against the real API (their request bodies accepted, our signatures accepted) and reviewed for security; their PHP tests are not in the repo.
- [x] A key belongs to one shop: `/connect` from another shop address answers `keyInUse` (a staging copy needs its own key).
- Not verified: a real WooCommerce, PrestaShop or OpenCart shop, and a real Shopify store (needs a Shopify Partner account, the server online over HTTPS and its IP in the app's IP allowlist).

## Staff and vehicles (2026-12-10)
The owner asked for a place for the company's people (documents, salaries, leave) and vehicles (documents, inspection, oil change, refuels), with drivers sending their fuel receipts.
- [x] Menu "Firma" (`/company`): Personal and Mașini, a list and a page each (`src/app/(office)/company/`, components in `src/components/company/`). Rules in `src/lib/company.ts` (tested), loading in `src/lib/companyData.ts`, actions in `src/app/actions/company.ts`. Migration `20261210030000_company`.
- [x] Staff: documents (PDF or photos, 10 files and 20 MB together, optional expiry date), leave (28 days a year by default, per employee; calendar days, the number can be corrected), salary per month from a given month on, and each advance, salary, bonus or deduction, with what is left to pay. An employee can be tied to their login.
- [x] Vehicles: inspection (valid one year by default), oil change with the mileage, documents, refuels by month with liters, amount, driver and receipt. Older records are kept; a document replaced by a newer one of the same kind stops asking for attention.
- [x] Courier app: 4th tab "Alimentare" (`/courier/fuel`): receipt photo (required), liters, amount; the vehicle is asked only when there are several. The office can add, correct and delete refuels.
- [x] Dates that run out within 30 days, or already have, are coloured in the lists and shown as one row in "De rezolvat" on the homepage.
- [x] Access: salaries and documents marked "Vede doar administratorul" are for admins; dispatchers see the rest; couriers see only their own receipts. `/api/files` decides by what a file belongs to (`src/lib/fileAccess.ts`, tested) and refuses a file nothing refers to, so a new kind of upload has to be added there.
- [x] Top bar: it was cut off on the right at 1280px in Romanian and more in Russian and English; it now folds in steps (`base.css`).
- [x] Verified in the browser as admin, dispatcher, courier and client: adding, correcting and deleting everything above, refused files, all three languages, office and courier on a phone-sized screen. 166 tests, typecheck and production build pass.
- Not verified: a real phone.

## Courier app, second version (2026-12-11)
The owner found the app too chaotic, so it was rebuilt after the mock-up `public/drafts/14-sofer.html`.
- [x] One look for everybody, whatever design the office uses (`src/app/designs/courier.css`, own `cr-` classes and colours). No design choice in the courier's account any more.
- [x] Five tabs: Livrări (`/courier`), Ridicări (`/courier/pickups`, one row per client and address), Depozit (`/courier/depot`), Bani, Alimentare. Scan and account are in the blue header. Screens opened from a tab have a back arrow that returns to the same place in the list, and their buttons at the bottom.
- [x] One tap for several parcels (`courierBatch`, rules in `BATCHES`): everything at a client, loading the van, unloading it. Only the parcels on the screen are touched; one that changed meanwhile is left alone and reported.
- [x] Delivery in two steps: how they paid, then who received it. "Nu pot livra" saves with one tap on the reason. A failed parcel is closed directly from "De reîncercat": the app writes the new trip and the result together (`courierSteps`, `via` in `changeStatus()`).
- [x] A refused parcel left at the warehouse becomes RETURNING. What the courier left at the warehouse today is listed apart and is not offered for loading again until the next day.
- [x] Stops go by locality, street and house number (`src/lib/routeOrder.ts`, tested). On "Foaie de parcurs" the office can drag them, or move them with the arrow keys; the order is kept per courier and day (`RouteOrder`, migration `20261211000000_route_order`) and is the same in the app, on the printed sheet and in the office views.
- [x] Verified in the browser on a copy of the database, at 320, 375 and 390 px, in Romanian and Russian: delivery with cash and card, second try, failure, client visit, cash left with a client, loading and unloading, taking an unassigned parcel, refuel, offline notice, moving stops. 179 tests, typecheck and production build pass.
- Not verified: a real phone, and the camera scan in the new look.

## Review of the whole app (2026-12-15)
The owner asked for everything to be smooth, easy and intuitive. Eight review passes (driver, dispatcher, money, portal and tracking, logic, two design passes, words) were checked against the code and fixed.
- [x] Access: every office page calls `requireUser(OFFICE_ROLES)`; a server action without a session goes to the action itself, which sends the user to /login. A driver can give cash only to a client whose parcel they carry or delivered in the last 30 days.
- [x] Money: `recordCodTx` refuses more than the COD (`amountTooHigh`) or a COD that is not due; the driver app sends the COD it showed (`codSeen`) and stops if the office changed it meanwhile. Amounts accept `1.640,50`. Undoing a delivery removes its payments that were not handed in yet; undoing "Amânat" clears the new date. Parcels still at the client are not counted as money on the road.
- [x] Statuses: `allowedNext(from, pickedUp)` offers only steps that make sense (no cancel after pickup); "În depozit" from a scan goes through `scanStep`. Courier changes from the list (`assignCourier`, `src/lib/bulk.ts`) are written in history and report the parcels they skipped.
- [x] Editing: a parcel saved by someone else meanwhile is refused (`changedMeanwhile`); fees stay unless client, zone or weight change. Limits on COD, fee, weight, pieces, text length and phone.
- [x] Search (office, portal, CSV) ignores diacritics, matches phones by digits, needs every word, and covers client, shop order number and tracking variants.
- [x] Driver app: actions answer in place with a toast, clear messages when something changed meanwhile, `/courier/find`, returns use the sender's address, a crash or a wrong link shows a page with a way back.
- [x] Office: error and not-found pages, forms keep what was typed after an error, the scan session survives a reload, route sheet with tasks and sender addresses, contrast and 768px layouts, plurals.
- [x] Portal: order draft kept on the device, Enter moves to the next field, problems tab and failure reasons, tracking says when a parcel is late and what to prepare.
- [x] Sheets: one bad row no longer stops the others; repeated rows and new row errors are reported.
- [x] Words: the same term everywhere in ro/ru/en (expediere, adresa de ridicare, plată către client, telefon de rezervă, oficiu), Russian plurals.
- [x] Checked in the browser on a copy of the database: loading the van, a too-large amount refused, delivery with card and signature, undoing the delivery from the office. 231 tests, typecheck and production build pass.
- Not verified: anything shown only when `COMPANY_PHONE` is set, a real phone and camera, live Sheets sync.

## Planning board (2026-12-15)
The owner asked for all drivers and their days on one screen, with an automatic proposal to check and adjust.
- [x] `/planning` ("Planificare" in the menu, every design): the week (drivers × 7 days, parcels per day, leave from Firma → Personal, parcels with no driver) and, under it, the chosen day: a column of parcels with no driver and one per driver, grouped by locality (pickups and returns by client).
- [x] Rules in `src/lib/planning.ts` (tested), loading in `src/lib/planningData.ts`. A parcel is on the day it shows in the driver's app (`planDay`); only parcels still with the client or at the warehouse can move (`isMovable`), the rest count as "deja pornite".
- [x] "Împarte automat" (`proposePlan`): to the driver already going to that client or locality that day, else the one who went there most in the last 60 days unless they would get more than 1.25× an even share, else the one with the fewest parcels. Drivers on leave or switched off get nothing.
- [x] Groups or single parcels move by dragging or "Mută la"; nothing changes until "Salvează planul" (`savePlan` → `planCouriers()` in `src/lib/shipments.ts`), which writes the history and leaves alone a parcel that changed meanwhile. Leaving with unsaved changes asks first.
- Verified on a copy of the database at 1024 and 768 px, ro and ru, Dispecerat and Insula: proposal, drag, "Mută la", save with a conflicting parcel, leave days. 248 tests, typecheck and production build pass.
- Not verified: dragging on a touch screen (the "Mută la" menu works there).

## Login as client, driver or dispatcher (2026-12-19)
The owner asked for three ways to log in: client, driver, dispatcher.
- [x] `/login` starts with a choice "Client / Șofer / Dispecer" (one line under it says what each opens). The page opens on the choice this device used last (cookie `login_as`), so a driver's phone opens on "Șofer"; a first visit starts on "Client".
- [x] Direct addresses for links from cn-deliveries.com: `/login/client`, `/login/courier`, `/login/dispatcher` (anything else is 404).
- [x] Rules in `src/lib/loginDoor.ts` (tested): Client → portal (client accounts), Șofer → courier app (drivers and admin), Dispecer → office (dispatcher and admin). An account that chose the wrong one is not let in: the right one is chosen for it with a message, the email and password stay, one more press of "Intră" is enough.
- Verified in the browser in ro/ru/en, 320 px to desktop: each of the three ways in, admin through Șofer, a dispatcher through Șofer (switched to Dispecer), a wrong password, logging out back to the same choice. 251 tests and typecheck pass.
- Not done: the public site cn-deliveries.com has no button yet; its source is not in this folder, so the three addresses above have to be added there.

## Account security (2026-12-19)
After a security review of the courier app and client portal, the owner asked for its first four points.
- [x] Sign-in limits (`src/lib/passwords.ts`, `src/lib/loginFailures.ts`, table `LoginFailure`): 5 wrong passwords per email or 30 per address in 15 minutes pause signing in, with the minutes left shown. Passwords need 10+ characters and are refused when easy to guess (common, digit runs, the person's email or name).
- [x] Two-step verification with an authenticator app (`src/lib/totp.ts`, RFC 6238 tested; secret sealed with `src/lib/seal.ts`): for everybody who wants it, required for admins in production (or with `REQUIRE_ADMIN_2FA=1`). A code is used once. Sign-in asks for the code after the password (cookie `cn_2fa`, 5 minutes).
- [x] Sessions live in the database (`Session`, `src/lib/sessions.ts`); the cookie carries only its id. `/security` (all roles, linked from each app's account menu): change password, two-step setup, signed-in devices with sign-out per device or all others. A new password or turning two-step on signs out the other devices. Users page: devices count, sign out everywhere, turn off someone's two-step; saving a new password, role or deactivation signs that person out.
- [x] A password the office sets for someone is replaced at their first sign-in (`mustChangePassword`); an admin without two-step is sent to `/security` until it is on.
- [x] Seed: on the live server (`NODE_ENV=production`) the first admin needs `ADMIN_PASSWORD` (checked like any password, changed at first sign-in) and `--demo` is refused. `npm run reset-access -- <email>` for someone locked out (lost phone, forgotten password): one-time password, two-step off, signed out.
- [x] Courier app: someone else's parcel shows only the client, locality, weight and number until the courier takes it; recipient, phone, address, money and notes appear after. Parcels taken from another courier today appear first in "De rezolvat" on the homepage (`src/lib/claims.ts`).
- Verified in the browser on a copy of the database: wrong passwords until the pause, admin forced to set up two-step, code from a generated key, wrong code, signing in with a code, weak and good passwords set by the office, forced change at first sign-in, signing someone out, a deleted session ending the next page load, a courier opening and taking another courier's parcel, the homepage alert. Seed and reset script run in production mode. 262 tests and typecheck pass.
- Checked in ro/ru/en; the QR code decodes to the right `otpauth://` address. Not verified: a real authenticator app on a phone (codes were generated from the shown key).

## Security, second part (2026-12-19)
The owner asked to go on with the review's second priority.
- [x] Public tracking: every parcel has a random `trackKey` (migration `20261219193731_tracking_key`, filled for existing parcels). Links we hand out carry it: label QR, office and portal "public page", the shop API's `trackingUrl` (WooCommerce, OpenCart, Shopify store it). The number alone (typed, or PrestaShop's `/track/@` link) asks for the last 4 digits of the recipient's or backup phone, and answers the same for numbers that do not exist; 5 wrong tries per parcel or 20 per address in 15 minutes pause it (`TrackCheck`, `src/lib/trackLink.ts`, `src/app/actions/track.ts`). Couriers' scanners still read the number from the QR.
- [x] Browser protections on every page and API answer (`next.config.ts`): Content-Security-Policy (only the app's own scripts, styles, images and frames; no framing by other sites), X-Frame-Options, nosniff, Referrer-Policy `same-origin` (tracking keys never leave), Permissions-Policy (camera only), COOP, HSTS in production, no `X-Powered-By`. Not on `public/drafts`.
- [x] The live server stops at start (`src/instrumentation.ts`, worker too, rules in `src/lib/config.ts`) without an https `PUBLIC_URL`, a real `SESSION_SECRET` and an `ENCRYPTION_KEY` different from it. Links are built only from `PUBLIC_URL` there, never from the request's Host headers. `docker-compose.yml` passes both to the app and the worker.
- [x] Shopify secrets and two-step keys are encrypted with `ENCRYPTION_KEY` (`v2.` values, `src/lib/seal.ts`); older `v1.` values made with `SESSION_SECRET` still open.
- [x] CSV export: text starting with = + - @ gets a leading ' so Excel does not run it; phones are written so Excel shows them as typed (`src/lib/csv.ts`).
- [x] Dependencies: `zod` removed (unused), safe fixes applied, `gaxios` and `postcss` pinned to fixed versions with `overrides`, Vitest 5. `npm audit`: 4 high left, all in the Prisma CLI (`effect`, `deepmerge-ts`), which only reads our own config; they go with Prisma 7.
- Verified: production build; the production server refusing to start without the settings and sending the headers; tracking page without key, with a wrong key, with an unknown number, with the key, with a pasted link, wrong and right digits, the pause after 5 tries; label QR decoded with its key; office, design previews and courier scan pages without policy errors. 274 tests and typecheck pass.
- Not verified: the phone camera under the new policy (the test browser has no camera), a real Shopify install.
- Later: Next 16 and Prisma 7 (both major upgrades).

## Security, third part and the server (2026-12-19)
- [x] Photos (delivery, fuel receipts, pictures in documents) and signatures are judged by their bytes, turned upright and written again without EXIF/GPS on the server (`cleanImage()` in `src/lib/uploads.ts`, `sharp`), even when the phone's own resize failed.
- [x] A driver opens a delivery photo or signature only if they took it or the parcel is theirs now (`src/lib/fileAccess.ts`); the office sees all, a client only its own delivered parcels.
- [x] Without a session the middleware turns away any body over 1 MB, or of unknown size (`src/lib/requestLimits.ts`); Caddy stops anything over 25 MB.
- [x] Shop status updates also refuse benchmarking, documentation and NAT64/6to4/Teredo ranges (`src/lib/safePost.ts`).
- [x] Login answers as fast for an unknown email as for a wrong password (checked: dummy compare in `actions/auth.ts`).
- [x] Docker: the app runs as `node` with its code read-only; uploads live in the `uploads` volume; health checks on db and app; the live server refuses the public `cn_local_pw` database password; `.dockerignore` keeps `.git`, `.env*` and dev folders out of the image.
- [x] `deploy/Caddyfile` (HTTPS for `TMS_DOMAIN`, Caddy service in `docker-compose.yml`), `deploy/backup.sh` (daily, encrypted with an age public key, database and uploads, optional copy to another server with rclone, old ones removed), `deploy/firewall.sh` (ufw: SSH, 80, 443 only; SSH keys only; automatic security updates).
- Verified on a copy of the database: large anonymous requests get 413, small ones pass; a driver gets 403 on another driver's photo and 200 on their own; a fuel receipt with GPS data is saved without it. The built image runs as `node`, answers `/api/health`, writes only to uploads, loads `sharp`, refuses `cn_local_pw`. 278 tests and typecheck pass.
- Not verified: Caddy, the backup and the firewall scripts (no server yet; shellcheck passes).

## Keeping personal data 12 months (2026-12-19)
The owner decided: recipients' data is kept 12 months (Law 133/2011).
- [x] Every night at 03:30 (Chișinău) the worker clears parcels closed 12 months ago with nothing done since (`src/lib/retention.ts`): recipient and sender names, phones and addresses, backup phone, notes, the sheet row copy, who received it, courier notes, delivery photos and signatures (files too), and the values of those fields in the change history. Number, dates, locality, weight, money and status history stay. `Shipment.personalDataRemovedAt` (migration `20261219202209_personal_data_removal`) marks them; the worker now mounts the uploads volume.
- [x] Short-lived records go too: tracking checks and failed sign-ins after a day, ended sessions, Sheets sync logs after 12 months.
- [x] Office and portal show "Date șterse" in lists and a note on the parcel; a cleared parcel can no longer be edited or have its label printed.
- Verified on a copy of the database run as of 2027-12-31: all 3256 closed parcels cleared, the 78 open ones untouched, status dates kept, proof files deleted, a second run changes nothing; office page, list, edit redirect and client portal checked in the browser. 302 tests and typecheck pass.
- Not covered: the clients' own Google Sheets and backups (kept 14 days) still hold the data until they are cleared or expire.

## Money and Sheets fixes from the review (2026-12-19)
The owner chose the review's first wave. Decisions: card and transfer payments are paid to the client only after the office confirms them in the bank; a Sheets row changed after import changes its order until pickup, after that only the office is told; a row that disappears never cancels its order.
- [x] Card and transfer COD waits for the bank: `CodPayment.confirmedAt`/`confirmedById` (existing ones counted as confirmed). Client account gives `pending` and `payable` (`src/lib/accounts.ts`, `loadAccounts()`); payouts, "Lasă banii" and the driver's pay screen use `payable`. The COD page lists them to tick and confirm (`BankChecks`); the homepage shows a task; the order shows "waiting for the bank" or the confirmation date; a confirmed payment keeps its amount and method, and undoing the delivery leaves it.
- [x] Paying a client asks for confirmation first (`PayoutForm`: amount, method, IBAN, what is left), and refuses more than can be paid now.
- [x] Sheets: a row's values are kept on its order (`sheetInput`). Before pickup a change is applied through `updateShipment()` (history kind `SHEET`); after pickup the order gets `sheetIssue = CHANGED`, the row a note for the client, the office an alert with the difference and "Am rezolvat"; a missing row gives `REMOVED` (office keeps it: `KEPT`). A row key used again by a finished order makes a new order instead of reusing the old one. Rules in `src/worker/sheets/changes.ts`.
- [x] Driver: after "Nu răspunde"/other failed or refused reason the toast has "Anulează" for 10 s; the driver can take back their own step within 2 minutes (`courierUndo`, `courierCanUndo()`), shown in the office history as tapped by mistake.
- Verified in the browser: bank list and confirm, payout dialog and limit, homepage tasks, sheet alerts and both resolutions, driver undo. 299 tests and typecheck pass.
- Not verified: against a real Google Sheet (no service account yet); the portal's "waiting for the bank" line.

## Review, second wave (2026-12-19)
The owner chose the review's second wave. Decisions: one office design (Dispecerat); words "comandă" for what the office and the client record, "colet" for the box in the driver's hands, "șofer" everywhere, "dvs." to clients and recipients; each closed month gets a numbered statement with a "paid" mark, the tax invoice stays with the accountant; a parcel is flagged after its 3rd failed delivery or 5 days in the depot, nothing goes back on its own; a lost parcel pays no fee and the office writes the compensation.
- [x] Statuses: `LOST` (office only, needs a note; final, no fee, no COD due). The tracking page explains it. On a lost order the office writes a compensation (`ClientEntry` COMPENSATION, one per parcel).
- [x] Stuck parcels (`src/lib/stuck.ts`): 3 failed attempts, or 5 days in the depot since it got there, show in "De rezolvat" after the problems, with the days waiting and "Returnează la expeditor" (→ RETURNING).
- [x] Day close: the office types the cash it counted (`ReceiveCash`); a difference needs a note. `CashHandover.amount` is what was counted, `expected` what the records said; a shortage stays on the driver (`cashHeld().short`) until a later handover includes it (`settledInId`). The COD page shows shortages, each handover's difference and the parcels still in each van.
- [x] Client money: payments received from a client (`ClientEntry` RECEIPT, cash or transfer, never more than they owe in the balance: `checkReceipt()`) and compensations raise the balance; a monthly invoice is paid on its `Statement` and leaves the balance alone; mistakes are cancelled by a reversal row. The account page has the receipt form (open when the client owes us), which first asks what the payment is for: the debt or an unpaid invoice.
- [x] Month close (`src/lib/statements.ts`, `closeMonth()` in `src/lib/clientAccounts.ts`): from the COD page, months close in order once over, for every client at once (`MonthClose`). Each client with activity gets a `Statement` numbered per year (2026/0001) that freezes the month's orders (fee charged, volume price included). Later changes to those orders show as one correction per order at the start of the open months (`clientLedger(..., closed)`), so a closed month never changes; one undone order does not reprice the month's others. Printable statement at `/statements/[id]` (office and the client's own); account page and portal list statements; invoice statements get "Marchează plătit".
- [x] Tracking page: language from the browser when there is no cookie, the amount to pay on delivery while still due, "Azi" when out for delivery, the call box only with `COMPANY_PHONE`.
- [x] Stats moved from "Azi" to "Rapoarte" (`/reports`); "Azi" keeps only the live day. On desktops under 1280px the top bar shows only the logo mark and the "Comandă nouă" icon so the menu fits.
- [x] Glossary applied to the three message files (curier → șofer, expediere → comandă or colet, Russian and English to match, login and security pages in "dvs."); driver app title "CN Șofer".
- Verified in the browser: Rapoarte, month close (balances unchanged, statement page, paid mark), lost order and compensation with its cancellation, a short cash count carried to the driver, "Returnează la expeditor"; test data restored after. 329 tests and typecheck pass.
- Not verified: the client portal's statement list and the driver app after the word changes (not opened); printing to PDF.

## UX review and controls (2026-12-21)
- [x] Own controls instead of the browser's: dates (`src/components/DateInput.tsx`, `Calendar.tsx`, `DayButton.tsx`, typed or picked, always dd.mm.yyyy), searchable lists (`Combobox.tsx`), both on `usePopover.ts`; styles in `src/app/designs/controls.css`. One tab style (`StatusTabs.tsx`) and one switch style (`.ui-seg`).
- [x] Header search shows orders and clients while typing (`/api/search`). New order: the phone number finds an earlier recipient and warns about an order still open to them (`/api/recipient`; a client gets only their own orders).
- [x] "Azi": tasks by category with their action in the row (`src/components/home/TaskBoard.tsx`). Overdue rule in `src/lib/late.ts`: delivery day passed, or with the driver since an earlier day; also a tab and a mark in the orders list.
- [x] Orders list on phones: rows read like cards, filters behind a button. Bulk changes tell the reason for each parcel; "Pierdut" only from the order's page.
- [x] `/cod`: what is due now first, bank checks grouped by day with search, the period report below. The counted cash starts empty.
- [x] Driver: day progress, a call button in each row, "Lasă până la" never above the cash held, no refresh without a connection (`useLiveRefresh.ts`).
- [x] A delivery date or driver changed meanwhile by a colleague is no longer overwritten (`scheduleChanged`). Labels: one per piece, numbered 1 / 3. Tracking no longer shows a delivery day that has passed.
- [x] Hydration errors on slow connections (React bug, fixed only from Next 16): page content goes through `PageSlot.tsx` and `OfficeShell` is a client component. Do not put `{children}` of a layout directly inside an HTML tag.
- Verified on a copy of the database: 340 tests, typecheck, production build; office, driver and portal screens in ro/ru/en.
- Not verified: real phone, label printer.
- Open, needs the owner: COD taken at the office is booked on the parcel's driver; prepaid COD on a parcel not delivered has no refund step; a bank confirmation cannot be undone; drivers are signed out exactly 14 days after login.

## Weak signal (2026-12-21)
- [x] A form sent again because its answer got lost is recorded once: a driver's step on a parcel, cash left with a client, a refuel, a client's new order. Every try carries the same one-time key (`src/lib/sendKey.ts`, `useSendKey.ts`); `keepSend()` writes it to `FormSend` in the transaction that saves the form, and `answerOnce()` (`src/lib/formSend.ts`) gives a repeat the first answer. The same key with other content is refused and the screen shows what was saved. Keys are deleted after 90 days (`removeOldRecords()`). Migration `20261221212509_form_sends`.
- [x] A parcel's photo, signature, receiver name, receipt number, reason and note stay on the phone (IndexedDB, `src/components/courier/useParcelDraft.ts`, rules in `src/lib/parcelDraft.ts`) until the save succeeds, together with the key. A draft belongs to one driver and one step of the parcel, and is dropped after 3 days. The client portal keeps the key with its order draft.
- [x] After "the parcel changed meanwhile" the driver's screen really reloads: closing the sheet used to cancel the reload (`reloadUnderSheet()`).
- Database tests: `src/lib/formSend.db.test.ts` runs the real actions, only with `TEST_DATABASE_URL` set to a migrated copy of the database (never `cn_tms`); without it they are skipped.
- Verified in the browser on a copy of the database, with answers lost on purpose: delivery with cash, photo and signature, failed attempt, cash left with a client, refuel, portal order; a reload in between. 368 tests, typecheck and production build pass.
- Not verified: real phone (iPhone storage, camera reload).
- Still open: loading and unloading several parcels, and the office's own forms, have no one-time key.

## Without signal (2026-12-21)
Agreed with the owner: steps on a parcel already with the driver work without signal (delivered with money, photo and signature, failed, refused, other day, on hold); taking a parcel from another driver, cash left with a client and actions on several parcels need signal.
- [x] Phone: unsent steps wait in IndexedDB (`src/lib/outbox.ts`, wiring in `src/components/courier/outbox.ts`) and are sent in the order they were made, by themselves while the app is open or with "Trimite acum" (`UnsentBar.tsx`). The lists, counts, day progress and cash show them at once (`src/lib/unsent.ts`). A step can be taken back until the first try to send it. No sign-out while something is unsent, nor without signal.
- [x] Server: `POST /api/courier/step` → `takeStep()` (`src/lib/courierStep.ts`). A step sent late keeps the time it was made (`StatusEvent.createdAt`, with `arrivedAt` next to it). If the amount, driver or status changed meanwhile, nothing on the parcel changes and the step waits as a `LateStep`. Migration `20261221230000_late_steps`.
- [x] Office: "De verificat" on Azi, both versions side by side on the parcel page (`LateCheck.tsx`), decision through `settleLateStep()` in `src/lib/shipments.ts`: the driver's version undoes the office's steps made meanwhile (they stay crossed out), or the parcel stays as it is and the step remains in its history. `/cod` says how much of a driver's cash is from such steps.
- [x] The app opens without signal: `public/courier-sw.js` keeps the tabs and the day's parcel screens (addresses, phones, amounts) for one driver and one day; the list comes from `pagesToKeep()` in `src/app/courier/day.ts`. The server is always asked first, for 4 seconds. Deleted on sign-out, when the server asks to sign in, for another driver, and when the app is first opened the next day. Only in production builds.
- Verified in the browser on a copy of the database with a production build, the server stopped or frozen: opening the app and a parcel, delivering, reopening with unsent steps, automatic sending, slow answer saved once, taking back, amount / status / driver changed meanwhile and both decisions, depot actions with unsent steps, sign-out; ro/ru/en. 426 tests, typecheck and production build pass.
- Not verified: real phones (Android and iPhone, installed on the home screen).

## Next.js 16 (2026-12-21)
- [x] Next 15.5.29 → 16.5.3, next-intl 4.17, React 19.3. `src/middleware.ts` is now `src/proxy.ts` (same rules) and `proxyClientMaxBodySize` replaces `middlewareClientMaxBodySize`. Dev and production builds use Turbopack; `npm run dev:webpack` is the fallback.
- [x] The hydration errors on slow connections are gone: with the page HTML sent in late pieces, Next 15 with the old page frames broke 9 of 96 pages, Next 16 none. `PageSlot` stays, but is no longer needed for this.
- `next dev` does not write into `AGENTS.md` (`agentRules`, `agentUpgrade` off in `next.config.ts`); this also turns off Next's own security upgrade reminders.
- Gotchas: a file path built at run time needs `/* turbopackIgnore: true */`, or the build copies the whole project folder (`uploads/`, `secrets/`) into `.next/standalone`. An `<img>` in a not-found page is preloaded on every page unless it is `loading="lazy"`.
- Verified on a copy of the database, with the code of 2026-12-22 (`33485c2`): 470 tests, typecheck, production build; sign-in for each role, 375 access checks, 64 pages in ro/ru/en, uploads, labels, 400 page loads without hydration errors; driver app with the server stopped, a delivery without signal sent once, nothing kept on the phone after sign-out; the Docker image starts, migrates and passes the same access checks. The dev server was checked in ro on the code of 2026-12-21.
- Open, was there before the upgrade: when the server accepts the connection but never answers, tapping a parcel or a tab in the driver app loads forever instead of showing the kept screen after 4 seconds. `public/courier-sw.js` takes every change of screen for a refresh: "refetch" is at the top of `next-router-state-tree` only for a refresh.
- Not verified: real phones.

## Money fixes from the test round (2026-12-22)
- [x] Undoing "Pierdut" cancels the order's compensation in the same step (`undoTx()`), also when the driver's version wins in "De verificat". Entries are reversed through `reverseEntry()` (`src/lib/clientEntries.ts`).
- [x] A COD payment is never raised above the COD (`paymentOverCod`). On a delivered order a corrected COD takes its one payment with it (`checkCodChange()`), unless the cash was handed in or the bank confirmed it; the edit form says so while typing. Before delivery the COD cannot go below what was collected.
- [x] An order blocked before pickup can only be confirmed, picked up or cancelled (`allowedNext()`), so no return is charged. The driver sees the sender and "Am ridicat coletul"; a warehouse scan picks it up first.
- [x] Client portal: a payment cancelled in a later month stays in both months, as on the statements (`withoutCancelled()`).
- [x] Zones: a locality of another zone moves only after a tick that names its zone and price (`placeLocalities()`); it keeps its name.
- [x] Salaries: the months an employee was hired and left in are owed by calendar days worked, nothing before or after (`salaryMonths()`).
- Database tests: `src/lib/corrections.db.test.ts` (with `TEST_DATABASE_URL`, like the others).
- Verified on a copy of the database: 452 tests, typecheck, production build; each fix in the browser, ro/ru/en, desktop and phone width.

## Client portal, shops and forms from the test round (2026-12-22)
- [x] Monthly statement: the client can open it (`/statements` in `CLIENT_PAGES`), from the list (now on wide screens too) and beside the month shown. On phones the date sits under the entry and the balance under the amount; paper is unchanged.
- [x] A lost parcel is under "Probleme" in the portal until its compensation is recorded (`portalTabWhere()`).
- [x] Sheets: a wrong phone stops the row with `invalid_phone` in the status column; an order that already has that phone keeps following its row.
- [x] An order corrected in the shop: `PUT /api/v1/shipments/<trackingNo>` and the same `externalRef` sent again (`updateFromShop()`), Shopify's `orders/updated`. Applied until pickup, then shown to the office as "changed", like the sheet; the shared rules are in `src/lib/sourceChanges.ts`. An order cancelled here is not made again.
- [x] Plugins 1.1.0 (WooCommerce, PrestaShop, OpenCart) send changes of orders already sent and show a refused one on the order. Shops must install the new version; Shopify stores must be connected again to get the new webhook.
- [x] No page break after the last label. "Comandă nouă" keeps its words from 1180px (Russian from 1280px).
- [x] A delivery day in the past is refused on every form and in "Amânat"; an order whose day has passed can keep it (`dayPassed()`).
- [x] Amounts over 10.000.000 MDL are refused by `parseMDL()`; a new client and its zone prices are saved together or not at all.
- Verified on a copy of the database: 470 tests, typecheck, production build, each point in the browser; the plugins against a simulated shop, not a real one.

## The recipient changes the delivery, signatures for cash and returns (2026-12-22)
- [x] Tracking page: the recipient picks another day (the next 10 working days, Monday to Friday), another address in the same locality, or leaves the driver a message of up to 200 characters. Rules in `src/lib/recipientChange.ts`, saved at once by `changeByRecipient()`. Another locality goes through the office, since it can change the price.
- [x] Once the driver has set out only a message is taken; blocked, refused, returning and closed parcels take nothing. At most 5 changes. After a failed attempt the page asks when to come back, and the chosen day makes the order "Amânat".
- [x] The page never shows the address or the message back, only that they were noted. The office sees them under "Azi" and in the order's history, the driver on the list and on the parcel (with a warning that the label may have the old address), the client on the order. The route sheet has the message.
- [x] Cash left with a client and returns need the name and signature of who takes them (`src/lib/clientVisit.ts`, `checkSigned()`); one signature covers all the returns of a visit. The name from last time is filled in. Signatures are in the client's account, in the portal and on the returned order. They need signal, like before.
- [x] The signature and name for cash are removed 12 months after the payment (`src/lib/retention.ts`).
- [x] Driver app: an open sheet's step in the phone's history is kept in `sheetStep` (`src/components/courier/history.ts`), because Next's router writes over `history.state` after a save. Before, going back after "Lasă bani" took two taps.
- Not asked for a signature: cash paid from the office and "Returnat" set by the office. Public holidays are not left out of the days offered.
- Verified on a copy of the database: 506 tests, typecheck, production build; each point in the browser, phone and desktop width, tracking page in ro/ru/en, the driver app also without signal.

## Phase 3 — Clients & recipients
- [x] Public tracking page (built early, see design pass)
- [x] COD payouts & monthly statements (office side, see Client accounts)
- [x] Client portal (see above)
- [x] Online shop plugins and API (see Online shops)
- [ ] Telegram + Viber notifications, SMS later

## Phase 4 — Deploy
- [x] Docker Compose, Caddy HTTPS, encrypted backups, firewall script (`deploy/`)
- [ ] VPS, DNS for `TMS_DOMAIN`, first run of `deploy/firewall.sh` and the backup cron

## Open items / waiting on owner
- Google Cloud service account JSON (needed for the Sheets sync).
- Local DB runs in Docker (`docker compose up -d db`). `npm run dev` applies pending migrations first (`predev`), so Claude can migrate by restarting the preview server; the first-time seed (`npm run db:setup`) must run from a normal terminal (the Claude sandbox can't reach local ports or the Docker socket).
- Phone testing on the office Wi-Fi: http://<Mac IP>:3000/courier (dev server prints the Network URL).
- Google Sheets sync is not yet tested against a real sheet (needs the service account).
- Local DB contains demo data (Demo Shop SRL, Demo Print Agency, couriers Ion/Vasile, 3 test shipments). Reset with `npx prisma migrate reset` before real use.
- Label + tracking page phone number: set `COMPANY_PHONE` in `.env`.
- On the server set `PUBLIC_URL` (https), `SESSION_SECRET` and `ENCRYPTION_KEY` (two different random strings, keep a copy of the second) and `POSTGRES_PASSWORD`: it does not start without them. Also `TMS_DOMAIN` and `BACKUP_AGE_RECIPIENT` (the private backup key stays off the server).
- Owner: check who the Google Sheet is shared with (only the service account and the office).
- List of localities per zone (seeded with a starter list; owner can extend it in settings).

## Log
- 2026-11-16: Requirements gathered, plan approved, prices confirmed (60/70/90 MDL + 4 MDL/kg over 5 kg). Scaffolding started.
- 2026-11-16: Phase 1 code written. Decisions during build: labels are an HTML print page instead of pdf-lib (pdf-lib standard fonts can't render ș/ț or Cyrillic); auth is a small jose+bcrypt cookie session instead of Auth.js; locale is stored in a cookie (no /ro /ru /en URL prefixes); weights stored in grams, money in bani. Unknown localities leave the zone empty and the dashboard flags them.
- 2026-11-17: Local Postgres via Docker; initial migration `20261116000000_init`. Browser verification done; fixed: empty COD/weight rejected as invalid, field widths in filter/bulk bars, dates now shown in Europe/Chisinau time.
- 2026-11-17: Phase 2 courier app built and verified. Decisions: delivery requires receiver name + photo or signature; couriers can't set CONFIRMED/CANCELLED; only cash (not card/transfer) is handed over, and the office confirms it; uploads stored on disk in UPLOAD_DIR, served only to logged-in staff via /api/files.
- 2026-11-17: Design/usability pass (see section above). Fixed: signature pad could drop a stroke when pointer capture failed; label QR pointed at a page that didn't exist.
- 2026-11-17: Redesign pass (see section above). Decisions: brand follows cn-deliveries.com blue with a new parcel mark; statuses keep distinct colours but one badge style; office toasts bottom-right, courier toasts top; sidebar becomes a drawer below 1280px so the shipments table always fits; added `sonner`, `vaul`, `@fontsource-variable/onest`, `@fontsource-variable/jetbrains-mono`.
- 2026-11-24 — Installed the user-level `$swarm` skill for parallel subagent work and verified local discovery.
