import { useEffect, useState } from 'react'
import { getInvoice, updateInvoice } from '../../api/financials.ts'
import type { InvoiceChanges, OutgoingInvoice, OutgoingStatus } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextAreaField } from '../../components/fields.tsx'
import { dateLabel } from '../../components/format.ts'
import { Message } from '../../components/Message.tsx'
import { Modal } from '../../components/Modal.tsx'
import { orderPath } from '../../components/paths.ts'
import { RecordLink } from '../../components/RecordLink.tsx'
import { AmountsSection } from './AmountsSection.tsx'
import { CommunicationsSection } from './CommunicationsSection.tsx'
import { type Extension, newDeadlineOf } from './deadline.ts'
import { DeadlineSection } from './DeadlineSection.tsx'
import { CompanySection } from './CompanySection.tsx'
import { OUTGOING_OPTIONS } from './labels.ts'

type Props = {
  invoice: { id: number; number: string }
  canWrite: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}

/** A client's invoice in full. Accounting adjusts it, extends it, logs what was said and changes its status; others read. */
export function OutgoingDialog({ invoice, canWrite, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [details, setDetails] = useState<OutgoingInvoice | null>(null)
  const [failed, setFailed] = useState(false)
  /** Adjustments and communications save as they are made, so once one is, the list behind needs reading again. */
  const [savedInPlace, setSavedInPlace] = useState(false)
  const changedInPlace = (next: OutgoingInvoice) => {
    setDetails(next)
    setSavedInPlace(true)
  }
  const close = savedInPlace ? () => void onSaved() : onClose

  useEffect(() => {
    let current = true
    getInvoice(api, invoice.id).then(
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
  return <OutgoingForm details={details} onDetails={changedInPlace} canWrite={canWrite} onClose={close} onSaved={onSaved} />
}

type FormProps = {
  details: OutgoingInvoice
  onDetails: (details: OutgoingInvoice) => void
  canWrite: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}

function OutgoingForm({ details, onDetails, canWrite, onClose, onSaved }: FormProps) {
  const { api } = useAuth()
  const [status, setStatus] = useState<OutgoingStatus>(details.status)
  const [notes, setNotes] = useState(details.notes ?? '')
  const [extension, setExtension] = useState<Extension>({ choice: '', date: '' })
  const [deadlineError, setDeadlineError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const submit = async () => {
    const changes: InvoiceChanges = {}
    if (status !== details.status) changes.status = status
    if (notes.trim() !== (details.notes ?? '').trim()) changes.notes = notes.trim() || null
    if (extension.date) {
      const deadline = newDeadlineOf(details.deadline, extension)
      if (new Date(deadline) <= new Date(details.deadline)) return setDeadlineError('The new deadline must be after the current one.')
      changes.deadline = deadline
    }
    setBusy(true)
    setFailure(null)
    try {
      if (Object.keys(changes).length > 0) await updateInvoice(api, details.id, changes)
      await onSaved()
    } catch {
      setFailure('Could not save the invoice. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={`Invoice ${details.number}`}
      caption={`Outgoing · created ${dateLabel(details.createdAt)}`}
      submitLabel={canWrite ? 'Save changes' : undefined}
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <CompanySection
        name={details.client.name}
        contact={details.accountingContact}
        reference={<RecordLink to={orderPath(details.order.id)}>{details.order.code}</RecordLink>}
      />
      <AmountsSection details={details} canWrite={canWrite} onDetails={onDetails} />
      <DeadlineSection
        deadline={details.deadline}
        canWrite={canWrite}
        extension={extension}
        error={deadlineError}
        onChange={(next) => {
          setExtension(next)
          setDeadlineError(undefined)
        }}
      />
      <CommunicationsSection details={details} canWrite={canWrite} onDetails={onDetails} />
      <section className="modal-section">
        <h3>Status</h3>
        <fieldset className="modal-fields titled-field" disabled={!canWrite}>
          <SelectField label="Status" options={OUTGOING_OPTIONS} value={status} onChange={(next) => setStatus(next as OutgoingStatus)} />
        </fieldset>
      </section>
      <section className="modal-section">
        <h3>Notes</h3>
        <fieldset className="modal-fields titled-field" disabled={!canWrite}>
          <TextAreaField label="Notes" value={notes} onChange={setNotes} />
        </fieldset>
      </section>
    </Modal>
  )
}
