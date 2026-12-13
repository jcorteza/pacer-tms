import { useEffect, useState } from 'react'
import { getOrder, updateOrder } from '../../api/orders.ts'
import type { OrderChanges, OrderDetails, OrderStatus } from '../../api/types.ts'
import { ORDER_ESTIMATORS, hasAnyRole } from '../../auth/roles.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { dateTimeLabel, fromInputValue, toInputValue } from '../../components/format.ts'
import { Message } from '../../components/Message.tsx'
import { Modal } from '../../components/Modal.tsx'
import { ItemsSection, ShipmentsSection } from './OrderLines.tsx'
import { destinationLabel, ORDER_STATUS_OPTIONS } from './labels.ts'

type Values = { clientReference: string; requestedAt: string; estimatedAt: string; notes: string; status: OrderStatus; reason: string }

const valuesOf = (order: OrderDetails): Values => ({
  clientReference: order.clientReference ?? '',
  requestedAt: toInputValue(order.requestedDeliveryAt),
  estimatedAt: order.estimatedDeliveryAt ? toInputValue(order.estimatedDeliveryAt) : '',
  notes: order.notes ?? '',
  status: order.status,
  reason: '',
})

/** Going back to being worked on from fulfilled needs a reason, which only the audit log keeps. */
const isReopening = (values: Values, initial: Values) =>
  initial.status === 'fulfilled' && (values.status === 'open' || values.status === 'in progress')

/** Only what differs, for a PATCH. */
function changesTo(values: Values, initial: Values): OrderChanges {
  const changes: OrderChanges = {}
  if (values.clientReference.trim() !== initial.clientReference.trim()) changes.clientReference = values.clientReference.trim() || null
  if (values.requestedAt !== initial.requestedAt) changes.requestedDeliveryAt = fromInputValue(values.requestedAt)
  if (values.estimatedAt !== initial.estimatedAt) changes.estimatedDeliveryAt = values.estimatedAt ? fromInputValue(values.estimatedAt) : null
  if (values.notes.trim() !== initial.notes.trim()) changes.notes = values.notes.trim() || null
  if (values.status !== initial.status) changes.status = values.status
  if (isReopening(values, initial)) changes.reason = values.reason.trim()
  return changes
}

type Props = { order: { id: number; code?: string }; readOnly: boolean; onClose: () => void; onSaved: () => Promise<void> }

/** An order in full. Its note, status, client reference and dates can change; its client, address and items can't. */
export function OrderDialog({ order, readOnly, onClose, onSaved }: Props) {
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
      <Modal wide title={order.code ?? 'Order'} onClose={onClose}>
        {failed ? <Message tone="alert">Could not load the order. Try again.</Message> : <p className="caption">Loading…</p>}
      </Modal>
    )
  }
  return <OrderForm details={details} readOnly={readOnly} onClose={onClose} onSaved={onSaved} />
}

function OrderForm({
  details,
  readOnly,
  onClose,
  onSaved,
}: {
  details: OrderDetails
  readOnly: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { api, session } = useAuth()
  const initial = valuesOf(details)
  const [values, setValues] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [reasonError, setReasonError] = useState<string | undefined>()
  const reopening = isReopening(values, initial)
  const canEstimate = hasAnyRole(session!.user, ORDER_ESTIMATORS)
  const set = <K extends keyof Values>(key: K) => (value: Values[K]) => setValues((current) => ({ ...current, [key]: value }))

  const submit = async () => {
    if (reopening && !values.reason.trim()) return setReasonError('Reason for reopening is required.')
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
      submitLabel={readOnly ? undefined : 'Save changes'}
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <fieldset className="modal-fields" disabled={readOnly}>
      <section className="modal-section">
        <h3>Order</h3>
        <TextField label="Client" value={details.client} onChange={() => {}} disabled />
        <TextField label="Ship to" value={destinationLabel(details.destination)} onChange={() => {}} disabled />
        <TextField label="Client reference" value={values.clientReference} onChange={set('clientReference')} />
        {details.fulfilledAt && <TextField label="Fulfilled" value={dateTimeLabel(details.fulfilledAt)} onChange={() => {}} disabled />}
        <div className="row">
          <TextField label="Requested delivery" type="datetime-local" value={values.requestedAt} onChange={set('requestedAt')} />
          <TextField
            label="Estimated delivery"
            type="datetime-local"
            value={values.estimatedAt}
            onChange={set('estimatedAt')}
            disabled={readOnly || !canEstimate}
            hint="Until set, the requested delivery is shown."
          />
        </div>
      </section>
      <ItemsSection items={details.items} />
      <ShipmentsSection shipments={details.shipments} />
      <section className="modal-section titled-field">
        <h3>Status</h3>
        <SelectField label="Status" options={ORDER_STATUS_OPTIONS} value={values.status} onChange={(status) => set('status')(status as OrderStatus)} />
        {reopening && (
          // Straight under the status it belongs to, set apart so it reads as part of it.
          <div className="reopen-reason">
            <TextField
              label="Reason for reopening"
              required
              hint="This order was fulfilled. Say why it is being reopened. Only the audit log keeps this."
              value={values.reason}
              error={reasonError}
              onChange={(reason) => {
                set('reason')(reason)
                setReasonError(undefined)
              }}
            />
          </div>
        )}
      </section>
      <section className="modal-section titled-field">
        <h3>Notes</h3>
        <TextAreaField label="Notes" value={values.notes} onChange={set('notes')} />
      </section>
      </fieldset>
    </Modal>
  )
}
