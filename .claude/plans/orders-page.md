# Orders page — built, awaiting UI check
Branch `orders-page`, off `documents-page`; Financials follows it. Mockups: the Orders artboards in https://claude.ai/artifact/MPtTE2jufMA22zyFebiD6B (`Main.dc.html`, `OrdersAddOrder.dc.html` and tablet versions), Decision Log #38.

## Decided
- Keep the current order statuses: open, in progress, closed, fulfilled, flagged.
- An order stores only its **destination** (a saved shipping address of the client). Where goods are picked up, and the route, are shipment details, which can differ by item.
- No Route column, no pick up site, no ETD anywhere. "What happened" becomes the order's Note.
- The table has an **estimated delivery** column. It starts empty, and until someone sets it the table shows the requested delivery date in its place (marked as requested). A dispatcher sets it later, for example when a customer service representative took the order. Only Operations Management and Dispatcher can set it. The date the client asked for ("Requested delivery") is in the dialog.
- No Review button: every row is clickable and opens the order in the shared dialog.
- Orders show as ORD-<id>. Seen by Operations Management, Dispatcher and Customer Service, who may also add them.
- Deleting an order, shipment or document needs a reason, and is API only. Documents get that delete route too.
- Weights show in pounds.

- The order's items live in a table of their own, `order_items` (order, item, quantity), not a column: the database then checks that each item exists, that an item appears once per order and that a quantity is above zero, and can answer which orders include an item. (JSON columns suit the clients' contacts, which point at nothing else.)
- Estimated delivery is optional. Lists show the requested delivery in its place until someone sets it; only Operations Management and Dispatcher can.

## Caching
Same approach as Documents: what the page shows is cached 24 hours and cleared by any write through Pacer, except what changes outside it.
| What | Cached? |
|---|---|
| An unfiltered page of orders: number, client, destination, dates, note | 24h; cleared by any order write |
| An order's details: items, client, address | 24h, same clearing |
| Status | Never: read each time |
| Shipments shipped of total, and an order's shipments | Never: read each time |
| Searches, filters, the needs attention list | Never: they depend on status and shipments |
| Client, address and item names shown on orders **and** on documents | The order and document caches are also cleared when a client, carrier, shipping address or item is changed, so a rename shows at once |

## The audit log, destination and dates
- A delete's reason is for the audit log only: it's saved on the log's delete entry (`reason`) and nowhere on the order or document. It's required, up to 100 characters, as everywhere the log has a reason.
- The order stores a reference to its shipping address (`delivery_address_id`), which must be one of the client's. The API sends the address itself (id, nickname, address, city, state, ZIP); the page words it, as "Store 14 · 1180 Alder St, Portland, OR".
- Delivery times are real moments (`timestamptz`) with a date and a time, shown in the viewer's own time zone. See "After the fourth check".
- An item line's weight is its quantity times the item's weight, in pounds, worked out and not stored.

## After the first check
- **Closed orders** are left out of everything on the page: the list, the search, the filters and Needs attention. They stay in the database for the Analytics page, and an order's own details can still be read.
- **Order of the list:** from the earliest requested delivery to the latest, orders wanted the same day in the order they were added. Needs attention uses the same order.
- An order closed outside Pacer drops off the page as soon as it's read, though its page is cached.

## After the second check
- Sample data makes sense: only an open order can still lack an estimated delivery. Fulfilled and closed orders have one, and a fulfilled date.
- Orders have a fulfilled date. Pacer sets it when the status changes to fulfilled, keeps it when an order is closed, and clears it if the order goes back to being worked on. Nobody sets it by hand. The dialog shows it.
- Removed copy: the Needs attention caption, "Order number is assigned on save." and "Shipments are planned after the order is saved." The page description says the list runs from the earliest requested delivery.

## After the third check
- No closed date is used anywhere, and the unused `closed_at` column is dropped (migration `drop_order_closed_at`).
- Accounting Operations and Accounting Management may read orders (Orders is in their nav, order numbers can link to it). They can't add or change them: no Add order or New client buttons, and the dialog is read-only with no Save.
- Moving an order from fulfilled back to open or in progress needs a reason (up to 100 characters), kept in the audit log only. The dialog shows a "Reason for reopening" field when that change is chosen.
- Page descriptions don't name Larkspur Freight; only the header does.
- Any button or link holding an icon lines it up with its text (one shared style).
- In All orders the heading is on the left, and the search and filter buttons on the right.

## Later, with the Shipments page
A shipment's route is stored as an ordered list of stops, each with its coordinates (and a label, so a stop can be shown as a place or address). Coordinates are better than addresses for this: a reroute swaps the list, and the map draws from it. Pickup location also lives on the shipment. None of this is built on the Orders page.

## The dialog (add, and the same one to view or edit)
- Client (existing only), with "Create new client instead"; client reference (optional, in the dialog only).
- Ship to: the client's saved addresses, with "Add shipping address".
- Requested delivery.
- **Items:** what the client ordered, as lines of SKU, description, quantity and weight in pounds (the item's weight times the quantity, not stored), with "Add item". The inventory items already exist. The new `order_items` table stores one row per line: the order, the item and the quantity (for example order 12, item MHG-2210, 24). Nothing stores that today, and shipments don't exist yet when the order is added. Later, planning splits these lines into shipments, each taking one item.
- **Shipments:** a read-only table (shipment number, item, quantity, status) filled in once shipments are planned. Until then a placeholder says shipments haven't been planned and are planned on the Shipments page.
- Note and status, editable once the order exists, and the estimated delivery for the two roles above.
- "Order number is assigned on save."

## Testing plan
**Database**
- An order needs a client, a delivery address of that client, a requested delivery date and a known status; the client reference is optional.
- Order items need a real item and a quantity above zero, and an item appears once per order.

**API (end-to-end)**
- Roles: the three roles may read and add; others get 403.
- One list, newest first, 10 a page: each row's ORD number, client, destination, estimated delivery, status, shipments shipped of total, note.
- Filters: Open, Flagged, No plan; search by order number, client name or destination; any combination. Needs attention lists flagged orders oldest first. Counts follow the filters.
- An order's details include its items and its shipments.
- Adding: needs a client, an address of that client, a requested delivery date and at least one of that client's items; refuses the rest; assigns the number.
- Editing: status, note, requested delivery and client reference change; the rest don't. Setting the estimated delivery is for Operations Management and Dispatcher; Customer Service is refused (403). A new order has none, and lists show the requested delivery in its place.
- Delete requires a reason, which is logged; documents get the same.
- Status always current; other details cached 24h; writes show on the next read.

**UI (given/when/then)**
- Nav entry and route by role.
- Needs attention, table, search, filters, paging, empty and failed states.
- Every row opens the dialog: details, items, shipments or the placeholder; editing the note and status.
- Add order: errors; addresses follow the client; Add shipping address on the spot; Add item; the order appears. "Create new client instead" opens the Clients dialog and the new client can be chosen (hidden for roles that may not add clients).

**Existing tests that change:** `test/support/resources.ts`, database, cache and nav tests; the Documents page's API tests (delete with a reason).

## Table columns
- **Needs attention:** order, client, status, note, estimated delivery. Flagged orders, oldest first.
- **All orders:** order, client, destination, estimated delivery, status, shipments ("2 of 3 shipped" or "Not planned").
- Search covers the order number, client name and destination. Filters: All, Open (not closed or fulfilled), Flagged, No plan.

## Build
- **Data:** orders gain a delivery address; the PO column becomes the optional client reference; named statuses; new `order_items`.
- **API:** combined list, needs attention and counts; order details with items and shipments; guarded create and edit; delete with reason.
- **UI:** `pages/OrdersPage.tsx`, `pages/orders/`; reuses the shared dialog, filters, pagination and the Clients dialog.
- **Nav:** Orders after Shipments. Order numbers link here from Documents and Financials.
- **Seed:** delivery addresses, order items, notes on flagged orders.

## After the fourth check: dates and times in the viewer's time zone
Branch `viewer-time-zone`, off `orders-page`. The point: whoever works an order or shipment must read every time on their own clock, to know what has to happen when and whether they are behind. So every date and time Pacer shows is a real moment (`timestamptz`) shown in the **viewer's** zone (the browser's), never the destination's, the warehouse's or UTC.

**Audit of where dates show**
- Already the viewer's zone, date only (kept: a created or sent date needs no time): Clients "Latest order", Carriers "Last shipment", Documents "Created".
- Orders requested and estimated delivery: were calendar days at noon UTC, shown by UTC day. **Changed** to a date and time in the viewer's zone. The order's Fulfilled moment also gains its time.
- Schedule and Team: shifts and time off are read on each warehouse's clock by design (a shift is "8 to 4 at that warehouse"), and time off is calendar days. **Not changed here**; flagged for a decision.

**Build**
- Delivery fields hold the exact moment sent: the API accepts an ISO timestamp with an offset and refuses a bare date or a time with no offset.
- `dateTimeLabel` ("19 Nov 2026, 2:00 PM PST") and helpers to move between a moment and a date-time input in the viewer's zone; `noonUtc`, `calendarDay` and `calendarDayLabel` are removed.
- Add order and the dialog use date-and-time inputs. Seed times are working hours, not noon UTC.
- No schema migration: the columns are already `timestamptz`.

**Tests:** API stores the exact moment, refuses a date with no time or no offset, orders same-day deliveries by time; helpers are checked in Tokyo and New York; UI shows the same moment differently per viewer zone and sends the exact moment.
