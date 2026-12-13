import { useEffect, useState } from 'react'
import { getCarrierInvoice, updateCarrierInvoice } from '../../api/financials.ts'
import type { CarrierInvoiceChanges, IncomingInvoice, IncomingStatus } from '../../api/types.ts'
import { isDemoMode } from '../../auth/demo.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { MoneyField, SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { fromInputValue, toInputValue } from '../../components/format.ts'
import { Message } from '../../components/Message.tsx'
import { Modal } from '../../components/Modal.tsx'
import { shipmentPath } from '../../components/paths.ts'
import { RecordLink } from '../../components/RecordLink.tsx'
import { CompanySection } from './CompanySection.tsx'
import { INCOMING_OPTIONS } from './labels.ts'

const cents = (amount: string) => Math.round(Number(amount) * 100)
const isAmount = (text: string) => /^\d+(\.\d{1,2})?$/.test(text.trim())

type Props = {
  invoice: { id: number; number: string }
  canWrite: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}

/** A carrier's invoice: what the file says, as typed in. Accounting corrects it; others read. */
export function IncomingDialog({ invoice, canWrite, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [details, setDetails] = useState<IncomingInvoice | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    getCarrierInvoice(api, invoice.id).then(
      (next) => current && setDetails(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, invoice.id])

  if (!details) {
    return (
      <Modal wide title={`Invoice ${invoice.number}`} onClose={onClose}>
        {failed ? <Message tone="alert">Could not load the invoice. Try again.</Message> : <p className="caption">Loading…</p>}
      </Modal>
    )
  }
  return <IncomingForm details={details} canWrite={canWrite} onClose={onClose} onSaved={onSaved} />
}

type FormProps = { details: IncomingInvoice; canWrite: boolean; onClose: () => void; onSaved: () => Promise<void> }

function IncomingForm({ details, canWrite, onClose, onSaved }: FormProps) {
  const { api } = useAuth()
  const initialDate = toInputValue(details.deadline).slice(0, 10)
  const [amount, setAmount] = useState(details.amount)
  const [date, setDate] = useState(initialDate)
  const [status, setStatus] = useState<IncomingStatus>(details.status)
  const [notes, setNotes] = useState(details.notes ?? '')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<{ amount?: string; reason?: string; deadline?: string }>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const amountChanged = isAmount(amount) && cents(amount) !== cents(details.amount)

  const submit = async () => {
    if (!isAmount(amount)) return setErrors({ amount: 'Enter an amount of zero or more.' })
    if (!date) return setErrors({ deadline: 'Deadline is required.' })
    if (amountChanged && !reason.trim()) return setErrors({ reason: 'Reason for correction is required.' })
    const changes: CarrierInvoiceChanges = {}
    if (amountChanged) {
      changes.amount = Number(amount)
      changes.reason = reason.trim()
    }
    if (status !== details.status) changes.status = status
    if (notes.trim() !== (details.notes ?? '').trim()) changes.notes = notes.trim() || null
    // A new day keeps the time of day the deadline already had.
    if (date !== initialDate) changes.deadline = fromInputValue(`${date}T${toInputValue(details.deadline).slice(11)}`)
    setBusy(true)
    setFailure(null)
    try {
      if (Object.keys(changes).length > 0) await updateCarrierInvoice(api, details.id, changes)
      await onSaved()
    } catch {
      setFailure('Could not save the invoice. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={`Invoice ${details.invoiceNumber}`}
      caption="Incoming"
      submitLabel={canWrite ? 'Save changes' : undefined}
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <CompanySection
        name={details.carrier.name}
        contact={details.accountingContact}
        reference={
          details.shipments.length === 0 ? (
            <span className="caption">None yet. Shipments are linked to the invoice on the Shipments page.</span>
          ) : (
            details.shipments.map((shipment) => (
              <div key={shipment.id}>
                <RecordLink to={shipmentPath(shipment.id)}>{shipment.code}</RecordLink>
              </div>
            ))
          )
        }
      />
      <fieldset className="modal-fields" disabled={!canWrite}>
        <section className="modal-section">
          <h3>Amount and deadline</h3>
          <div className="row">
            <MoneyField
              label="Amount"
              value={amount}
              error={errors.amount}
              onChange={(next) => {
                setAmount(next)
                setErrors({})
              }}
            />
            <TextField
              label="Deadline"
              type="date"
              value={date}
              error={errors.deadline}
              onChange={(next) => {
                setDate(next)
                setErrors({})
              }}
            />
          </div>
          {amountChanged && (
            // Straight under the amount it belongs to, set apart so it reads as part of it.
            <div className="reopen-reason">
              <TextField
                label="Reason for correction"
                required
                hint="The file is the source of truth. Say why the amount changed. Only the audit log keeps this."
                value={reason}
                error={errors.reason}
                onChange={(next) => {
                  setReason(next)
                  setErrors({})
                }}
              />
            </div>
          )}
        </section>
        <section className="modal-section titled-field">
          <h3>Status</h3>
          <SelectField label="Status" options={INCOMING_OPTIONS} value={status} onChange={(next) => setStatus(next as IncomingStatus)} />
        </section>
        <section className="modal-section titled-field">
          <h3>Notes</h3>
          <TextAreaField label="Notes" value={notes} onChange={setNotes} />
        </section>
      </fieldset>
      <section className="modal-section" aria-label="File">
        <h3>File</h3>
        {isDemoMode() ? (
          <p className="caption">Files aren’t available in the demo.</p>
        ) : details.url ? (
          <a className="record-link" href={details.url} download>
            View file
          </a>
        ) : (
          <p className="caption">No file is on record for this invoice.</p>
        )}
      </section>
    </Modal>
  )
}
