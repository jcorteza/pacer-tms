# Clients page — done
Branch `clients-page`, off `team-status-overtime`. Overall plan: `ui-pages.md`. Mockups: `Clients.dc.html`, `ClientModal.dc.html`.

## Testing plan
**Database**
- A client needs the four address parts and a valid payment term, which defaults to Net 30.
- Two live clients can't share a name, ignoring case; a deleted client's name can be used again.

**API (end-to-end)**
- Create and edit: allowed for Operations Mgmt, Customer Service and both Accounting roles; 403 for everyone else.
- Reading clients stays open to any signed-in user.
- Create and edit refuse: a blank name, a missing contact name, email or phone, a bad email, a bad state or ZIP, an unknown payment term.
- Names are saved trimmed with single spaces. A duplicate is refused with "A client with this name already exists", on create and rename.
- Activity: counts open orders and open invoices, totals what's outstanding and gives the latest order; zeros and no order for a new client; ignores other clients and deleted rows; only for roles that see the page.
- A new or edited client shows on the next read.

**UI (given/when/then)**
- Nav entry and route by role.
- Lists name, contact person, email and phone; empty and failed-load states.
- Clicking anywhere on a row, or pressing Enter on it, opens that client.
- The modal shows activity, company, contact, billing and notes.
- Edit: saves only what changed; required and format errors; a duplicate name shows by the name field; a failed save keeps the input; Cancel discards.
- Add: the same form without activity; the new client appears in the list.
- Dispatcher: no Add button, and the modal is read-only.

**Existing tests that change:** `db/test/clients.spec.ts` and `helpers.ts`, `test/support/resources.ts` (new body, write roles), `sessions.e2e` (client body), frontend nav tests.

## Build
- **Data:** `billing_address` becomes `address`, `city`, `state`, `zip` (the migration splits existing "street, city, ST ZIP" text); add `payment_terms` (`due_on_receipt`, `net_15`, `net_30`, `net_45`); unique name index on live rows.
- **API:** write guards; field validation (reuse `common/us-states.ts`); duplicate name mapped in `postgres-exception.filter.ts`; `GET /clients/:id/activity`; `cached: true` (24h).
- **UI:** `pages/ClientsPage.tsx` and `pages/clients/`; wider sectioned `Modal`; textarea field; clickable rows.
- **Nav:** Clients after Team.
- **Seed:** new columns.

## Agreed
1. Reading clients stays open in the API.
2. Open order: any status except closed or fulfilled.
3. Open invoice: any status except payment received. Outstanding is their full amounts.
5. Rows have a hover wherever they're clickable (all pages).

4. Latest order shows as "ORD-<order id>".
6. No delete: the UI has none and `DELETE /clients/:id` is removed.
- ZIP codes are 5 digits and State is a dropdown, as on the Sites form.
- No clients: "No clients yet. Add a client to get started." (without the second sentence for Dispatcher).
- Dispatcher sees the same modal with fields disabled and no Save.

## UI check changes (agreed)
These override anything above.
- Payment terms are removed. Every invoice is due in 30 days, which Accounting can extend or change.
- The accounting contact is optional (all three fields or none); without one, the contact person is used, and the form says so.
- Package icon for Shipments, office building for Clients; client names in the normal text colour.
- A second migration, as the first had already been run.
