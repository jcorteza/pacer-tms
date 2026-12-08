# Financials page — on hold until Shipments is built
Branch `financials-page` (to create), off `viewer-time-zone`. Overall plan: `ui-pages.md`. Mockups: `Financials.dc.html`, `InvoiceModal.dc.html`. Times show in the viewer's zone, like every page except Schedule and Team.

## Decided
- Tiles filter the list, styled exactly like Documents (no outer "Invoice status" container); counts follow the other filters.
- Seen by Operations Management, Accounting Operations and Accounting Management. Accounting adds and changes invoices; Operations Management reads. (To confirm below.)
- **Reference** column replaces Order. For an outgoing invoice it is the client's order (ORD-12). For an incoming invoice it is the carrier's shipments, worded with their order (ORD-12-34), so it points at orders too. Incoming invoices link to shipments through the shipment's existing carrier invoice link, which the Shipments page will set; until then the reference reads "None".
- Outgoing amount is **calculated**: the carrier cost of the order (the amounts of the carrier invoices on its shipments) plus a **markup percentage** that an Accounting Manager sets in Configuration. It is not typed in.
- Statuses. Outgoing: drafted, finalized, sent, blocked, flagged, payment received, partial payment received, disputed. ("Blocked" also covers waiting on the carrier's invoice.) Incoming: unprocessed, flagged, validated, processed ("blocked" is outgoing only).
- Delete: API only, with a reason for the audit log. No Reporting button. Accounting contact: outgoing uses the client's (or its contact person); incoming the carrier's new accounting contact (or its contact).

## Testing plan
**Database**
- Client invoices need a number, a deadline and a known status; incoming invoices a known status and a deadline; a carrier can't send the same invoice number twice.
- Communications belong to exactly one invoice, incoming or outgoing.
- Carriers can have an accounting contact. The markup is one value, never negative.

**API (end-to-end)**
- Financials reads: Operations Management and both Accounting roles; writes: the Accounting roles; others 403.
- One list of both kinds, newest first, 10 a page: direction, status and company-name filters in any combination; each row has direction, number, company, reference, status, date, deadline, amount.
- Counts of Blocked, Flagged and Disputed that follow direction and company filters, ignoring status.
- Markup: only Accounting Management sets it; Accounting Operations and Operations Management read it.
- Adding an outgoing invoice: needs a client and one of its orders; the amount is the order's carrier cost times (1 + markup), drafted; refused while no carrier invoice covers the order (nothing to calculate from); gets the next number (LF-year-0001); deadline 30 days after creation. Changing the markup doesn't change invoices already made. Adding an incoming invoice needs a carrier, number, amount and dates.
- Status changes only within that kind's own list. Extending a deadline. Logging a communication (channel, date, note, who).
- Deleting is refused without a reason, which is logged.
- Overdue and "in N days" from the deadline. Status shows at once; other details cached 24h; writes show on the next read.

**UI (given/when/then)**
- Nav and route by role (Operations Management reads, with no add or change controls).
- Tiles as filter buttons, table with the Reference column, filters, paging, empty and failed states; times in the viewer's zone.
- Add invoice: choose Incoming or Outgoing first; the outgoing form shows the calculated amount and the markup used; errors; the new invoice appears.
- Opening an invoice: company, reference, accounting contact, deadline, extend by 7, 14, 30 days or a custom date, communication log, status; saving shows changes.
- Logging a communication adds it to the log. Demo mode: no file upload or link.

**Existing tests that change:** `documents-and-finance.spec.ts`, shared resource and cache tests, carrier dialog tests (accounting contact), Configuration tests (markup), nav tests.

## Build
- **Data:** client invoices gain `number`, `deadline`, `url`; named statuses for both tables; carriers gain an optional accounting contact; new `invoice_communications` (append-only); the markup as a setting.
- **API:** a combined list and counts at `/financials`; writes through `/invoices` and `/carrier-invoices` with guards and validation; the amount calculated on the server; delete requires a reason.
- **Cache:** details 24h, status never, as for documents.
- **UI:** `pages/FinancialsPage.tsx`, `pages/financials/`; reuses Documents' tiles, filters, pagination, file field and wide dialog. A markup field in Configuration.
- **Nav:** Financials first.
- **Seed:** numbers, deadlines (some overdue), carrier invoices linked to shipments so amounts calculate, statuses spread out, a few communications.

## Answers after the revision
- One markup for everyone. Operations Management is read-only.
- No override of the calculated amount. Instead the invoice takes **adjustments**: charges and discounts, each with a description and an amount (the modal mockup's Adjustments section), giving an adjusted total.
- A **late fee**, pre-configured by the company in Configuration, is applied automatically when an invoice is late.
- **One outgoing invoice per order.**
- Mockup `InvoiceModal.dc.html` (updated) reviewed; the points still to settle are listed in the chat.

## Was to confirm
1. One markup for everyone (not per client)?
2. May the person finalizing an invoice override the calculated amount (with the audit log keeping why)?
3. If an order's shipments have several carrier invoices, the carrier cost is all of them; an invoice covering several orders is split by shipment weight. OK, or simpler?
4. Operations Management read-only, as above?
