# Pacer TMS: Clients, Carriers, Documents, Financials, Orders

## Context
The next UI work, from the mockups at https://claude.ai/artifact/NmyY23geVqX6YnfmBjznNg, Notion "Project Scope", Decision Log #42–45 and your notes (which win over the mockups). Overall plan; each page gets its own detailed plan before its tests.

## Branches, process, order
`clients-page` off `team-status-overtime`, then `carriers-page`, `documents-page`, `financials-page`, each off the one before. The workspace is on `ui-pt-2` now, so I switch first.
Per page: agree its plan (testing plan first) → tests → your approval → build → all checks → your UI check → commit.

| # | Page | Size | Why here |
|---|---|---|---|
| 1 | Clients | Small | No missing dependencies; Documents and Financials need client names and contacts. |
| 2 | Carriers | Medium | Documents and Financials need carrier names and contacts. |
| 3 | Documents | Medium | Needs both parties. |
| 4 | Financials | Large | Needs all of the above. |

## Caching orders and shipments
Cached like documents and invoices, except their statuses, which are never cached. Planned with those pages; details to confirm then.

## Carriers, later (with the Shipments page)
- Rename the "Shipments this year" column to "Shipments" and count active shipments.
- Link "Last shipment" to the shipment.

## Also to do: Orders page
Added after this plan. The `orders` table and `/orders` routes already exist. Mockup: https://claude.ai/artifact/MPtTE2jufMA22zyFebiD6B (page `page-90968434f041`). It comes after Shipments.

## For every page
- **Nav:** Financials, Shipments, Documents, Schedule, Team, Clients, Carriers, Configuration, Settings. The app opens on the first of these the user can see.
- **Access** (API gets role guards; today any signed-in user can write):

  | Page | Sees | Edits |
  |---|---|---|
  | Clients | Operations Mgmt, Customer Service, Dispatcher, both Accounting | all but Dispatcher |
  | Carriers | Operations Mgmt, Dispatcher, both Accounting | Operations Mgmt, Dispatcher |
  | Documents | the five operations-department roles | same |
  | Financials | both Accounting | same |

- **Rows:** Clients and Carriers: the whole row opens the modal (keyboard reachable). Documents and Financials: the ID/number is a link to the file and downloads it directly; the rest of the row opens the modal.
- **Files:** the database stores the S3 link, optional. Demo has no files: the ID isn't a link and the upload area says files aren't available. Uploading to S3 is later work.
- **Orders and Shipments** aren't built: their numbers are plain text.
- **Paging and filters:** server-side for Documents and Financials; Clients and Carriers load all.
- **Types:** one named type per fixed set. Writes stay in the append-only log.
- **New columns are proposals** for you to confirm (Decision #25).

## Cache
| Data | TTL (cleared on every Pacer write) |
|---|---|
| Clients | 24h |
| Carriers | 15 min, since changes affect ongoing shipments |
| Documents and invoices: type, company, order, dates, amounts | 24h |
| Document and invoice **status** | never cached; read on every request and added to the cached data |
| Status counts, status-filtered lists, derived figures (client activity, carrier shipments) | not cached, since they depend on live status |

## 1. Clients
- List: name, contact person, email, phone. Add client. Mockup's modal: Activity, company, contact, billing, notes.
- Contact person = shipping contact. Accounting contact = billing contact (name, email, phone), optional; without one the contact person is used, including for invoices.
- Adding or renaming to an existing client name is refused, with a clear message (ignoring case and extra spaces).
- **Data:** split billing address into address, city, state, ZIP; no payment terms.
- **Testing:** access; list; add and edit with validation and failed save; duplicate name; activity counts exclude closed orders and paid invoices.

## 2. Carriers
- Table: carrier (star inside the cell when preferred; SCAC under the name), contact, modes (truncated, e.g. two then "+3"), basic pricing, shipments this year, last shipment. No Preferred column, no routes column, **no small note under the price**.
- Selecting a carrier opens a **view mode** with everything: contact, modes, service levels, routes covered, pricing, notes, registration number, shipment figures. Edit switches to the form, including mark/unmark preferred.
- Keep **both** modes and service levels.
- **Data:** add preferred, SCAC, modes, routes, rate, rate unit, minimum charge.
- **Testing:** access; list and truncation; view mode shows all; edit and cancel; preferred star; shipment count and last shipment.
- **Later:** "Other carriers" (needs FMCSA).

## 3. Documents
- Tiles: Requested, Awaiting processing, Flagged. Filters: type + ID, or client/carrier name. Table: ID, type, company, status, created. Edit modal.
- Types and owner shown as Company: bill of lading, proof of delivery, carrier insurance → carrier; shipping label, packing list, **custom paperwork** → client. No customs.
- **Data:** add created-at; readable ID by type (BOL-, POD-, INS-, LBL-, PKL-, CPW-); file link optional; statuses requested, awaiting processing, flagged.
- **Testing:** access; counts; both filter modes; paging; company by type; edit; ID is a link only with a file; status changes show at once despite caching.

## 4. Financials
- Tiles: Blocked (outgoing only), Flagged, Disputed. One list with direction, status and company filters.
- **One "Add invoice" button**, opening the invoice modal's layout with Incoming/Outgoing chosen first. The communication log appears once the invoice exists.
- Existing invoice modal: company, order, accounting contact, extend deadline (7/14/30/custom), communication log, status.
- Statuses. Incoming: unprocessed, flagged, validated, processed (**no blocked**). Outgoing: created, sent, blocked, flagged, payment received, partial payment, disputed.
- **Data:** client invoices gain number (LF-YYYY-NNNN), deadline, file link; carriers gain an accounting contact; new append-only invoice communications table. An incoming invoice's order comes from its shipments ("+N" if several).
- **Testing:** access; merged list, filters, paging, counts; overdue; add each type (default deadline 30 days); extend; log a communication; only that direction's statuses.
- **Later:** Reporting with CSV export; automatic status updates.

## Deleting needs a reason
- Deleting an invoice (client or carrier), order, shipment or document requires a reason, recorded in the audit log; API only, no delete button. Invoices are planned with Financials, orders with Orders, documents as a follow-up.
- Deleting an order or a shipment requires a reason too. Planned with those pages.
- Rows have a hover wherever they're clickable.

## Order and shipment numbers
- Orders show as ORD-<order id>.
- A shipment's number combines its order and shipment ids, and only the whole combination identifies it. Format to agree with the Shipments page.

## Shared pieces (built on first use)
Wide sectioned modal (extends `components/Modal.tsx`), textarea, money and date fields (extend `components/fields.tsx`), clickable rows, summary tiles, status pills (pattern in `pages/team/status.ts`), pagination. Reuse `CrudService`/`crudSchemas`, the server cache, `useForm`, `SearchField`, `ToggleButtonGroup`, `Message`.

## Verification (each page)
Backend `pnpm test`, `typecheck`, `lint`, `build`; frontend `pnpm test`, `tsc -b`, `lint`, `build`; migrations apply to an empty database; then your UI check.

## Critical files
`backend/src/db/schema/{clients,carriers,documents,finance}.ts`, `backend/src/resources/*.controller.ts`, `backend/src/common/cache/policy.ts`, `backend/src/db/seed/`, `frontend/src/{nav.ts,App.tsx,auth/roles.ts,styles.css}`, new `frontend/src/pages/<page>/`.

## Out of scope for the MVP and demo
The Warehouse pages (Items, Shipments at a warehouse, label scanning and validation), "Other carriers" (FMCSA), and the **Home, Analytics and Reporting pages** (shelved plans: `home-page.md`, `analytics-page.md`, `reporting-page.md`). In their place the MVP gets an alert signal on the Financials, Shipments and Orders nav icons: `nav-alerts.md`.
