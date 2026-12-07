# Documents page — agreed; tests awaiting approval
Branch `documents-page`, off `carriers-page`. Overall plan: `ui-pages.md`. Mockups: `Documents.dc.html`, `DocumentModal.dc.html`.

## Testing plan
**Database**
- A document needs a known type and status, and gets a created date; the file link is optional.
- Types owned by a carrier need a carrier; types owned by a client need a client.

**API (end-to-end)**
- Reading and editing: the five operations-department roles only.
- Each row has its readable ID, company name and kind (client or carrier).
- Filters: type and ID together (ID matches part of it, ignoring case); company name (part, ignoring case); pages of results with totals; newest first.
- Counts for Requested, Awaiting processing and Flagged, ignoring deleted rows.
- Edit refuses an unknown type, status or company, and a company of the wrong kind for the type.
- A status changed outside Pacer shows at once; other outside changes after 24 hours; edits at once.

**UI (given/when/then)**
- Nav entry and route by role.
- Tiles with counts; table of ID, type, company (with kind), status, created; empty, no-match and failed-load states.
- Filtering by type and ID, or by name; using one clears the other; Previous and Next.
- The ID is a link to the file only when there is one; following it doesn't open the modal.
- Clicking a row opens the modal: ID (not editable), type, company, shipment (not editable), upload area saying files aren't available, status.
- Changing the type offers the matching companies; saves only what changed; errors; a failed save keeps input; counts update after saving.

**Existing tests that change:** `documents-and-finance.spec.ts`, `test/support/resources.ts`, `resources.e2e` (reads limited by role), cache and nav tests.

## Build
- **Data:** add `created_at`; make `url` optional; fix `type` and `status` to named lists; rename "shipment label" to "shipping label"; check the owner matches the type.
- **ID:** a prefix for the type plus the internal id: BOL-, POD-, INS-, LBL-, PKL-, CPW-.
- **API:** role guards on reads and writes; filtered, paged list with company names; counts. Document details are cached 24h; status is read every time; filtered lists and counts aren't cached. Remove the delete route.
- **UI:** `pages/DocumentsPage.tsx`, `pages/documents/`; summary tiles, status pills, pagination, filters.
- **Nav:** Documents after Shipments.
- **Seed:** new types and statuses, no file links (the demo has no files).

## Agreed
These override anything above.
- Statuses and tiles: Requested, Flagged, Blocked. No "awaiting processing" or "processed".
- The ID's prefix follows a corrected type; the number stays.
- There is an Add button, disabled in demo mode. The code shows and explains that it would store the file in S3.
- No delete. 10 documents a page. Shipment is shown, not editable.
- Every document has one status: Requested, On file, Flagged or Blocked. Tiles: Requested, Flagged, Blocked.
- Add reuses the edit dialog. Outside demo mode, saving creates the record and calls a stand-in storage function that stores nothing and returns no link; the browser checks the file but sends only its name and type.
- The filter fields wait briefly after typing before asking the server (so typing doesn't use up the rate limit).

## Feedback applied to the tests
- Everyone may read documents (every role is operations or accounting), so reading has no role check; only the operations roles add or change them. Accounting sees a read-only dialog.
- Company search finds a company by any of its words, or several.
- Creating or editing a document shows on the next read of a cached list.
- There is no delete route; it isn't tested.
- Warehouse sees no Clients or Carriers; Customer Service sees no Carriers.
