import { useEffect, useState } from 'react'
import { listCarriers } from '../../api/carriers.ts'
import { getShipment, setShipmentStops, updateShipment } from '../../api/shipments.ts'
import type { Carrier, CarrierMode, ShipmentChanges, ShipmentDetails, ShipmentStatus, Site } from '../../api/types.ts'
import { listSites } from '../../api/warehouse-codes.ts'
import { hasAnyRole, ORDER_READERS, SHIPMENT_INVOICE_LINKERS, SHIPMENT_PLANNERS } from '../../auth/roles.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { contentsLabel, fromInputValue, toInputValue } from '../../components/format.ts'
import { Message } from '../../components/Message.tsx'
import { RecordLink } from '../../components/RecordLink.tsx'
import { orderPath } from '../../components/paths.ts'
import { Modal } from '../../components/Modal.tsx'
import { MODE_OPTIONS } from '../carriers/form.ts'
import { destinationLabel } from '../orders/labels.ts'
import { SHIPMENT_STATUS_OPTIONS } from './labels.ts'
import { StopsEditor } from './StopsEditor.tsx'
import { stopProblems, stopsAreDifferent, stopsFrom, stopsToSend, type StopValues } from './stops.ts'

type Values = {
  status: ShipmentStatus
  mode: CarrierMode
  carrierId: string
  pickupId: string
  estimatedAt: string
  invoiceId: string
  notes: string
  stops: StopValues[]
  /** Why a delivered shipment is active again; only the audit log keeps it. */
  reason: string
}

const valuesOf = (shipment: ShipmentDetails): Values => ({
  status: shipment.status,
  mode: shipment.mode,
  carrierId: shipment.carrier ? String(shipment.carrier.id) : '',
  pickupId: shipment.pickup ? String(shipment.pickup.id) : '',
  estimatedAt: shipment.estimatedDeliveryAt ? toInputValue(shipment.estimatedDeliveryAt) : '',
  invoiceId: shipment.carrierInvoice ? String(shipment.carrierInvoice.id) : '',
  notes: shipment.notes ?? '',
  stops: stopsFrom(shipment.stops),
  reason: '',
})

/** Taking a delivered shipment back to being active needs a reason. */
const isReopening = (values: Values, initial: Values) => initial.status === 'delivered' && values.status !== 'delivered'

/** Only what differs, for a PATCH. */
function changesTo(values: Values, initial: Values): ShipmentChanges {
  const changes: ShipmentChanges = {}
  if (values.status !== initial.status) changes.status = values.status
  if (values.mode !== initial.mode) changes.mode = values.mode
  if (values.carrierId !== initial.carrierId) changes.carrierId = values.carrierId ? Number(values.carrierId) : null
  if (values.pickupId !== initial.pickupId) changes.pickupWarehouseId = values.pickupId ? Number(values.pickupId) : null
  if (values.estimatedAt !== initial.estimatedAt) changes.estimatedDeliveryAt = values.estimatedAt ? fromInputValue(values.estimatedAt) : null
  if (values.invoiceId !== initial.invoiceId) changes.carrierInvoiceId = values.invoiceId ? Number(values.invoiceId) : null
  if (values.notes.trim() !== initial.notes.trim()) changes.notes = values.notes.trim() || null
  if (isReopening(values, initial)) changes.reason = values.reason.trim()
  return changes
}

type Props = { shipment: { id: number; code?: string }; onClose: () => void; onSaved: () => Promise<void> }

/** A shipment in full. Planners change it and its route, accounting links its carrier invoice, others read. */
export function ShipmentDialog({ shipment, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [loaded, setLoaded] = useState<{ details: ShipmentDetails; carriers: Carrier[]; sites: Site[] } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([getShipment(api, shipment.id), listCarriers(api), listSites(api)]).then(
      ([details, carriers, sites]) => current && setLoaded({ details, carriers, sites }),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, shipment.id])

  if (!loaded) {
    return (
      <Modal wide title={shipment.code ?? 'Shipment'} onClose={onClose}>
        {failed ? <Message tone="alert">Could not load the shipment. Try again.</Message> : <p className="caption">Loading…</p>}
      </Modal>
    )
  }
  return <ShipmentForm {...loaded} onClose={onClose} onSaved={onSaved} />
}

type FormProps = { details: ShipmentDetails; carriers: Carrier[]; sites: Site[]; onClose: () => void; onSaved: () => Promise<void> }

function ShipmentForm({ details, carriers, sites, onClose, onSaved }: FormProps) {
  const { api, session } = useAuth()
  const canPlan = hasAnyRole(session!.user, SHIPMENT_PLANNERS)
  const canLink = hasAnyRole(session!.user, SHIPMENT_INVOICE_LINKERS)
  const canReadOrders = hasAnyRole(session!.user, ORDER_READERS)
  const initial = valuesOf(details)
  const [values, setValues] = useState(initial)
  const [showErrors, setShowErrors] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [reasonError, setReasonError] = useState<string | undefined>()
  const reopening = isReopening(values, initial)
  const set = <K extends keyof Values>(key: K) => (value: Values[K]) => setValues((current) => ({ ...current, [key]: value }))
  const stopErrors = stopProblems(values.stops)

  const submit = async () => {
    setShowErrors(true)
    if (reopening && !values.reason.trim()) setReasonError('Reason for reopening is required.')
    if (stopErrors.some(Boolean) || (reopening && !values.reason.trim())) return
    setBusy(true)
    setFailure(null)
    try {
      const changes = changesTo(values, initial)
      if (Object.keys(changes).length > 0) await updateShipment(api, details.id, changes)
      if (stopsAreDifferent(values.stops, initial.stops)) await setShipmentStops(api, details.id, stopsToSend(values.stops))
      await onSaved()
    } catch {
      setFailure('Could not save the shipment. Try again.')
      setBusy(false)
    }
  }

  const carrierOptions = carriers
    .filter((carrier) => carrier.modes.includes(values.mode))
    .map((carrier) => ({ value: String(carrier.id), label: carrier.name }))
  const readOnly = !canPlan && !canLink

  /** A carrier that doesn't offer the new mode can't carry it, so it is taken off, as the Carrier field then shows. */
  const chooseMode = (mode: CarrierMode) =>
    setValues((current) => {
      const offered = carriers.some((carrier) => String(carrier.id) === current.carrierId && carrier.modes.includes(mode))
      return { ...current, mode, carrierId: offered ? current.carrierId : '' }
    })

  return (
    <Modal
      wide
      title={details.code}
      caption={details.client}
      submitLabel={readOnly ? undefined : 'Save changes'}
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <section className="modal-section">
        <h3>Shipment</h3>
        <TextField
          label="Item"
          value={contentsLabel(details.itemCount, details.container, details.item.name)}
          hint={details.item.description ?? undefined}
          onChange={() => {}}
          disabled
        />
        <div className="field">
          <span className="label">Order</span>
          <span>{canReadOrders ? <RecordLink to={orderPath(details.orderId)}>{details.orderCode}</RecordLink> : details.orderCode}</span>
        </div>
        <TextField label="Weight" value={`${details.weight} lb`} onChange={() => {}} disabled />
        <TextField label="Ship to" value={destinationLabel(details.destination)} onChange={() => {}} disabled />
        <fieldset className="modal-fields" disabled={!canPlan}>
          <SelectField label="Status" options={SHIPMENT_STATUS_OPTIONS} value={values.status} onChange={(status) => set('status')(status as ShipmentStatus)} />
          {reopening && (
            // Straight under the status it belongs to, set apart so it reads as part of it.
            <div className="reopen-reason">
              <TextField
                label="Reason for reopening"
                required
                hint="This shipment was delivered. Say why it is being reopened. Only the audit log keeps this."
                value={values.reason}
                error={reasonError}
                onChange={(reason) => {
                  set('reason')(reason)
                  setReasonError(undefined)
                }}
              />
            </div>
          )}
          <div className="row">
            <SelectField label="Mode" options={MODE_OPTIONS} value={values.mode} onChange={(mode) => chooseMode(mode as CarrierMode)} />
            <SelectField label="Carrier" placeholder="Not assigned" options={carrierOptions} value={values.carrierId} onChange={set('carrierId')} />
          </div>
          <div className="row">
            <SelectField
              label="Pickup warehouse"
              placeholder="Not set"
              options={sites.map((site) => ({ value: String(site.id), label: site.name }))}
              value={values.pickupId}
              onChange={set('pickupId')}
            />
            <TextField label="Estimated delivery" type="datetime-local" value={values.estimatedAt} onChange={set('estimatedAt')} />
          </div>
        </fieldset>
        {details.carrier && (
          <p className="caption">{`${details.carrier.contactName} · ${details.carrier.contactPhone}`}</p>
        )}
      </section>
      <section className="modal-section">
        <h3>Carrier invoice</h3>
        <fieldset className="modal-fields titled-field" disabled={!canLink || !details.carrier}>
          <SelectField
            label="Carrier invoice"
            placeholder="Not linked"
            options={details.invoiceOptions.map((invoice) => ({ value: String(invoice.id), label: invoice.invoiceNumber }))}
            value={values.invoiceId}
            onChange={set('invoiceId')}
          />
        </fieldset>
        {!details.carrier && <p className="caption">Assign a carrier first.</p>}
      </section>
      <fieldset className="modal-fields" disabled={!canPlan}>
        <StopsEditor stops={values.stops} errors={showErrors ? stopErrors : []} canEdit={canPlan} onChange={set('stops')} />
      </fieldset>
      <section className="modal-section">
        <h3>Notes</h3>
        <fieldset className="modal-fields titled-field" disabled={!canPlan}>
          <TextAreaField label="Notes" value={values.notes} onChange={set('notes')} />
        </fieldset>
      </section>
    </Modal>
  )
}
