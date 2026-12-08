# Financials page — on hold until Shipments is built (decisions agreed)
Branch `financials-page` (to create), off `viewer-time-zone`. Overall plan: `ui-pages.md`. Mockups: `Financials.dc.html`, `InvoiceModal.dc.html` (a guideline, not exact). Times and dates show in the viewer's zone, like every page except Schedule and Team.

## Two different kinds of invoice
- **Outgoing (client) invoices are generated and tracked by Pacer.** One per order. The amount is calculated, never typed. Adjustments, a late fee, deadline extensions and a communication log all belong here.
- **Incoming (carrier) invoices are tracked and processed for payment.** The uploaded file is the source of truth. Pacer holds only: company, deadline, amount, status (and its reference). The amount is typed in, and can be corrected later when there is a discrepancy. No adjustments, late fee or communication log.

## Decided
- Seen by Operations Management (read-only), Accounting Operations and Accounting Management. Accounting adds and changes.
- Tiles filter the list, styled exactly like Documents (no outer "Invoice status" container): **Blocked, Flagged, Disputed, Overdue**. Counts follow the direction and company filters. Overdue = past its deadline and not paid.
- **Paid invoices are filtered out in the query itself**, so the page never fetches them (the list, tiles and counts). They stay in the database for Reporting, which will query them separately.
- **Statuses.** Outgoing: drafted, finalized, sent, blocked, flagged, partial payment received, disputed, paid. Incoming: unprocessed, blocked, flagged, validated, disputed, paid.
- **Reference** column: an outgoing invoice's order (ORD-12); an incoming invoice's shipments, worded with their order (ORD-12-34), through the shipment's existing carrier invoice link. "None" until linked.
- **Outgoing amount** = the order's carrier cost (amounts of the carrier invoices on its shipments) times (1 + markup). One markup for everyone, set in Configuration by Accounting Management. It is fixed when the invoice is made; changing the markup later doesn't change it. The calculated amount can't be overridden: **adjustments** (a charge or a discount, each with a description and an amount) change the adjusted total instead.
- **Late fee:** a monthly percentage the company sets in Configuration (Accounting Management). Charged on an outgoing invoice for each month, or part of one, past its deadline until it's paid, and shown on the invoice only once it has applied.
- **Deadlines** are a `timestamptz`: the moment the invoice is made plus 30 days (or the extension), to the second. Overdue and "in N days" are worked out from that exact moment. The UI shows only the date, in the viewer's zone.
- Delete: API only, with a reason for the audit log. No Reporting button. Accounting contact: outgoing uses the client's (or its contact person); incoming the carrier's new accounting contact (or its contact), shown on incoming too.

## Testing plan
**Database**
- Outgoing invoices need a number, a deadline and a known status; one per order. Incoming need a known status, an amount and a deadline; a carrier can't send the same invoice number twice.
- Adjustments and communications belong to one outgoing invoice; an adjustment's amount is above zero and its type is charge or discount.
- Carriers can have an accounting contact. The markup and the late-fee percentage are single values, never negative.

**API (end-to-end)**
- Reads: Operations Management and both Accounting roles; writes: the Accounting roles; others 403.
- One list of both kinds, newest first, 10 a page, paid left out: direction, status, overdue and company-name filters in any combination; each row has direction, number, company, reference, status, date, deadline, amount.
- Counts of Blocked, Flagged, Disputed and Overdue follow the direction and company filters, ignoring status.
- Markup and late fee: only Accounting Management sets them; the other two roles read.
- Adding an outgoing invoice: needs a client and one of its orders without an invoice; the amount is carrier cost times (1 + markup), drafted; refused while no carrier invoice covers the order; next number (LF-year-0001); deadline 30 days on. Later markup changes don't change it.
- Adjustments: add and remove charges and discounts; the adjusted total follows. Refused on an incoming invoice.
- Late fee: none before the deadline; one month's percentage once late, two after a month; stops growing once paid; not shown when none has applied.
- Adding an incoming invoice: carrier, number, amount, dates; its amount and deadline can be corrected later, and the change is in the audit log.
- Statuses only from the kind's own list. Extending a deadline. Logging a communication (outgoing only).
- Deleting is refused without a reason, which is logged. Overdue and "in N days" from the deadline.
- Status shows at once; other details cached 24h; writes show on the next read.

**UI (given/when/then)**
- Nav and route by role (Operations Management reads, with no add or change controls).
- Tiles as filter buttons including Overdue, table with Reference, filters, paging, empty and failed states; paid never shown; dates in the viewer's zone.
- Add outgoing: client and order, calculated amount and the markup used shown; errors; the invoice appears. Add incoming: carrier, number, amount, deadline.
- Outgoing dialog: company, order, accounting contact, amount breakdown, adjustments, late fee when applied, deadline and extending, communication log, status. Incoming dialog: company, deadline, amount (editable), status, file (no upload in demo mode).

**Existing tests that change:** `documents-and-finance.spec.ts`, shared resource and cache tests, carrier dialog tests (accounting contact), Configuration tests (markup, late fee), nav tests.

## Build
- **Data:** outgoing invoices gain `number`, `deadline`, `url`, a unique order, and a markup used; named statuses for both kinds; new `invoice_adjustments` and `invoice_communications`; carriers gain an optional accounting contact; markup and late-fee settings.
- **API:** a combined list and counts at `/financials`; writes through `/invoices` and `/carrier-invoices` with guards and validation; amounts calculated on the server; delete requires a reason.
- **Cache:** details 24h, status never, as for documents.
- **UI:** `pages/FinancialsPage.tsx`, `pages/financials/`; reuses Documents' tiles, filters, pagination, file field and wide dialog. Markup and late fee in Configuration.
- **Nav:** Financials first.
- **Seed:** numbers, deadlines (some overdue, one with a late fee), carrier invoices linked to shipments so amounts calculate, statuses spread out, adjustments and communications.

## Agreed
1. Late fee once for each month, or part of a month, late. 2. A change to an incoming invoice's amount needs a reason (audit log). 3. Paid is filtered out of the query. Still open: 4, how one carrier invoice covering several orders is split (by weight proposed).

## Was to confirm
1. The late fee is charged per month or part of a month late, on the adjusted total, and doesn't compound. OK?
2. A change to an incoming invoice's amount asks for a reason, kept in the audit log (as reopening an order does). OK?
3. "Filtered from the UI" for paid means hidden everywhere, with no way to show them until Reporting. OK?
4. When one carrier invoice covers shipments from several orders, its amount is split across them by shipment weight. OK?
