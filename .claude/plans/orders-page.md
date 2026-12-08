# Orders page — proposed, not yet agreed
Branch `orders-page`, off `documents-page`; Financials then follows it. Mockups: the Orders artboards in https://claude.ai/artifact/MPtTE2jufMA22zyFebiD6B (`Main.dc.html`, `OrdersTablet.dc.html`), Decision Log #38.

## What the mockup shows
- **Needs attention:** delayed or exception orders, oldest first: order, client and route, status, what happened, ETD, a Review button.
- **All orders:** search (order, client or site), filter All / Open / Delayed / No plan, table of order, client, route, ETD, ETA, status, sub-shipments ("2 of 3 shipped", or "Not planned"), paging.
- **Buttons:** New client (the Clients add dialog) and Add order (a dialog, whose design isn't in the mockup; per #38 it has an add-shipping-address button).

## Gaps between the mockup and the data
| Mockup | Database today |
|---|---|
| Route, "Central DC → Store 14" | Orders have no origin or destination; shipments carry the delivery address |
| ETD | Orders have a requested and an estimated delivery, no departure |
| Status: pending pickup, in transit, delayed, exception, delivered | Orders: open, in progress, closed, fulfilled, flagged |
| "What happened" | No field |
| Sub-shipments "2 of 3 shipped" | Counted from the order's shipments |

## Testing plan
**Database**
- Orders need an origin site, a delivery address of the client's, a departure and delivery estimate, and a known status; PO numbers can repeat across clients but not within one client.

**API (end-to-end)**
- Roles: who sees and who adds orders.
- One list, newest first, 10 a page, each row with its ORD number, client, route, ETD, ETA, status and shipments shipped of total.
- Filters: Open, Delayed, No plan; search by order number, client name or site; any combination.
- Needs attention: delayed and exception orders, oldest ETD first.
- Counts follow the filters. Status always current; other details cached 24h.
- Adding: needs a client, PO, site, address of that client, dates in order; refuses the rest.
- Delete requires a reason, logged.

**UI**
- Nav entry and route by role.
- Needs attention, table, search, filters, paging, empty and failed states.
- Add order: errors; address choices follow the client; adding a shipping address on the spot; the order appears.
- New client opens the Clients dialog and the new client can be chosen.
- Review opens the order's dialog.

## Build
- **Data:** add origin site, delivery address, departure estimate and a short "what happened" note; named order statuses.
- **API:** a combined list and counts, needs-attention list, guarded create and edit, delete with reason.
- **UI:** `pages/OrdersPage.tsx`, `pages/orders/`; reuses tiles/filters/pagination from Documents and the Clients dialog.
- **Nav:** Orders after Shipments; order numbers become links from Documents and Financials.
- **Seed:** new fields, spread-out statuses.

## Open questions (recommended defaults)
1. **Statuses:** the five in the mockup, replacing the current set. "Open" means not delivered; Delayed and Exception also feed Needs attention.
2. **Route:** the order stores an origin site and a delivery address, chosen when adding it. Shipments use the address by default.
3. **Departure:** a new `ETD` field on the order, alongside the existing delivery estimate (ETA).
4. **What happened:** a short note on the order, shown for delayed or exception orders.
5. **Who sees Orders:** Operations Management, Dispatcher and Customer Service; Warehouse roles and Accounting don't. Who adds: the same three.
6. **Review:** opens a read dialog (details, shipments with their numbers and statuses) with the note and status editable; real shipment handling belongs to the Shipments page.
7. **Order numbers:** ORD-<id>. Documents and Financials show them as links to this page.
8. **Deleting:** API only, with a required reason.
