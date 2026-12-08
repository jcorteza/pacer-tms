# Financials page — proposed, not yet agreed
Branch `financials-page`, off `documents-page`. Overall plan: `ui-pages.md`. Mockups: `Financials.dc.html`, `InvoiceModal.dc.html`.

## Testing plan
**Database**
- Client invoices need a number, a deadline and a known status; incoming invoices a known status and a deadline; the same carrier can't send the same invoice number twice.
- Communications belong to exactly one invoice, either incoming or outgoing.
- Carriers can have an accounting contact.

**API (end-to-end)**
- Everything on Financials: Accounting Operations and Accounting Management only.
- One list of both kinds, newest first, 10 a page: direction, status and company-name filters in any combination; each row has its direction, number, company, order, status, date, deadline and amount.
- Counts of Blocked, Flagged and Disputed that follow the direction and company filters, ignoring status.
- Adding an outgoing invoice: needs a client and one of that client's orders; gets the next number (LF-year-0001); deadline defaults to 30 days after creation. Adding an incoming one: needs a carrier, number, amount and dates.
- Status changes allowed only from that kind's own list (no "blocked" for incoming).
- Extending a deadline; logging a communication (channel, date, note, who).
- Deleting an invoice is refused without a reason and logs the reason.
- Overdue and "in N days" worked out from the deadline.
- Status shows at once; other details cached 24h; every write shows on the next read.

**UI (given/when/then)**
- Nav entry and route by role.
- Tiles as filter buttons, table, filters, paging, empty and failed states.
- Add invoice: choose Incoming or Outgoing first; the form changes; errors; the new invoice appears.
- Opening an invoice: company, order, accounting contact, deadline, extend by 7, 14, 30 days or a custom date, communication log, status; saving shows changes.
- Logging a communication adds it to the log.
- Demo mode: no file upload or link.

**Existing tests that change:** `documents-and-finance.spec.ts`, shared resource and cache tests, carrier dialog tests (accounting contact), nav tests.

## Build
- **Data:** client invoices gain `number`, `deadline`, `url`; both invoice tables get named statuses and, for incoming, no "blocked"; carriers gain an optional accounting contact; a new `invoice_communications` table (append-only).
- **API:** a combined list and counts at `/financials` (reads, accounting only); writes through the existing `/invoices` and `/carrier-invoices` routes with guards and validation; delete requires a reason.
- **Cache:** details 24h, status never, as for documents.
- **UI:** `pages/FinancialsPage.tsx`, `pages/financials/`; reuses tiles, pagination, file field, wide dialog and the document filters pattern.
- **Nav:** Financials first, as you asked.
- **Seed:** numbers, deadlines (some overdue), no files, statuses spread out, a few communications.

## Open questions (recommended defaults)
1. **Tiles as filters:** yes, like Documents, with counts following the other filters.
2. **Incoming invoices and shipments:** adding one doesn't link shipments (that belongs on the Shipments page). Its order shows "None" until linked.
3. **Outgoing order:** chosen from the client's orders; amount typed in.
4. **Deleting:** API only for now, with a required reason; no delete button in the dialog.
5. **Who sees Financials:** both Accounting roles only (Operations can't).
6. **Accounting contact:** outgoing uses the client's accounting contact (or contact person); incoming the carrier's new one (or its contact). Carriers' view and edit screens get the fields.
7. **No Reporting button** until its page exists.
8. **Status names:** incoming unprocessed, flagged, validated, processed; outgoing created, sent, blocked, flagged, payment received, partial payment received, disputed.

## Answers so far
1. Tiles are filters, styled like Documents (the same tiles, no outer "Invoice status" container).
4. Deleting: API only, with a reason.
5. **Operations Management can also see Financials**, with the two Accounting roles.
6. Accounting contact as proposed.
7. No Reporting button.
8. Outgoing statuses gain two: an **estimate** (before it's final) and one for **waiting on the carrier's invoice** to verify the total due. Names to confirm.
- Times on Schedule and Team stay on the warehouse's clock. Everything else is shown in the browser's time zone.

## Still open
2. Linking an incoming invoice to shipments (see the question to you).
3. Outgoing amount is **calculated** from pricing Larkspur sets, which an Accounting Manager configures. How it's calculated is not yet decided.
