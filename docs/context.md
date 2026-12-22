# CN Deliveries TMS — Business context & decisions

Source of truth for any AI agent or developer joining the project. Keep it updated when decisions change.

## The company
- **CN Deliveries** — https://cn-deliveries.com/ — courier/delivery company based in **Chișinău, Moldova**.
- Customers: e-shops, physical stores, individuals, marketing/print agencies that deliver printed materials to businesses, and other companies that send parcels or documents.
- Currency: **MDL (lei)**.
- Current size: **< 50 parcels/day, 1–3 couriers**.

## What we are building
A small, in-house **TMS (Transport Management System)**, started on localhost and later deployed to a cheap VPS.
Clients currently place orders in **Google Sheets — one sheet per client**. The TMS imports those rows automatically and writes back the tracking number and status.

## Users (all four planned, built in phases)
1. **Office / dispatchers**: enter orders, assign couriers, update statuses, record COD, print labels.
2. **Couriers** (phone, PWA): daily route, scan QR, mark delivered/failed, capture proof + COD.
3. **Clients** (portal): create and track their orders, see statements.
4. **Recipients**: public tracking page by tracking number.

## UI languages
**Romanian (default), Russian, English** — every UI string goes through `messages/{ro,ru,en}.json`.

## Delivery statuses (agreed: "full set")
Main flow: `NEW → CONFIRMED → PICKED_UP → AT_WAREHOUSE → OUT_FOR_DELIVERY → DELIVERED`
Exceptions:
- `FAILED_ATTEMPT` with reason (no answer, recipient absent, wrong address, no money, other) → back to warehouse / out for delivery again
- `POSTPONED` (recipient asked for another date)
- `ON_HOLD` / Blocked with reason (damaged, address unclear, unpaid, other)
- `REFUSED` → `RETURNING` → `RETURNED` (back to sender). Since 2026-11-21 `RETURNED` can also be set directly from failed attempt, refused, at warehouse, blocked or postponed, when the parcel goes straight back to the sender; `RETURNING` stays for a return that takes time. `RETURNED` is not `CANCELLED`: the parcel was picked up and came back.
- `CANCELLED` (only before pickup)

Reasons are stored separately from the status. Every status change is recorded as a `StatusEvent`. The allowed transitions live in `src/lib/status.ts`.

## Money
- **COD (cash on delivery / ramburs) is common**: couriers collect the parcel value from the recipient for the client, and CN Deliveries pays it back to the client.
- COD payment methods a courier can record:
  - cash with fiscal receipt (store the receipt number)
  - cash without receipt
  - card (POS terminal)
  - bank transfer / MIA instant payment
- **Delivery fee payment**, set per client: either a **monthly invoice** to the client, or **deducted from the COD** before paying the client.
- A shipment with COD > 0 cannot be marked DELIVERED without a recorded COD payment.
- Clients are paid only COD that was actually collected. A failed, blocked, refused, returned or cancelled parcel brings no COD, so nothing is owed to the client for it (agreed 2026-11-22). Its COD stops counting as "to collect" (`COD_NOT_DUE` / `codDue()` in `src/lib/status.ts`) and counts again when the parcel goes out for delivery again.

### Client accounts (agreed 2026-12-08)
- An order enters its client's account when it is delivered or returned. A **returned parcel costs the same delivery fee** as a delivered one.
- CN Deliveries also keeps **1% of the COD collected** on delivered orders (editable per client). Returned parcels do not pay it, because nothing was charged to the recipient.
- Clients on "deducted from COD" are owed COD − delivery fee − 1%. Clients on "monthly invoice" are owed the full COD, and the delivery fees and 1% go on the month's invoice.
- A courier reimburses a client from the cash they collected. If it is not enough, the rest comes from the office.

## Pricing (confirmed by owner)
| Zone | Base price |
|---|---|
| Chișinău | **60 MDL** |
| Suburbs (Chișinău suburbs) | **70 MDL** |
| Rest of Moldova | **90 MDL** |

Plus **4 MDL for each kg above 5 kg** (round partial kg up). Formula:
`fee = (clientOverride ?? zone.basePrice) + max(0, ceil(weightKg − 5)) × 4`
**Monthly volume price (confirmed by owner, 2026-12-08):** from **151 orders a month**, a client pays **55 MDL in Chișinău and 65 MDL in the suburbs**. The two zones are counted together, and the price applies to all of that month's orders in them, including the first 150. Rest of Moldova is neither counted nor discounted. Counted orders are the charged ones (delivered and returned). Every order gets 5 MDL off (60 → 55, 70 → 65), also one with a price typed by hand, and the lower price shows wherever the order's fee does. Extra kg and a client's own lower price stay as they are.
Zones and prices are editable in settings, and individual clients can have their own price per zone.

## Courier app (phase 2, built)
- Mobile web app at `/courier`, installable on the phone home screen. Its look is fixed and does not follow the office's design choice.
- Stops go by address; the office can change the order for a day on the route sheet (Foaie de parcurs), and the courier sees the same order.
- Proof of delivery: receiver name **plus** a photo or an on-screen signature (at least one).
- Cash left with a client and returns given back: name **and** signature of who takes them.
- The recipient can change the day or the address (same locality) and leave the driver a message on the tracking page, until the driver sets out; then only a message.
- Couriers set only field statuses (picked up, at warehouse, out for delivery, delivered, failed attempt, postponed, on hold, refused, returning, returned). Confirming and cancelling are office-only.
- Cash handover: the courier sees cash in hand; the office confirms receipt on the COD page. Card and transfer payments go straight to the bank and are not handed over.

## Client portal (phase 3, built; agreed with the owner 2026-12-08)
- At `/portal`. Accounts are created by the office; a client sees only their own orders and money.
- An order sent by a client arrives as NEW and the office confirms it.
- The client can change or cancel an order until the courier picks it up (NEW, CONFIRMED).
- The fee comes from the locality and weight; a locality that is not in the list gets its fee from the office.
- After delivery the client sees who received the parcel, when, the photo and the signature. Staff names and office notes are never shown.

## Staff and vehicles (built; agreed with the owner 2026-12-10)
- Dispatchers see staff documents and leave; only the admin sees salaries.
- Salary is a monthly amount plus each payment made (advance, salary, bonus, deduction), and the month shows what is left to pay.
- Leave is kept as periods with the days left, 28 days a year unless set otherwise for the employee.
- Fuel is always paid with the company card, so a refuel never changes the cash a courier hands over.

## Dispatch scheduling
- The office can choose Today, Tomorrow, or a calendar date and assign a courier when entering an order or opening a received order, including orders imported from Google Sheets.
- Delivery dates follow Chișinău time. An open order enters its courier's daily route on the scheduled day and stays there if overdue. Orders without a date are eligible immediately.
- Planificare (agreed 2026-12-15): the week of every driver and a board of one day. "Împarte automat" proposes drivers by where they usually go, without overloading anyone and skipping drivers on leave; the office checks, moves and then saves. Drivers see nothing until it is saved.

## Labels
100×150 mm label with barcode + QR (tracking number, recipient, phone, address, COD amount). Also a daily courier manifest.

## Public tracking (built)
`/track/<tracking no.>`, opened from the label QR code. Deliberately shows no recipient name, phone or street because tracking numbers are sequential and guessable.

## Out of scope on purpose
Live driver map, route optimization and auto-dispatch: competitors have them, but they are overkill for 1–3 couriers and < 50 parcels/day. Revisit if volume grows.

## Notifications (phase 3)
Telegram (free bot; recipient subscribes from the tracking link) and Viber (paid per message through a provider). SMS later.

## Hosting
- Now: localhost on the owner's Mac.
- Later: a cheap VPS (e.g. Hetzner CX22, 2 vCPU / 4 GB, ~€5/mo) with Docker Compose + Caddy HTTPS + daily DB backups. That's far more than this volume needs. Scale by resizing the VPS or moving to managed Postgres.

## Phases
1. **Office** — orders, statuses, couriers, zones/pricing, COD, labels/manifest, Google Sheets sync, dashboard.
2. **Courier PWA** — `/courier`.
3. **Client portal + public tracking + COD payouts/statements + Telegram/Viber notifications.**
4. **Deploy** to the VPS.

See `docs/progress.md` for the current state.
