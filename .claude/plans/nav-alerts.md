# Nav alerts — agreed, tests next
Branch `nav-alerts`, off `financials-page`. Decision #23: problems are flagged through status, with no notifications or toasts. This is that flag in the nav: a small signal on the **Financials, Shipments and Orders** icons saying how many records need attention. Replaces the shelved Home, Analytics and Reporting pages.

## What the user sees
- A **dot** at the corner of the page's icon, in the collapsed rail and beside the label in the expanded one. No dot when nothing needs attention. No number.
- Not colour alone (Decision #37): a dark dot with a light ring, and the link's accessible name says it ("Shipments, needs attention"). Nothing pops up and nothing makes a sound.
- Only for pages the user can open, and only for those three pages.

## What counts (proposed, to confirm)
| Page | Counts | Same as |
|---|---|---|
| Financials | invoices (both kinds) that are **overdue, flagged, blocked or disputed**, each counted once (agreed: blocked and overdue are included) | the four tiles, without double counting |
| Shipments | **delayed or flagged** shipments | the two tiles |
| Orders | **flagged** orders (closed ones never count) | the Needs attention list |
Paid, closed and deleted records never count.

## How it stays current
- One request, `GET /alerts`, for the user's own pages; read when the app opens, again every **5 minutes** while the tab is visible, when the tab regains focus, and straight after a save or delete on Financials, Shipments or Orders (so the badge drops as you clear things).
- Never cached: it follows live status. It is a few `count(*)` queries on indexed columns. The API still sends counts (the dot needs only whether it is above zero) so the tests can check exactly what is counted.
- A failed request leaves the old badge as it was and says nothing.

## Testing plan
**API (end-to-end)**
- Roles: each count appears only if the role can open that page: Warehouse gets Shipments only; Dispatcher Shipments and Orders; Customer Service Shipments and Orders; Operations Management and both Accounting roles all three (Orders read-only for Accounting); no session gets 401.
- Financials: overdue, flagged, blocked and disputed counted once each (an invoice both overdue and flagged is one), both kinds; paid and deleted left out; the boundary of a deadline.
- Shipments: delayed and flagged; delivered, pending and deleted left out.
- Orders: flagged only; closed, fulfilled and deleted left out.
- Counts equal the pages' own: the same set of records as the tiles and Needs attention list.
- Status changes show on the next read; nothing is cached.

**UI (given/when/then)**
- A dot on each of the three icons for roles that can open them, when its count is above zero; none at zero; none on other nav items; no number anywhere.
- The link's accessible name says it needs attention; collapsed and expanded rail both show the dot.
- It refreshes every 5 minutes while the tab is visible, when the tab regains focus, and after saves and deletes on those pages; a failed refresh keeps the last state.
- No request for pages the user can't open; no polling while the tab is hidden.

**Existing tests that change:** Shell and nav tests (badges, accessible names).

## Build
- **API:** `AlertsService` reusing `FinancialsService.counts`, `ShipmentsService.counts` and the orders attention query (a count-only version, so it doesn't fetch rows); `GET /alerts`.
- **UI:** an `AlertsProvider` beside the auth provider holding the counts, `useAlerts()` with `refresh()`, and a `NavDot` in the nav rail; the three pages call `refresh()` after their writes.
- **Seed:** nothing new (the seed already has overdue, flagged and delayed records).

## Agreed
1. Blocked and overdue count with the flags.
2. A dot, not a number.
3. Operations Management sees the Financials dot though it can only read.
4. Refresh every 5 minutes, since a change on those pages refreshes it too.
