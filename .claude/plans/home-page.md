# Home page — OUT OF SCOPE for the MVP and demo (shelved, not deleted)
Decided not to build: the MVP gets an alert signal on the nav icons instead (`nav-alerts.md`). Kept here in case it returns.
Checked against the Notion Project Scope and Decision Log (#23, #33, #35, #37). Decision #23 said landing pages were deferred and that alerts are **flags via status in the overviews, possibly a flagged-updates panel on a home page, and no notifications or toasts**; this page is that panel, now that you want a Home.
Branch `home-page`, off `reporting-page`. The scope has no Home page; the mockup is "Network overview" in direction A, Field Light (Decision #33; https://claude.ai/artifact/3TBGP7XHadDSRtbz1rXSZC). It is an early direction that still shows vehicles and PCR numbers, and its header search and icon names (Routes, Fleet, Docks) predate Decision #35 (no search in the header; the nav is the design system's), so it is a guideline for layout only. It is the page the app opens on, so it should tell each person what needs them today.

## What it is
A one-screen **overview for the signed-in user's roles**: what needs attention across the pages they can open, each with a count that links to that page already filtered, plus the shipments in motion.

## Proposed
- **Nav:** Home first, for everyone; the app opens on it (it replaces "the first page the user can see").
- **Greeting and date:** "Good morning, Josephine" and today's date, in the viewer's zone.
- **Tiles**, each only for pages the user can open, each a link to that page **filtered**:
  - Shipments: In transit, Delayed, Flagged.
  - Orders: Flagged, Awaiting a plan (orders with items still to ship).
  - Documents: Requested, Flagged, Blocked.
  - Financials: Blocked, Flagged, Disputed, Overdue (with the amount overdue).
- **Needs attention** (the flagged-updates panel of Decision #23; status shown by icon and words as well as colour, #37; no notifications or toasts): the most urgent dozen items across what the user can see, most urgent first: overdue invoices (longest first), flagged shipments and orders with their notes, delayed shipments (longest first). Each links to its record (`/shipments/<id>`, `/orders/<id>`, or Financials filtered to it).
- **Shipments in motion:** the six with the soonest estimated delivery: number, destination, carrier, status, estimate in the viewer's zone, linking to the shipment.
- **Tiles link with filters:** Documents, Shipments, Orders and Financials read a starting filter from the address (`/documents?status=flagged`), so a tile and a person clicking the same tile on the page itself land in the same place.
- **No time-range toggle:** every figure is the state now (what needs action), which is what a home page is for; trends belong on Analytics. (The mockup's Today/7/30 toggle is left out.)
- **Not cached:** the counts follow live status. One request, `GET /home`, which assembles what the roles may see from the existing queries.

## Testing plan
**API (end-to-end)**
- Any signed-in role may read it; the response holds only what the roles may see: Warehouse sees Shipments and Documents but no Orders or Financials figures; Accounting sees Shipments, Orders (read), Documents and Financials; Dispatcher sees Shipments, Orders and Documents but not Financials.
- Each count equals the matching page's own count, ignoring closed orders, paid invoices and deleted rows.
- Needs attention: ordering and the cap of twelve; only records the user may see; ties break by age.
- Shipments in motion: six, soonest estimate first, only not-delivered and not-pending ones.
- Status changes show at once.

**UI (given/when/then)**
- Home is first in the nav for every role and is where `/` goes.
- Tiles by role (a table of roles against tiles); a tile is a link to its page with the filter in the address; the page opens with that filter chosen.
- Needs attention and shipments-in-motion rows link to their records; empty states ("Nothing needs attention"); failed state; dates in the viewer's zone.

**Existing tests that change:** nav and Shell tests (Home first, landing page), pages that gain a starting filter from the address (Documents, Shipments, Orders, Financials).

## Build
- **API:** `HomeService` composing the counts already built (`ShipmentsService.counts`, `DocumentsService` counts, `FinancialsService.counts`, orders attention and unplanned); `GET /home`.
- **UI:** `pages/HomePage.tsx`, `pages/home/`; reuses the tiles, status pills and `RecordLink`. Starting filters read with `useSearchParams` on the four pages.
- **Seed:** nothing new.

## To confirm
1. Home for everyone, first in the nav, replacing the "first visible page" landing?
2. The tiles and lists above, or different ones for particular roles (for example Warehouse Management also wants who is on shift)?
3. No Today/7/30 toggle, as above?
