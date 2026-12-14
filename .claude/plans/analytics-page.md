# Analytics page — OUT OF SCOPE for the MVP and demo (shelved, not deleted)
Decided not to build: the MVP gets an alert signal on the nav icons instead (`nav-alerts.md`). Kept here in case it returns.
Checked against the Notion Project Scope, Notes and Decision Log (#17, #18, #19, #22, #24). Where they differ from my first draft, the Decision Log wins and the plan below follows it.
Branch `analytics-page`, off `home-page`. Scope: "Analytics/metrics page" with on-time delivery, cost per unit, carrier performance index, freight audit accuracy, freight spend, carbon footprint, shipment patterns, and route scenarios and forecasts. Mockup: `Analytics.dc.html` in https://claude.ai/artifact/MPtTE2jufMA22zyFebiD6B (a guideline). The largest of the three.

## What it is
A read-only page of **performance over a period** (7 days, 30 days, 90 days, year), each figure compared with the period before. It reads closed, delivered and paid records, which stay in the database for this.

## Proposed
- **Route and access:** `/analytics`, nav after Financials. **Operations Management and Accounting Management** (the managers who act on these figures); everyone else gets the placeholder.
- **Period toggle** and "vs the period before" on every tile. Times are bucketed in the viewer's zone (the browser sends it).
- **Six tiles:**
  - **On-time delivery rate:** shipments delivered on or before the date promised (the accepted bid's ETA, Decision #17), over all delivered in the period.
  - **Transportation cost per unit:** carrier cost (each carrier invoice split over its shipments by weight, as invoices already do) over the packed units delivered.
  - **Carrier performance index:** per carrier, a score out of 100 from on-time rate and audit accuracy.
  - **Freight audit accuracy:** carrier invoices received in the period that were matched without a discrepancy, over all received.
  - **Freight spend:** carrier cost in the period, **by mode** (bars).
  - **Carbon footprint:** estimated CO2e in the period, **by mode** (bars).
- **Charts:** the daily on-time rate (line, with the target), spend and carbon by mode, a **carrier table** (index, on time, audit, change), and a **shipment patterns** grid of lanes against weekdays, darker for more. Drawn as plain SVG, no chart library, each with a table or a text summary beneath it.
- **Route scenarios and forecast** is a **second phase**. Decision #22 settles its sources: **Open-Meteo** for real weather (no key; its CC BY 4.0 credit shown on the page), **OpenRouteService** for routing, and **seeded traffic forecasts**. In the demo each visitor's database is a clone (Decision #24), so forecasts are fetched once for the deployment and kept (15 minutes), not per visitor, to stay inside the free rate limits. Phase 1 leaves the section out and says so on the page.
- **Cache:** the figures are derived from finished work and change slowly, so they are cached 15 minutes per period and zone, and cleared by writes to shipments, carrier invoices or invoices.

## Data these need, and what is missing
- **"The date promised"** (Decision #17: OTD is measured against the accepted bid's quoted ETA) is not kept: a shipment's estimate moves when it is delayed, so measuring against it would hide delays. Bidding is out of scope for the demo, so the nearest thing is the estimate set **when the carrier is first assigned**. Proposed: shipments gain `promised_delivery_at`, written once when a carrier and an estimate are both first set and never changed afterwards; the seed fills it. OTD compares `delivered_at` with it; shipments without one are left out and counted.
- **Damage rate** (in the mockup's index) isn't recorded anywhere. Proposed: the index uses on-time rate and audit accuracy only, until damage is recorded.
- **Audit accuracy** needs "matched without a discrepancy". Decision #18 has the audit compare an invoice with the accepted bid within a tolerance Accounting owns; bids and that tolerance are not built. Proposed for now: of the carrier invoices received in the period, those whose amount was never corrected (the audit log holds each correction's reason) and that are not now flagged (the "discrepancy found" status) or disputed. The tolerance setting joins the Billing section of Configuration when bids exist.
- **Carbon** (Decision #19: analytics only, our own calculator, activity-based: weight x distance x emission factor) needs distance, which isn't stored. Proposed: shipments gain an optional `distance_km` (the OpenRouteService lookup fills it when it is built, Decision #22; the seed fills it for the demo). The factors per mode are taken from the published **GLEC / DESNZ** tables named in the Notes page, kept in one named list in code with their source; I'll copy the exact figures from those tables rather than use remembered ones. A shipment without a distance is left out and the tile says how many were.
- **Cost per unit** divides by packed units (pallets, crates, boxes, single items), which are not alike. Proposed: also show cost per pound beside it, since a pallet and a box differ.

## Testing plan
**Database:** `distance_km` is optional and never negative; `promised_delivery_at` is optional.
- The shipments API writes `promised_delivery_at` once, when a carrier and an estimate are first both set, and a later change of either leaves it alone.

**API (end-to-end)**
- Access: Operations Management and Accounting Management; others 403.
- Each tile for a period, against a hand-worked set of shipments and invoices: on-time rate (on time, late, exactly on time, no promise left out and counted, not yet delivered left out, deleted left out), cost per unit and per pound (an invoice shared across orders), audit accuracy (corrected, flagged, disputed, clean), spend and carbon by mode, with the period before.
- Carbon: a shipment with no distance is left out and counted; each mode's factor.
- Carrier table: index from on-time and audit, sorted best first, change against the period before; carriers with no delivered shipments left out.
- Patterns: shipments by lane and weekday in the zone asked for (a shipment sent late on a Friday in Portland is Saturday in Tokyo), over the period.
- Daily series for the on-time chart has a point for each day, including days with nothing.
- Bad period or zone: 400. Cached 15 minutes per period and zone, cleared by a shipment or invoice write; a period or zone never mixes with another's.

**UI (given/when/then)**
- Nav by role; tiles with their change in words and an arrow, not colour alone; the period toggle reloads everything.
- Charts have a text or table equivalent; the carrier table sorts as given; the patterns grid labels each cell's count.
- Empty period ("No deliveries in this period"), failed load, a tile saying how many shipments lacked a distance.
- Scenarios section is absent, with a line saying it is coming.

## Build
- **Data:** `shipments.promised_delivery_at` and `shipments.distance_km`; seed with distances and enough delivered shipments over the last 90 days to make the page meaningful (older delivered orders spread out, a few late).
- **API:** `AnalyticsService` with a SQL query per tile; `GET /analytics?period=&timeZone=`. Shares the carrier-cost query with invoices.
- **UI:** `pages/AnalyticsPage.tsx`, `pages/analytics/` (tiles, series chart, bars, carrier table, patterns grid); uses the `analytics` icon.

## To confirm
1. On time measured against a `promised_delivery_at` kept when the carrier is first assigned (standing in for the accepted bid's ETA, since bidding is out of scope)?
2. The index from on-time rate and audit accuracy only, for now?
3. Audit accuracy as defined for now (the bid tolerance waits for bids), and a `distance_km` on shipments for carbon, with factors from the GLEC / DESNZ tables?
4. Cost per unit with cost per pound beside it?
5. Scenarios and forecast left for a later phase, using Open-Meteo, OpenRouteService and seeded traffic as Decision #22 says?
6. Operations Management and Accounting Management only?
