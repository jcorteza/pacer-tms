import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { listClients } from '../api/clients.ts'
import { listItems } from '../api/items.ts'
import { listOrders, listOrdersNeedingAttention } from '../api/orders.ts'
import { listShippingAddresses } from '../api/shipping-addresses.ts'
import type { Page } from '../api/client.ts'
import type { OrderRow } from '../api/types.ts'
import { CLIENT_WRITERS, hasAnyRole, ORDER_READERS, ORDER_ROLES } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { useAlerts } from '../shell/useAlerts.ts'
import { Icon } from '../components/Icon.tsx'
import { Message } from '../components/Message.tsx'
import { NoAccess } from '../components/NoAccess.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { SearchField } from '../components/SearchField.tsx'
import { ToggleButtonGroup } from '../components/ToggleButtonGroup.tsx'
import { ClientDialog } from './clients/ClientDialog.tsx'
import { AddOrderDialog, type Lookups } from './orders/AddOrderDialog.tsx'
import { FILTERS } from './orders/labels.ts'
import { OrderDialog } from './orders/OrderDialog.tsx'
import { AllOrdersTable, NeedsAttentionTable } from './orders/OrderTables.tsx'

/** How long typing pauses before a search is sent, so a name isn't asked for letter by letter. */
const PAUSE_MS = 300

type Query = { page: number; filter: string; search: string }

/** Every order for the clients, with the ones needing a look first. */
export function OrdersPage() {
  const { session } = useAuth()

  if (!hasAnyRole(session!.user, ORDER_READERS)) return <NoAccess title="Orders" />
  return <Orders canAdd={hasAnyRole(session!.user, ORDER_ROLES)} canAddClients={hasAnyRole(session!.user, CLIENT_WRITERS)} />
}

type Dialog = { kind: 'order'; order: { id: number; code?: string } } | { kind: 'add'; lookups: Lookups } | { kind: 'client' } | null

/** Its own component so orders are only requested for users who can see them. */
function Orders({ canAdd, canAddClients }: { canAdd: boolean; canAddClients: boolean }) {
  const { api } = useAuth()
  // An order's own address, /orders/12, opens it.
  const { id } = useParams()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState<Query>({ page: 1, filter: '', search: '' })
  const [result, setResult] = useState<Page<OrderRow> | null>(null)
  const [attention, setAttention] = useState<OrderRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const [picked, setDialog] = useState<Dialog>(null)
  const dialog: Dialog = picked ?? (id ? { kind: 'order', order: { id: Number(id) } } : null)

  useEffect(() => {
    if (search === query.search) return
    const timer = setTimeout(() => setQuery({ ...query, search, page: 1 }), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [search, query])

  useEffect(() => {
    let current = true
    listOrders(api, { page: query.page, filter: query.filter || undefined, search: query.search || undefined }).then(
      (next) => current && setResult(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, query, version])

  useEffect(() => {
    let current = true
    listOrdersNeedingAttention(api).then(
      (next) => current && setAttention(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, version])

  /** Closing an order opened from its address goes back to the list. */
  const closeDialog = useCallback(() => {
    setDialog(null)
    if (id) navigate('/orders', { replace: true })
  }, [id, navigate])

  const { refresh: refreshAlerts } = useAlerts()
  const closeAndReload = useCallback(async () => {
    setVersion((v) => v + 1)
    closeDialog()
    // A save may have flagged or cleared an order, so the nav's dot is read again.
    void refreshAlerts()
  }, [closeDialog, refreshAlerts])

  /** What the Add order dialog offers, read when it opens so it is current. */
  const openAdd = async () => {
    try {
      const [clients, addresses, items] = await Promise.all([listClients(api), listShippingAddresses(api), listItems(api)])
      setDialog({ kind: 'add', lookups: { clients, addresses, items } })
    } catch {
      setFailed(true)
    }
  }

  const isFiltered = Boolean(query.filter || query.search)

  return (
    <>
      <div className="page-header page-header-split">
        <div>
          <h1 className="page-title">Orders</h1>
          <div className="page-intro">Orders from the earliest requested delivery to the latest. Closed orders are not shown.</div>
        </div>
        <div className="header-actions">
          {canAdd && canAddClients && (
            <button className="btn-secondary" type="button" onClick={() => setDialog({ kind: 'client' })}>
              <Icon name="plus" size={18} />
              New client
            </button>
          )}
          {canAdd && (
            <button className="btn" type="button" onClick={() => void openAdd()}>
              <Icon name="plus" size={18} />
              Add order
            </button>
          )}
        </div>
      </div>
      {failed && <Message tone="alert">Could not load the orders. Refresh the page to try again.</Message>}
      {attention && (
        <section className="card table-card" aria-label="Needs attention">
          <div className="card-head">
            <h2>Needs attention</h2>
          </div>
          {attention.length === 0 ? (
            <div className="empty">Nothing needs attention.</div>
          ) : (
            <NeedsAttentionTable orders={attention} onOpen={(order) => setDialog({ kind: 'order', order })} />
          )}
        </section>
      )}
      <section className="card table-card" aria-label="All orders">
        <div className="toolbar toolbar-split">
          <h2>All orders</h2>
          <div className="toolbar-controls">
            <SearchField label="Search orders" placeholder="Search order, client or destination" value={search} onChange={setSearch} />
            <ToggleButtonGroup
              label="Filter orders"
              options={FILTERS}
              value={query.filter}
              onChange={(filter) => setQuery({ ...query, filter, page: 1 })}
            />
          </div>
        </div>
        {result && result.data.length > 0 && (
          <>
            <AllOrdersTable orders={result.data} onOpen={(order) => setDialog({ kind: 'order', order })} />
            <Pagination
              page={result.page}
              pageSize={result.pageSize}
              shown={result.data.length}
              total={result.total}
              noun="orders"
              onPage={(page) => setQuery({ ...query, page })}
            />
          </>
        )}
        {result?.data.length === 0 && <div className="empty">{isFiltered ? 'No orders match.' : 'No orders yet.'}</div>}
      </section>
      {dialog?.kind === 'order' && <OrderDialog order={dialog.order} readOnly={!canAdd} onClose={closeDialog} onSaved={closeAndReload} />}
      {dialog?.kind === 'add' && (
        <AddOrderDialog
          lookups={dialog.lookups}
          canAddClients={canAddClients}
          onLookupsChange={(change) => setDialog((current) => (current?.kind === 'add' ? { ...current, lookups: change(current.lookups) } : current))}
          onClose={closeDialog}
          onSaved={closeAndReload}
        />
      )}
      {dialog?.kind === 'client' && <ClientDialog readOnly={false} onClose={closeDialog} onSaved={closeAndReload} />}
    </>
  )
}
