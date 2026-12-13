import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { getShipmentCounts, listShipments, listUnplannedOrders } from '../api/shipments.ts'
import type { Page } from '../api/client.ts'
import type { ShipmentCounts, ShipmentRow, UnplannedOrder } from '../api/types.ts'
import { hasAnyRole, SHIPMENT_PLANNERS } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { useAlerts } from '../shell/useAlerts.ts'
import { SelectField } from '../components/fields.tsx'
import { Message } from '../components/Message.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { MODE_OPTIONS } from './carriers/form.ts'
import { PlanDialog } from './shipments/PlanDialog.tsx'
import { ShipmentDialog } from './shipments/ShipmentDialog.tsx'
import { AllShipmentsTable, UnplannedTable } from './shipments/ShipmentTables.tsx'
import { ShipmentTiles } from './shipments/ShipmentTiles.tsx'

type Query = { page: number; status: string; mode: string }

type Dialog = { kind: 'shipment'; shipment: { id: number; code?: string } } | { kind: 'plan'; order: UnplannedOrder } | null

/** The orders waiting for a plan and every shipment, for everyone to read; planners also plan and change them. */
export function ShipmentsPage() {
  const { api, session } = useAuth()
  // A shipment's own address, /shipments/34, opens it.
  const { id } = useParams()
  const navigate = useNavigate()
  const canPlan = hasAnyRole(session!.user, SHIPMENT_PLANNERS)
  const [query, setQuery] = useState<Query>({ page: 1, status: '', mode: '' })
  const [result, setResult] = useState<Page<ShipmentRow> | null>(null)
  const [counts, setCounts] = useState<ShipmentCounts | null>(null)
  const [unplanned, setUnplanned] = useState<UnplannedOrder[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const [picked, setDialog] = useState<Dialog>(null)
  const dialog: Dialog = picked ?? (id ? { kind: 'shipment', shipment: { id: Number(id) } } : null)

  useEffect(() => {
    let current = true
    listShipments(api, { page: query.page, status: query.status || undefined, mode: query.mode || undefined }).then(
      (next) => current && setResult(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, query, version])

  // The tiles follow the mode but never the status, so each can say how many there are.
  useEffect(() => {
    let current = true
    getShipmentCounts(api, { mode: query.mode || undefined }).then(
      (next) => current && setCounts(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, query.mode, version])

  useEffect(() => {
    let current = true
    listUnplannedOrders(api).then(
      (next) => current && setUnplanned(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, version])

  /** Closing a shipment opened from its address goes back to the list. */
  const closeDialog = useCallback(() => {
    setDialog(null)
    if (id) navigate('/shipments', { replace: true })
  }, [id, navigate])

  const { refresh: refreshAlerts } = useAlerts()
  const closeAndReload = useCallback(async () => {
    setVersion((v) => v + 1)
    closeDialog()
    // A save may have flagged or cleared a shipment, so the nav's dot is read again.
    void refreshAlerts()
  }, [closeDialog, refreshAlerts])

  const isFiltered = Boolean(query.status || query.mode)

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Shipments</h1>
        <div className="page-intro">Orders waiting to be planned into shipments, and every shipment from pickup to delivery. Shipments are listed from the earliest estimated delivery.</div>
      </div>
      {failed && <Message tone="alert">Could not load the shipments. Refresh the page to try again.</Message>}
      {unplanned && (
        <section className="card table-card" aria-label="Orders awaiting a plan">
          <div className="card-head">
            <h2>Orders awaiting a plan</h2>
          </div>
          {unplanned.length === 0 ? (
            <div className="empty">Every order has a plan.</div>
          ) : (
            <UnplannedTable orders={unplanned} canPlan={canPlan} onPlan={(order) => setDialog({ kind: 'plan', order })} />
          )}
        </section>
      )}
      <ShipmentTiles counts={counts} chosen={query.status} onChoose={(status) => setQuery({ ...query, status, page: 1 })} />
      <section className="card table-card" aria-label="All shipments">
        <div className="toolbar toolbar-split">
          <h2>All shipments</h2>
          <div className="toolbar-controls">
            <SelectField label="Mode" placeholder="Any mode" options={MODE_OPTIONS} value={query.mode} onChange={(mode) => setQuery({ ...query, mode, page: 1 })} />
          </div>
        </div>
        {result && result.data.length > 0 && (
          <>
            <AllShipmentsTable shipments={result.data} onOpen={(shipment) => setDialog({ kind: 'shipment', shipment })} />
            <Pagination
              page={result.page}
              pageSize={result.pageSize}
              shown={result.data.length}
              total={result.total}
              noun="shipments"
              onPage={(page) => setQuery({ ...query, page })}
            />
          </>
        )}
        {result?.data.length === 0 && <div className="empty">{isFiltered ? 'No shipments match.' : 'No shipments yet.'}</div>}
      </section>
      {dialog?.kind === 'shipment' && <ShipmentDialog shipment={dialog.shipment} onClose={closeDialog} onSaved={closeAndReload} />}
      {dialog?.kind === 'plan' && <PlanDialog order={dialog.order} onClose={closeDialog} onPlanned={closeAndReload} />}
    </>
  )
}
