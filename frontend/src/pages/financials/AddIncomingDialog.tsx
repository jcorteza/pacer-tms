import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client.ts'
import { listCarriers } from '../../api/carriers.ts'
import { createCarrierInvoice } from '../../api/financials.ts'
import type { Carrier } from '../../api/types.ts'
import { isDemoMode } from '../../auth/demo.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { MoneyField, SelectField, TextField } from '../../components/fields.tsx'
import { isAmount } from '../../components/form.ts'
import { fromInputValue } from '../../components/format.ts'
import { Modal } from '../../components/Modal.tsx'

type Values = { carrierId: string; invoiceNumber: string; amount: string; date: string }
type Errors = Partial<Record<keyof Values, string>>

const EMPTY: Values = { carrierId: '', invoiceNumber: '', amount: '', date: '' }

function validate(values: Values): Errors {
  const errors: Errors = {}
  if (!values.carrierId) errors.carrierId = 'Carrier is required.'
  if (!values.invoiceNumber.trim()) errors.invoiceNumber = 'Invoice number is required.'
  if (!values.amount.trim()) errors.amount = 'Amount is required.'
  else if (!isAmount(values.amount)) errors.amount = 'Enter an amount of zero or more.'
  if (!values.date) errors.date = 'Deadline is required.'
  return errors
}

type Props = { onClose: () => void; onSaved: () => Promise<void> }

/** Records an invoice a carrier sent, typed in from its file. It starts unprocessed. */
export function AddIncomingDialog({ onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [carriers, setCarriers] = useState<Carrier[]>([])
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const set = (key: keyof Values) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  useEffect(() => {
    let current = true
    listCarriers(api).then(
      (next) => current && setCarriers(next),
      () => current && setFailure('Could not load the carriers. Try again.'),
    )
    return () => {
      current = false
    }
  }, [api])

  const submit = async () => {
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    setFailure(null)
    try {
      await createCarrierInvoice(api, {
        carrierId: Number(values.carrierId),
        invoiceNumber: values.invoiceNumber.trim(),
        amount: Number(values.amount),
        // The end of the day on the viewer's clock.
        deadline: fromInputValue(`${values.date}T23:59`),
      })
      await onSaved()
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setErrors({ invoiceNumber: error.message })
      else setFailure('Could not add the invoice. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Add incoming invoice"
      caption="From a carrier, typed in from its file."
      submitLabel="Add invoice"
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <SelectField
        label="Carrier"
        required
        placeholder="Select carrier"
        options={carriers.map((carrier) => ({ value: String(carrier.id), label: carrier.name }))}
        value={values.carrierId}
        error={errors.carrierId}
        onChange={set('carrierId')}
      />
      <TextField label="Invoice number" required value={values.invoiceNumber} error={errors.invoiceNumber} onChange={set('invoiceNumber')} />
      <div className="row">
        <MoneyField label="Amount" required value={values.amount} error={errors.amount} onChange={set('amount')} />
        <TextField label="Deadline" required type="date" value={values.date} error={errors.date} onChange={set('date')} />
      </div>
      {isDemoMode() && <p className="caption">Files aren’t available in the demo.</p>}
    </Modal>
  )
}
