# Carriers page — done
Branch `carriers-page`, off `clients-page`. Overall plan: `ui-pages.md`. Mockups: `Main.dc.html`, `CarrierModal.dc.html`.

## Testing plan
**Database**
- Preferred defaults to false; modes, routes and service levels default to empty.
- Unknown modes, service levels or rate units are refused; amounts can't be negative.

**API (end-to-end)**
- Edit: Operations Mgmt and Dispatcher only; reading stays open to any signed-in user.
- Edit refuses: blank name or contact fields, bad email, blank route, unknown mode, service level or unit, negative amounts, a rate without a unit.
- The list gives each carrier's shipments sent this year and its latest shipment; none for a carrier without any; deleted shipments ignored.
- Edits show on the next read; changes made outside Pacer within 15 minutes; shipment figures at once.

**UI (given/when/then)**
- Nav entry and route by role.
- Table: carrier with SCAC and a star when preferred, contact, modes (two, then "+N"), basic pricing, shipments this year, last shipment; empty and failed-load states.
- Clicking a row, or Enter on the name, opens view mode with everything: contact, all modes, service levels, routes, pricing, notes, registration number, shipment figures.
- Edit switches to the form: change contact, modes, service levels, add and remove routes, pricing, notes; mark and unmark preferred; saves only what changed; errors; a failed save keeps the input; Cancel returns to view mode.
- Accounting roles: view mode only, no Edit.

**Existing tests that change:** `test/support/resources.ts` (new fields, write roles), cache tests (carriers, 15 min), nav tests.

## Build
- **Data:** add `preferred`, `scac`, `modes`, `routes`, `rate`, `rate_unit` (mile, container, kg, cwt, move), `minimum_charge`. Keep `service_levels` and the USDOT/MC number.
- **Fixed lists:** modes are Road FTL, Road LTL, Reefer, Drayage, Rail intermodal, Ocean FCL, Ocean LCL, Air. Service levels are ground, expedited, air, ocean, freight forwarding (the current sample values).
- **API:** write guards, validation, a list with shipment figures, `cached` with a 15 min TTL (figures not cached).
- **UI:** `pages/CarriersPage.tsx`, `pages/carriers/`; money field and multi-select chips; reuse the wide `Modal` and clickable rows.
- **Nav:** Carriers after Clients.
- **Seed:** new fields.

## Agreed
- No Add button; the API's delete route is removed.
- Duplicate names are refused.
- Routes, pricing and notes are optional. No em dashes: a missing price reads "Not set", no shipment "None".
- "Shipments this year": this carrier's shipments (from the `shipments` table) sent since 1 January.
- Last shipment: "ORD-<order id>-<shipment id>" with its date.
- Table order: preferred first, then by name.
- SCAC is optional (an airline may have none), 2–4 letters, saved in capitals.
- `carrier_number` and `carrier_number_type` are renamed `fmcsa_number` and `fmcsa_type`; both stay required.
- International codes are left out for now.
- Name, SCAC and registration number aren't edited in the UI (not in the mockup).

## UI check changes (agreed)
These override anything above.
- Only a preferred carrier is labelled; no "Not a preferred carrier".
- Service levels: Standard, Expedited, Same-day, Threshold, White glove, and for air Deferred, Express, Express direct. A migration maps ground, expedited and air, and drops ocean and freight forwarding.
- No notes about surcharges.
- Escape while editing does what Cancel does.

## With the Shipments page (done)
- "Shipments this year" is now "Shipments": the carrier's active shipments, those not yet delivered. Details say "Active".
- "Last shipment" (ORD-<order>-<shipment>) links to the shipment, at /shipments/<id>, from the table and the details.
