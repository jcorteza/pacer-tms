# Reporting page — OUT OF SCOPE for the MVP and demo (shelved, not deleted)
Decided not to build: the MVP gets an alert signal on the nav icons instead (`nav-alerts.md`). Kept here in case it returns.
Checked against the Notion Project Scope and Decision Log. The scope's only mention is the Financials "reporting page that allows the user to filter and export data as csv"; Decision #16 keeps Financials to invoice and payment status (no money movement), which fits a read-and-export page. Nothing in them conflicts with the plan.
Branch `reporting-page`, off `financials-page`. From the scope: "a button for going to the reporting page that allows the user to filter and export data as CSV", on Financials. It is where the **paid invoices** Financials never fetches are read. Smallest of the three; it goes first.

## What it is
A page for Operations Management and Accounting to **find invoices** (both kinds, every status including paid) and **export them as a CSV file**. A **Reporting** button on Financials opens it.

## Proposed
- **Route and access:** `/reporting`, reached from the Reporting button on Financials (not in the nav). Same readers as Financials: Operations Management, Accounting Operations, Accounting Management. Everyone with access may export.
- **Filters** (any combination): direction (all, incoming, outgoing), status (any, including **paid**), company name (words, like Financials), a date range on when the invoice was made or received, and a due-date range.
- **Preview:** a paged table of what matches (10 a page, like Financials), with a total count and the total amount, so the export isn't a surprise.
- **Export CSV:** one button downloads every matching row, not just the page. Columns: type, number, company, reference (order or shipments), status, made or received, deadline, paid on, invoice amount, adjustments, late fee, amount due. A client invoice's late fee is worked out as of the day of the export.
- **Dates and times** in the file are ISO 8601 with the viewer's offset (the browser's zone, as everywhere), so a spreadsheet reads them correctly.
- **CSV safety:** a cell that starts with `=`, `+`, `-` or `@` is written so a spreadsheet can't run it as a formula; quotes, commas and line breaks inside a cell are escaped.
- **Size:** the file is streamed, not built in memory, and capped at 50,000 rows with a clear message when a filter matches more.
- **Audit:** each export is logged (who, filters, row count), since it moves financial data out of Pacer.
- **Paid invoices** stay out of Financials; here they show.

## Testing plan
**API (end-to-end)**
- Reads and exports: the three roles; others get 403.
- `GET /reporting/invoices`: both kinds, paid included, deleted never; filters by direction, status, company words, made or received range, due range, in any combination; newest first, 10 a page, with the total count and total amount; bad queries (unknown status, a range that ends before it starts, a bad date) get 400.
- `GET /reporting/invoices.csv`: same filters; a header row and one row per match, every page of them; amounts to the cent; dates as ISO with the offset asked for; late fee as of now; adjustments netted; a reference of several shipments in one cell.
- CSV safety: formula characters escaped, commas, quotes and line breaks inside a cell, a company name with non-ASCII characters (UTF-8 with a byte-order mark so spreadsheets read it).
- Over the cap: refused with a message, not truncated silently.
- Each export is logged with who and the filters; a preview is not.

**UI (given/when/then)**
- The Reporting button on Financials (all three roles) opens the page; others get the placeholder.
- Filters, preview table, totals, paging, empty and failed states; paid shows here.
- Export downloads a file named by the date, with what the filters match; the button is disabled with a reason when nothing matches or too much does.
- Dates in the preview are in the viewer's zone.

## Build
- **API:** `/reporting/invoices` and `/reporting/invoices.csv` in a `ReportingController`, reusing the invoice queries and calculations from `FinancialsService` (extended to include paid and the new filters); CSV writer in `common/csv.ts`.
- **UI:** `pages/ReportingPage.tsx`, `pages/reporting/`; reuses filters, pagination and the table. Download through a form-less link with the session header, as the API needs it.
- **Nav:** none; the button on Financials. **Seed:** nothing new (paid invoices already exist).

## To confirm
1. Invoices only for now, with the page built so orders and shipments can be added as other datasets later?
2. The cap of 50,000 rows and the export audit entry: OK?
3. Should Operations Management be able to export, or only read the preview?
