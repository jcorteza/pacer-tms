# Orders page — updated, not yet agreed
Branch `orders-page`, off `documents-page`; Financials follows it. Mockups: the Orders artboards in https://claude.ai/artifact/MPtTE2jufMA22zyFebiD6B (`Main.dc.html`, `OrdersAddOrder.dc.html` and tablet versions), Decision Log #38.

## Decided
- Keep the current order statuses: open, in progress, closed, fulfilled, flagged.
- No stored route: routes may stop at several warehouses. The order holds where it is picked up and where it goes.
- No ETD anywhere. "What happened" becomes the order's Note.
- No Review button: every row is clickable and opens the order in the shared dialog.
- Orders show as ORD-<id>. Seen by Operations Management, Dispatcher and Customer Service, who may also add them.
- Deleting an order, shipment or document needs a reason, and is API only (no delete button). Documents get that delete route too.

## What the mockups show
- **Needs attention:** orders that need a look, oldest first.
- **All orders:** search, a filter row, table, "Showing N of M", paging.
- **Add order dialog:** client (existing only) with "Create new client instead"; client reference (optional); pick up from; ship to (the client's saved addresses) with "Add shipping address"; deliver by; an items table (SKU, description, quantity, weight) with "Add item"; "Shipments are planned after the order is saved"; "Order number is assigned on save."

## Gaps with the data, and my proposals
| Mockup | Today | Proposal |
|---|---|---|
| Pick up from, ship to | No origin or address on orders | Add both to the order |
| Items on the order | None (a shipment holds one item) | New order items table: item and quantity |
| Client reference, optional | `po`, required | Rename to client reference, optional |
| Deliver by | Requested delivery date | Same |
| ETA | Estimated delivery date | Same, "Not set" until shipments are planned |
| Status pills (delayed, exception…) | Open, in progress, closed, fulfilled, flagged | Open: dashed clock. In progress: arrow. Fulfilled: check. Closed: grey. Flagged: dark with alert |
| Needs attention (delayed or exception) | — | Flagged orders, oldest first, with their Note |
| Filters All / Open / Delayed / No plan | — | All / Open / Flagged / No plan |
| Route column | — | Pick up from and Ship to as separate columns |
| Weight in kg | Items are in lbs | Show lbs |

## Testing plan
**Database**
- An order needs a client, pick up site, a delivery address of that client, a deliver-by date and a known status; the client reference is optional.
- Order items need a real item and a quantity above zero.

**API (end-to-end)**
- Roles: the three roles may read and add; others get 403.
- One list, newest first, 10 a page: each row's ORD number, client, pick up site, ship to, ETA, deliver by, status, shipments shipped of total, note.
- Filters: Open, Flagged, No plan; search by order number, client, site or city; any combination. Needs attention lists flagged orders oldest first. Counts follow the filters.
- Adding: needs client, site, an address of that client, a deliver-by date and at least one item, all items the client's; refuses the rest; assigns the number.
- Editing: status, note, deliver-by and client reference change; the rest don't.
- Delete requires a reason, which is logged; documents get the same.
- Status always current; other details cached 24h; writes show on the next read.

**UI (given/when/then)**
- Nav entry and route by role.
- Needs attention, table, search, filters, paging, empty and failed states.
- Every row opens the order dialog: details, items, shipments with their numbers and statuses; editing the note and status.
- Add order: errors; addresses follow the client; Add shipping address on the spot; Add item; the order appears. "Create new client instead" opens the Clients dialog and the new client can be chosen (hidden for roles that may not add clients).

**Existing tests that change:** `test/support/resources.ts`, database, cache and nav tests; the Documents page's API tests (delete with a reason).

## Build
- **Data:** orders gain pick up site and delivery address, client reference replaces PO, named statuses; new `order_items`.
- **API:** combined list, needs attention and counts; guarded create and edit; delete with reason.
- **UI:** `pages/OrdersPage.tsx`, `pages/orders/`; reuses the shared dialog, tiles, filters, pagination, the Clients dialog and the document filter pattern.
- **Nav:** Orders after Shipments. Order numbers link here from Documents and Financials.
- **Seed:** pick up sites, addresses, items and notes on flagged orders.

## To confirm (recommended)
1. **Pick up and ship to:** shown as two columns instead of "Route".
2. **Items:** a new order items table, since the dialog lists them.
3. **"Requested ETD"** in the Add order dialog: remove it, leaving only Deliver by.
4. **Filters:** All, Open (not closed or fulfilled), Flagged, No plan.
5. **Editing after creation:** only status, note, deliver-by and client reference, since items and sites feed shipments.
6. **Client reference:** optional, as in the dialog; the existing PO column becomes it.
