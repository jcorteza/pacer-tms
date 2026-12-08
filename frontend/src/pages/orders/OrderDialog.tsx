import { useEffect, useState } from 'react'
import { getOrder, updateOrder } from '../../api/orders.ts'
import type { OrderChanges, OrderDetails, OrderRow, OrderStatus } from '../../api/types.ts'
import { ORDER_ESTIMATORS, hasAnyRole } from '../../auth/roles.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { calendarDay, dateLabel, noonUtc } from '../../components/format.ts'
import { Message } from '../../components/Message.tsx'
import { Modal } from '../../components/Modal.tsx'
import { ItemsSection, ShipmentsSection } from './OrderLines.tsx'
import { destinationLabel, ORDER_STATUS_OPTIONS } from './labels.ts'

type Values = { clientReference: string; requestedDay: string; estimatedDay: string; notes: string; status: OrderStatus }

const valuesOf = (order: OrderDetails): Values => ({
  clientReference: order.clientReference ?? '',
  requestedDay: calendarDay(order.requestedDeliveryAt),
  estimatedDay: order.estimatedDeliveryAt ? calendarDay(order.estimatedDeliveryAt) : '',
  notes: order.notes ?? '',
  status: order.status,
})

/** Only what differs, for a PATCH. */
function changesTo(values: Values, initial: Values): OrderChanges {
  const changes: OrderChanges = {}
  if (values.clientReference.trim() !== initial.clientReference.trim()) changes.clientReference = values.clientReference.trim() || null
  if (values.requestedDay !== initial.requestedDay) changes.requestedDeliveryAt = noonUtc(values.requestedDay)
  if (values.estimatedDay !== initial.estimatedDay) changes.estimatedDeliveryAt = values.estimatedDay ? noonUtc(values.estimatedDay) : null
  if (values.notes.trim() !== initial.notes.trim()) changes.notes = values.notes.trim() || null
  if (values.status !== initial.status) changes.status = values.status
  return changes
}

type Props = { order: OrderRow; onClose: () => void; onSaved: () => Promise<void> }

/** An order in full. Its note, status, client reference and dates can change; its client, address and items can't. */
export function OrderDialog({ order, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [details, setDetails] = useState<OrderDetails | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    getOrder(api, order.id).then(
      (next) => current && setDetails(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, order.id])

  if (!details) {
    return (
      <Modal wide title={order.code} onClose={onClose}>
        {failed ? <Message tone="alert">Could not load the order. Try again.</Message> : <p className="caption">Loading…</p>}
      </Modal>
    )
  }
  return <OrderForm details={details} onClose={onClose} onSaved={onSaved} />
}

function OrderForm({ details, onClose, onSaved }: { details: OrderDetails; onClose: () => void; onSaved: () => Promise<void> }) {
  const { api, session } = useAuth()
  const initial = valuesOf(details)
  const [values, setValues] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const canEstimate = hasAnyRole(session!.user, ORDER_ESTIMATORS)
  const set = <K extends keyof Values>(key: K) => (value: Values[K]) => setValues((current) => ({ ...current, [key]: value }))

  const submit = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const changes = changesTo(values, initial)
      if (Object.keys(changes).length > 0) await updateOrder(api, details.id, changes)
      await onSaved()
    } catch {
      setFailure('Could not save the order. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={details.code}
      submitLabel="Save changes"
      footnote="Changes apply when you save."
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <section className="modal-section">
        <h3>Order</h3>
        <TextField label="Client" value={details.client} onChange={() => {}} disabled />
        <TextField label="Ship to" value={destinationLabel(details.destination)} onChange={() => {}} disabled />
        <TextField label="Client reference" value={values.clientReference} onChange={set('clientReference')} />
        {details.fulfilledAt && <TextField label="Fulfilled" value={dateLabel(details.fulfilledAt)} onChange={() => {}} disabled />}
        <div className="row">
          <TextField label="Requested delivery" type="date" value={values.requestedDay} onChange={set('requestedDay')} />
          <TextField
            label="Estimated delivery"
            type="date"
            value={values.estimatedDay}
            onChange={set('estimatedDay')}
            disabled={!canEstimate}
            hint="Until set, the requested delivery is shown."
          />
        </div>
      </section>
      <ItemsSection items={details.items} />
      <ShipmentsSection shipments={details.shipments} />
      <section className="modal-section">
        <h3>Status and note</h3>
        <SelectField label="Status" options={ORDER_STATUS_OPTIONS} value={values.status} onChange={(status) => set('status')(status as OrderStatus)} />
        <TextAreaField label="Note" value={values.notes} onChange={set('notes')} />
      </section>
    </Modal>
  )
}
