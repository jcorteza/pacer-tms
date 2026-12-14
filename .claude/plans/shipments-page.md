# Shipments page — mostly agreed (planning split and route entry still open)
Branch `shipments-page` (to create), off `viewer-time-zone`. Mockups: https://claude.ai/artifact/8DvWzs1gYoKuFFbAtuedEg (`Shipments`, `ShipmentDetail`, `ShipmentDetailFlag`, `ShipmentBidding`); the mockup is a guideline. Financials waits for this page.

## In this chunk
1. Listing and filtering shipments.
2. Planning shipments from an order (splitting its items).
3. Assigning a carrier.
4. Linking a shipment to a carrier invoice.
5. Route stops and the pickup location.

**Left out for now** (in the mockup, not asked for): bidding, the label-scan flow timeline, "flag for ground team", current location, the Warehouse pages. Times show in the viewer's zone. A shipment is numbered ORD-<order>-<shipment>, as on Carriers.

## Decided
- Each shipment carries **one item** (Decision Log #26). The weight is the item's weight times the shipment's count, in pounds.
- A carrier invoice covering shipments of several orders is split across them **by shipment weight** (for Financials).

## Proposed (to confirm)
- **Statuses:** pending (planned, not yet picked up), in transit, delayed, flagged, delivered. "Incoming" and "arrived" are warehouse states from scans and belong to the Warehouse pages, so they're not set here. Tiles: Delayed and Flagged, as filters.
- **Planning:** the page lists orders with no shipments or items still unplanned, earliest requested delivery first. "Plan shipments" on an order suggests one shipment per item line (count = the ordered quantity). A dispatcher can split a line into several shipments by count, but the counts for an item must add up to the ordered quantity before the plan is saved. The order's `shipments planned` then shows on Orders.
- **Mode:** a shipment has a mode from the carriers' list (Road FTL, Road LTL, Reefer, Drayage, Rail intermodal, Ocean FCL, Ocean LCL, Air).
- **Carrier:** a dispatcher assigns one whose modes include the shipment's mode; the carrier's contact shows. No bidding.
- **Pickup location:** one of the company's warehouses (warehouse codes).
- **Route stops:** an ordered list of stops, each with a label and coordinates, typed in by the dispatcher (no mapping service in the demo). Reordering or replacing the list is a reroute.
- **Carrier invoice link:** from a shipment, pick one of its carrier's incoming invoices (or clear it). Done by Accounting Operations and Accounting Management; others see it read-only.
- **Roles:** Operations Management and Dispatcher plan, assign and set route; Customer Service, Accounting and Warehouse roles read. Shipments is today in the nav for everyone, which stays.
- **Delete:** API only, with a reason for the audit log (as agreed for shipments).

## Testing plan
**Database**
- A shipment has a known status and mode; its count is above zero; stops are ordered per shipment, each with a label and valid coordinates; a carrier invoice link must belong to the shipment's carrier.

**API (end-to-end)**
- Reads open to every signed-in role; plan, assign, route and delete limited as above; the invoice link to Accounting.
- List: newest or earliest delivery first, 10 a page; each row has number, status, mode, carrier and contact, pickup, destination, estimated delivery; filters by status and mode in any combination; counts for Delayed and Flagged follow the mode filter.
- Planning: suggests one shipment per item; creating validates that counts per item equal the ordered quantity, that every item is covered, and that nothing is planned twice; refuses another client's items. The order's shipment figures follow.
- Assigning a carrier refuses one that doesn't offer the mode. Setting a pickup warehouse, replacing the route stops (order kept, coordinates checked). Linking and clearing a carrier invoice, refused for another carrier's invoice.
- Status changes by role; delete needs a reason, which is logged.
- Status shows at once; other details cached 24h; writes show on the next read (and clear the Orders and Carriers caches that show shipment figures).

**UI (given/when/then)**
- Nav and the page for every role; plan/assign/route controls only for those who may.
- Orders waiting for a plan, with the suggested split; creating the plan; the order then drops out. Tiles as filters, mode and status filters, table, paging, empty and failed states; dates in the viewer's zone.
- Opening a shipment: items, pickup, route stops, carrier and contact, carrier invoice, status; assign a carrier (only matching ones offered), edit stops, link an invoice; errors and failed saves keep input.

**Existing tests that change:** shared resource and cache tests, nav tests, Orders (shipment figures), Carriers (shipments and last shipment link).

## Build
- **Data:** shipments gain `mode`, `pickup_warehouse_id`, named statuses; new `shipment_stops` (shipment, position, label, latitude, longitude); constraint tying the carrier invoice to the shipment's carrier.
- **API:** `/shipments` list with filters and counts; plan suggestions and creation per order; guarded edits; delete with reason.
- **UI:** `pages/ShipmentsPage.tsx`, `pages/shipments/`; reuses tiles, filters, pagination and the wide dialog.
- **Carriers:** "Shipments" counts active shipments and "Last shipment" links here. **Orders:** shipment rows link here, "Plan shipments" opens the planner.
- **Seed:** modes, pickup warehouses, stops, carriers matching modes, invoice links so Financials amounts calculate.

## To confirm
1. The status list and tiles above.
2. Planning: one shipment per item line, splittable by count, and counts must add up. Or something different?
3. Route stops typed in with coordinates, pickup from the warehouses list.
4. Who assigns, plans and links (roles above).

## Agreed so far
- 1: statuses and tiles as proposed (pending, in transit, delayed, flagged, delivered; Delayed and Flagged tiles).
- 3: the pickup location is chosen from the warehouses.
- 4: roles as proposed.
- 2: split by items and counts. Route stops are entered by address and looked up with OpenRouteService (coordinates stored; off in demo mode, with typed coordinates as the fallback).
- Still open: how items are packed (below).

## Packaging (agreed)
The seed doesn't reflect how goods ship: a shipment holds 20 to 199 of an item, in one "pallet" or "crate" picked by the shipment's index, not by the item, and its weight is the items alone.
- **An item is the unit as it ships.** Items gain a `container`: box, crate, pallet or alone. Small goods are listed as the case, crate or pallet they travel in, big goods ship alone. The item's weight and dimensions are those of the whole packed unit, packaging included.
- A shipment's `container` is copied from its item when it is planned; the dispatcher doesn't choose it. Its count is the number of those units. Its weight is count times the item's weight.
- **Wording:** the UI builds the label from the table, never from the description: "1 pallet", "2 crates", "10 boxes", and for "alone" just the count ("10"). The description says what's inside and never names the container.
- Seed: every item is revised to be a shippable unit with a sensible container, description, weight and size; shipment counts become small numbers of units.

## As built, and the follow-ups
- Planning dialog: shipments are numbered across the order; each item shows its description, where it is stored now and the route from there to the destination; no SKU. Delivered shipments need a reason (audit log) to become active again, with a hint saying why; Orders has the same hint.
- **Caching:** unfiltered pages and a shipment's details are cached 24 hours with the status read as it is now. Filtered lists, the counts and the orders awaiting a plan are never cached. Writes, and changes to clients, carriers, addresses, items, warehouses and carrier invoices, clear it.
- **Links:** /shipments/<id> and /orders/<id> open the record. Linked from Carriers (last shipment), an order's shipments, Documents (shipment), Clients (latest order) and a shipment's order (for roles that may read orders).
- **Still to do:** the address lookup for route stops (OpenRouteService).
