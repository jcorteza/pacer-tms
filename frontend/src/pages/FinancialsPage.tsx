import { useCallback, useEffect, useState } from 'react'
import type { Page } from '../api/client.ts'
import { getFinancialCounts, listFinancials } from '../api/financials.ts'
import type { FinancialCounts, FinancialRow } from '../api/types.ts'
import { FINANCIAL_READERS, FINANCIAL_WRITERS, hasAnyRole } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { useAlerts } from '../shell/useAlerts.ts'
import { Icon } from '../components/Icon.tsx'
import { Message } from '../components/Message.tsx'
import { NoAccess } from '../components/NoAccess.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { AddIncomingDialog } from './financials/AddIncomingDialog.tsx'
import { FinancialFilters } from './financials/FinancialFilters.tsx'
import { type Filters, NO_FILTERS } from './financials/filters.ts'
import { FinancialTable } from './financials/FinancialTable.tsx'
import { type Focus, FinancialTiles } from './financials/FinancialTiles.tsx'
import { IncomingDialog } from './financials/IncomingDialog.tsx'
import { NewInvoiceDialog } from './financials/NewInvoiceDialog.tsx'
import { OutgoingDialog } from './financials/OutgoingDialog.tsx'

type Query = Filters & { page: number; focus: Focus }

/** How long typing pauses before the company name is sent, so a name isn't asked for letter by letter. */
const PAUSE_MS = 300

type Dialog = { kind: 'outgoing' | 'incoming'; id: number; number: string } | { kind: 'add' } | { kind: 'new' } | null

/** Invoices to clients and from carriers: Operations Management and Accounting read them, Accounting changes them. */
export function FinancialsPage() {
  const { session } = useAuth()

  if (!hasAnyRole(session!.user, FINANCIAL_READERS)) return <NoAccess title="Financials" />
  return <Financials canWrite={hasAnyRole(session!.user, FINANCIAL_WRITERS)} />
}

/** Its own component so invoices are only requested for users who can see them. */
function Financials({ canWrite }: { canWrite: boolean }) {
  const { api } = useAuth()
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [query, setQuery] = useState<Query>({ ...NO_FILTERS, page: 1, focus: '' })
  const [result, setResult] = useState<Page<FinancialRow> | null>(null)
  const [counts, setCounts] = useState<FinancialCounts | null>(null)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const [dialog, setDialog] = useState<Dialog>(null)

  useEffect(() => {
    if (filters.direction === query.direction && filters.company === query.company) return
    const timer = setTimeout(() => setQuery({ ...query, ...filters, page: 1 }), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [filters, query])

  useEffect(() => {
    let current = true
    const { page, direction, company, focus } = query
    listFinancials(api, {
      page,
      direction: direction || undefined,
      company: company || undefined,
      status: focus && focus !== 'overdue' ? focus : undefined,
      overdue: focus === 'overdue' ? 'true' : undefined,
    }).then(
      (next) => current && setResult(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, query, version])

  useEffect(() => {
    let current = true
    // Counted among what direction and company leave, whatever the status.
    getFinancialCounts(api, { direction: query.direction || undefined, company: query.company || undefined }).then(
      (next) => current && setCounts(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, query.direction, query.company, version])

  const { refresh: refreshAlerts } = useAlerts()
  const closeAndReload = useCallback(async () => {
    setVersion((v) => v + 1)
    setDialog(null)
    // A save may have flagged, disputed or cleared an invoice, so the nav's dot is read again.
    void refreshAlerts()
  }, [refreshAlerts])

  const isFiltered = Boolean(query.direction || query.company || query.focus)
  /** A direction is a click, not typing, so it applies at once. */
  const chooseDirection = (next: Filters) => {
    setFilters(next)
    if (next.direction !== filters.direction) setQuery({ ...query, ...next, page: 1 })
  }

  return (
    <>
      <div className="page-header page-header-split">
        <div>
          <h1 className="page-title">Financials</h1>
          <div className="page-intro">Process carrier invoices, bill clients and audit freight charges.</div>
        </div>
        {canWrite && (
          <div className="header-actions">
            <button className="btn-secondary" type="button" onClick={() => setDialog({ kind: 'add' })}>
              <Icon name="plus" size={18} />
              Add incoming invoice
            </button>
            <button className="btn" type="button" onClick={() => setDialog({ kind: 'new' })}>
              <Icon name="plus" size={18} />
              New client invoice
            </button>
          </div>
        )}
      </div>
      {failed && <Message tone="alert">Could not load the invoices. Refresh the page to try again.</Message>}
      <FinancialTiles counts={counts} chosen={query.focus} onChoose={(focus) => setQuery({ ...query, focus, page: 1 })} />
      <section className="card table-card" aria-label="Invoices">
        <div className="card-body">
          <h2>Invoices</h2>
          <FinancialFilters filters={filters} onChange={chooseDirection} />
        </div>
        {result && result.data.length > 0 && (
          <>
            <FinancialTable rows={result.data} onOpen={(row) => setDialog({ kind: row.kind, id: row.id, number: row.number })} />
            <Pagination
              page={result.page}
              pageSize={result.pageSize}
              shown={result.data.length}
              total={result.total}
              noun="invoices"
              onPage={(page) => setQuery({ ...query, page })}
            />
          </>
        )}
        {result?.data.length === 0 && <div className="empty">{isFiltered ? 'No invoices match.' : 'No invoices yet.'}</div>}
      </section>
      {dialog?.kind === 'outgoing' && <OutgoingDialog invoice={dialog} canWrite={canWrite} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.kind === 'incoming' && <IncomingDialog invoice={dialog} canWrite={canWrite} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.kind === 'add' && <AddIncomingDialog onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.kind === 'new' && <NewInvoiceDialog onClose={() => setDialog(null)} onSaved={closeAndReload} />}
    </>
  )
}
